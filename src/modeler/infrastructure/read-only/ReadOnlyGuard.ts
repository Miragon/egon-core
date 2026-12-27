import type EventBus from "diagram-js/lib/core/EventBus";
import type ContextPad from "diagram-js/lib/features/context-pad/ContextPad";
import type Dragging from "diagram-js/lib/features/dragging/Dragging";
import {
    isCmd,
    isKey,
    isShift,
} from "diagram-js/lib/features/keyboard/KeyboardUtil";
import type PopupMenu from "diagram-js/lib/features/popup-menu/PopupMenu";
import type ResizeHandles from "diagram-js/lib/features/resize/ResizeHandles";
import type Selection from "diagram-js/lib/features/selection/Selection";
import type ToolManager from "diagram-js/lib/features/tool-manager/ToolManager";
import type { Shape } from "diagram-js/lib/model/Types";

import {
    allowsKeyWhileReadOnly,
    allowsWhileReadOnly,
} from "../../domain/model/ReadOnlyPolicy";
import {
    listen,
    type CancelableEvent,
} from "../../../shared/infrastructure/eventBusListeners";
import type { BendpointHandles } from "../bendpoints/BendpointHandles";
import type { ColorPickerCoordinator } from "../color-picker/ColorPickerCoordinator";
import type { GestureTracker } from "../gesture/GestureTracker";
import type { DomainStoryInteractions } from "../interaction/DomainStoryInteractions";
import type { EditorReadOnly } from "./EditorReadOnly";

/** Ahead of every other listener, so a refused step reaches none of them. */
const BEFORE_EVERY_LISTENER = 100_000;
/** Behind them, for a lock that one of them has just set. */
const AFTER_EVERY_LISTENER = -100_000;

/**
 * Where Dragging stands with the drag it holds. While one of its steps runs,
 * it goes on to read the drag after its listeners return, so a listener that
 * cancels the drag there makes it fail.
 */
type DragStep = "held" | "starting" | "ending";

/**
 * Keeps a read-only editor session read-only (ADR EDT-11): refuses each
 * question and each step of a drag that would lead to a change, and takes
 * what the user has open or holds from the canvas when the story is locked.
 * The rules and the commands themselves are refused by the command stack
 * (`ReadOnlyCommandStack`), so a path this guard does not know still changes
 * nothing.
 */
export class ReadOnlyGuard {
    static $inject: string[] = [
        "editorReadOnly",
        "eventBus",
        "dragging",
        "toolManager",
        "selection",
        "contextPad",
        "resizeHandles",
        "bendpoints",
        "popupMenu",
        "gestureTracker",
        "domainStoryInteractions",
        "domainStoryColorPickerCoordinator",
    ];

    private dragStep: DragStep = "held";
    /** The story was locked while the held drag was starting. */
    private endsAtNextMove = false;
    /**
     * The move of a drag that runs, or ran last. Dragging hands the same event
     * to `drag.move` and to the tool's own move, which would draw the drag
     * again, or bend the activity, after a listener's lock has ended it.
     */
    private latestMove?: CancelableEvent;
    /** What this session's modules know: read as they were built, or heard. */
    private knownReadOnly: boolean;

    constructor(
        private readonly readOnly: EditorReadOnly,
        eventBus: EventBus,
        private readonly dragging: Dragging,
        private readonly toolManager: ToolManager,
        private readonly selection: Selection,
        private readonly contextPad: ContextPad,
        private readonly resizeHandles: ResizeHandles,
        private readonly bendpoints: BendpointHandles,
        private readonly popupMenu: PopupMenu,
        private readonly gestureTracker: GestureTracker,
        private readonly interactions: DomainStoryInteractions,
        private readonly colorPicker: ColorPickerCoordinator,
    ) {
        this.knownReadOnly = readOnly.current;
        this.refuseWhatOpens(eventBus);
        this.refuseKeys(eventBus);
        this.refuseDrags(eventBus);
    }

    /** Called on the live session, once the lock already holds. */
    follow(readOnly: boolean): void {
        this.knownReadOnly = readOnly;
        if (readOnly) {
            this.takeFromTheCanvas();
        } else {
            this.giveBackToTheSelection();
        }
    }

    /**
     * The lock changed while an import drew this session, when only the
     * session that was live then heard of it.
     */
    missedAChange(): boolean {
        return this.knownReadOnly !== this.readOnly.current;
    }

    private refuseWhatOpens(eventBus: EventBus): void {
        listen(
            eventBus,
            "editorActions.allowed",
            (event: CancelableEvent & { action: string }) => {
                if (!this.allows("editorAction", event.action)) refuse(event);
            },
            BEFORE_EVERY_LISTENER,
        );
        // Each of them only edits, so nothing is named that may open.
        listen(
            eventBus,
            [
                "contextPad.open.allowed",
                "directEditing.activate.allowed",
                "activityPopup.open.allowed",
                "popupMenu.open.allowed",
            ],
            (event: CancelableEvent) => {
                if (this.readOnly.current) refuse(event);
            },
            BEFORE_EVERY_LISTENER,
        );
    }

    /**
     * A refused key goes on to the page: a host may use it for something
     * else. A release always passes, since it ends what its press began.
     */
    private refuseKeys(eventBus: EventBus): void {
        listen(
            eventBus,
            "keyboard.keydown",
            (event: CancelableEvent & { keyEvent: KeyboardEvent }) => {
                if (!this.readOnly.current) return;
                const { keyEvent } = event;
                const allowed = allowsKeyWhileReadOnly({
                    isOneOf: (names) => isKey([...names], keyEvent),
                    command: isCmd(keyEvent),
                    shift: isShift(keyEvent),
                    alt: keyEvent.altKey,
                });
                if (!allowed) event.stopPropagation();
            },
            BEFORE_EVERY_LISTENER,
        );
    }

    /**
     * Asked before and after the other listeners: one before could let the
     * drag pass by its answer, one after could have set the lock.
     */
    private refuseDrags(eventBus: EventBus): void {
        const steps = [
            ["drag.init", "held"],
            ["drag.start", "starting"],
            ["drag.end", "ending"],
        ] as const;
        for (const [name, step] of steps) {
            const ask = (event: CancelableEvent): void => {
                if (name === "drag.init") this.endsAtNextMove = false;
                if (!this.mayGoOn()) refuse(event);
                else this.dragStep = step;
            };
            listen(eventBus, name, ask, BEFORE_EVERY_LISTENER);
            listen(eventBus, name, ask, AFTER_EVERY_LISTENER);
        }
        listen(
            eventBus,
            "drag.move",
            (event: CancelableEvent) => {
                this.dragStep = "held";
                this.latestMove = event;
                if (this.mayGoOn()) return;
                // What is spared, such as the armed hand tool, goes on.
                this.endsAtNextMove = false;
                this.endHeldDrag();
            },
            BEFORE_EVERY_LISTENER,
        );
        listen(
            eventBus,
            ["drag.cancel", "drag.cleanup"],
            () => {
                this.dragStep = "ending";
            },
            BEFORE_EVERY_LISTENER,
        );
    }

    private mayGoOn(): boolean {
        const drag = this.heldDrag();
        return (
            !!drag && !this.endsAtNextMove && this.allows("tool", drag.prefix)
        );
    }

    private allows(feature: "editorAction" | "tool", name: string): boolean {
        return !this.readOnly.current || allowsWhileReadOnly(feature, name);
    }

    private heldDrag(): { readonly prefix: string } | null | undefined {
        return this.dragging.context() as { prefix: string } | null | undefined;
    }

    private takeFromTheCanvas(): void {
        if (this.heldDrag() && this.dragStep === "starting") {
            this.endsAtNextMove = true;
        } else if (this.heldDrag() && this.dragStep === "held") {
            this.endHeldDrag();
        }
        this.interactions.suspend();
        this.popupMenu.close();
        this.colorPicker.cancelActive();
        this.contextPad.close();
        this.resizeHandles.removeResizers();
        this.bendpoints.removeAllHandles();
    }

    /**
     * As Escape ends it: the selection from before the drag comes back. A pan
     * and an armed tool that the read-only story allows stay.
     */
    private endHeldDrag(): void {
        const drag = this.heldDrag();
        if (drag && !allowsWhileReadOnly("tool", drag.prefix)) {
            this.dragging.cancel(true);
            // One armed in the palette stays marked until the next click.
            this.toolManager.setActive(null as never);
        } else {
            this.gestureTracker.cancelHeld({ restoreSelection: true });
        }
        if (!this.heldDrag() && this.latestMove) refuse(this.latestMove);
    }

    /** What diagram-js shows for a selection the moment it is made. */
    private giveBackToTheSelection(): void {
        const selected = this.selection.get();
        const [first] = selected;
        if (!first) return;
        this.contextPad.open(selected.length === 1 ? first : selected);
        if (first["waypoints"]) {
            this.bendpoints.addHandles(first);
        } else if (selected.length === 1) {
            this.resizeHandles.removeResizers();
            this.resizeHandles.addResizer(first as Shape);
        }
    }
}

/** Both: a later listener's own answer would overrule a prevented default. */
function refuse(event: CancelableEvent): void {
    event.stopPropagation();
    event.preventDefault();
}
