import type EventBus from "diagram-js/lib/core/EventBus";
import type Dragging from "diagram-js/lib/features/dragging/Dragging";
import { toPoint } from "diagram-js/lib/util/Event";

import type { GesturePort } from "../../domain/ports/GesturePort";
import {
    countsAsGesture,
    endsWithImport,
    type PointerActivity,
    type ScreenPoint,
} from "../../domain/model/Gesture";
import { listen } from "../../../shared/infrastructure/eventBusListeners";

/**
 * The prefixes under which diagram-js's modules run what the pointer does on
 * its dragging service. An armed global connect starts its drag as `connect`.
 */
const ACTIVITY_OF_PREFIX: Readonly<Record<string, PointerActivity>> =
    Object.freeze({
        "shape.move": "drag",
        resize: "drag",
        connect: "drag",
        "bendpoint.move": "drag",
        "connectionSegment.move": "drag",
        lasso: "drag",
        spaceTool: "drag",
        create: "placement",
        "hand.move": "pan",
        "lasso.selection": "armedTool",
        "spaceTool.selection": "armedTool",
        hand: "armedTool",
        "global-connect": "armedTool",
    });

/** What the tracker reads of the drag Dragging holds. */
interface HeldDrag {
    readonly prefix: string;
    /** Where the event that started the drag happened, in client pixels. */
    readonly globalStart: ScreenPoint;
    readonly threshold: number;
}

/** Above Dragging's own `diagram.destroy` listener, which cancels the drag. */
const BEFORE_DRAGGING_CANCELS = 1500;

/**
 * Whether the user holds a gesture in this editor session, and the cancel an
 * accepted import applies to it (ADR ARC-8). A MoveCanvas pan never reaches
 * the dragging service, so it is never seen here.
 *
 * A change reaches the listeners at the generic `drag.ended` or
 * `drag.canceled`, after the drop's command has run in `<prefix>.end`.
 * diagram-js fires the prefixed `<prefix>.ended` and `<prefix>.canceled`
 * after the generic event, so its own listeners there, such as a tool that
 * re-arms itself, run after the listeners heard the end.
 */
export class GestureTracker implements GesturePort {
    static $inject = ["eventBus", "dragging"];

    private running = false;
    private readonly listeners = new Set<(running: boolean) => void>();

    constructor(
        eventBus: EventBus,
        private readonly dragging: Dragging,
    ) {
        // Not at `drag.start`, which a module such as Move can still veto.
        listen(eventBus, "drag.move", (event: { originalEvent: Event }) =>
            this.dragMoved(event.originalEvent),
        );
        // Not at `drag.cleanup`: Dragging still holds the drag there, and a
        // listener that destroys the diagram would make it read a drag
        // that is gone.
        listen(eventBus, ["drag.ended", "drag.canceled"], () =>
            this.changeTo(false),
        );
        // A destroy cancels a held drag; nothing is called after it.
        listen(
            eventBus,
            "diagram.destroy",
            () => this.listeners.clear(),
            BEFORE_DRAGGING_CANCELS,
        );
    }

    isGestureRunning(): boolean {
        return this.running;
    }

    /**
     * Called once each time a gesture starts or ends. A listener added
     * during a delivery hears the next change, one removed during it is not
     * called. Returns the unsubscribe.
     */
    onGestureChanged(listener: (running: boolean) => void): () => void {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    }

    /**
     * Cancels a held gesture the way Escape does, also a press below the
     * drag threshold, and spares a pan and an armed tool. An import does not
     * restore the selection from before the drag, whose elements it replaces.
     */
    cancelHeld({ restoreSelection } = { restoreSelection: false }): void {
        const drag = this.heldDrag();
        if (drag && endsWithImport(activityOf(drag.prefix))) {
            this.dragging.cancel(restoreSelection);
        }
    }

    /** `null` while the pointer holds nothing on the dragging service. */
    private heldDrag(): HeldDrag | null {
        return this.dragging.context() as HeldDrag | null;
    }

    private dragMoved(pointerEvent: Event): void {
        // An earlier `drag.move` listener may have cancelled the drag.
        const drag = this.heldDrag();
        if (!drag) {
            return;
        }
        const counts = countsAsGesture({
            activity: activityOf(drag.prefix),
            startedAt: drag.globalStart,
            // Dragging has measured this event already, so it has a point.
            pointerAt: toPoint(pointerEvent)!,
            dragThreshold: drag.threshold,
        });
        if (counts) {
            this.changeTo(true);
        }
    }

    private changeTo(running: boolean): void {
        if (this.running === running) {
            return;
        }
        this.running = running;
        for (const listener of [...this.listeners]) {
            // A listener that changed the state again has delivered the
            // newer value already.
            if (this.running !== running) {
                return;
            }
            if (this.listeners.has(listener)) {
                listener(running);
            }
        }
    }
}

function activityOf(prefix: string): PointerActivity {
    return ACTIVITY_OF_PREFIX[prefix] ?? "unknown";
}
