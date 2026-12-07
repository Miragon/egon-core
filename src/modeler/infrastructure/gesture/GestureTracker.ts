import type EventBus from "diagram-js/lib/core/EventBus";
import type Dragging from "diagram-js/lib/features/dragging/Dragging";

import {
    countsAsGesture,
    endsWithImport,
    type PointerDrag,
} from "../../domain/model/Gesture";

/**
 * The drags diagram-js runs on its dragging service that are no gesture.
 * Each armed tool waits in a drag of its own until the press that starts its
 * real drag: `lasso`, `spaceTool` and `global-connect.drag` are gestures,
 * `hand.move` is a pan.
 */
const DRAGS_THAT_ARE_NO_GESTURE: Readonly<Record<string, PointerDrag>> =
    Object.freeze({
        "lasso.selection": "armedTool",
        "spaceTool.selection": "armedTool",
        hand: "armedTool",
        "global-connect": "armedTool",
        "hand.move": "pan",
    });

/** What the tracker reads of the drag Dragging holds. */
interface HeldDrag {
    readonly prefix: string;
    /** Set once the drag passed its threshold or started without one. */
    readonly active?: boolean;
}

/**
 * Below the default priority, so diagram-js's own listeners have finished
 * with the ended drag before anyone hears that the gesture ended.
 */
const AFTER_OTHER_LISTENERS = 250;

/**
 * Whether the user holds a gesture in this editor session, and the cancel an
 * accepted import applies to it (ADR ARC-8). A MoveCanvas pan never reaches
 * the dragging service, so it is never seen here.
 */
export class GestureTracker {
    static $inject = ["eventBus", "dragging"];

    private running = false;
    private readonly listeners = new Set<(running: boolean) => void>();

    constructor(
        eventBus: EventBus,
        private readonly dragging: Dragging,
    ) {
        // Not at `drag.start`, which a module such as Move can still veto.
        eventBus.on("drag.move", () => this.dragMoved());
        // Not at `drag.cleanup`: Dragging still holds the drag there, and a
        // listener that destroys the diagram would make it read a drag
        // that is gone.
        eventBus.on(
            ["drag.ended", "drag.canceled"],
            AFTER_OTHER_LISTENERS,
            () => this.changeTo(false),
        );
    }

    isGestureRunning(): boolean {
        return this.running;
    }

    /** Called once each time a gesture starts or ends. Returns the unsubscribe. */
    onGestureChanged(listener: (running: boolean) => void): () => void {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    }

    /**
     * Cancels a held gesture the way Escape does, also a press below the
     * drag threshold, and spares a pan and an armed tool. `false`: the
     * selection from before the drag is not restored, because an import
     * replaces its elements.
     */
    cancelHeld(): void {
        const drag = this.heldDrag();
        if (drag && endsWithImport(pointerDragOf(drag.prefix))) {
            this.dragging.cancel(false);
        }
    }

    /** `null` while the pointer holds nothing on the dragging service. */
    private heldDrag(): HeldDrag | null {
        return this.dragging.context() as HeldDrag | null;
    }

    private dragMoved(): void {
        // Dragging fires `drag.move` only for the drag it holds.
        const drag = this.heldDrag()!;
        if (countsAsGesture(pointerDragOf(drag.prefix), drag.active === true)) {
            this.changeTo(true);
        }
    }

    private changeTo(running: boolean): void {
        if (this.running === running) {
            return;
        }
        this.running = running;
        for (const listener of [...this.listeners]) {
            listener(running);
        }
    }
}

/** A drag of a module the core does not know counts as a gesture, so a host defers its import rather than lose the drop. */
function pointerDragOf(prefix: string): PointerDrag {
    return DRAGS_THAT_ARE_NO_GESTURE[prefix] ?? "gesture";
}
