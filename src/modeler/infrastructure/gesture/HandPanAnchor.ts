import type Canvas from "diagram-js/lib/core/Canvas";
import type EventBus from "diagram-js/lib/core/EventBus";
import type Dragging from "diagram-js/lib/features/dragging/Dragging";
import { toPoint } from "diagram-js/lib/util/Event";

import type { ScreenPoint } from "../../domain/model/Gesture";
import {
    panGoingOnFromTheView,
    type DiagramPoint,
    type ViewOrigin,
} from "../../domain/model/PanAnchor";
import { listen } from "../../../shared/infrastructure/eventBusListeners";

/** Above the hand tool's own listener, which scrolls by the move's delta. */
const BEFORE_THE_HAND_TOOL = 1500;
/** Below it, once the move has scrolled. */
const AFTER_THE_HAND_TOOL = 500;

/** The part of the drag Dragging holds that a hand pan runs on. */
interface HandPanDrag {
    readonly globalStart: ScreenPoint;
    localStart: DiagramPoint;
}

/** The move event the hand tool scrolls by. */
interface HandPanMove {
    readonly originalEvent: Event;
    dx: number;
    dy: number;
}

/**
 * Lets a hand-tool pan go on from the current view once an import or the
 * host moved the view under it (ADR ARC-8). diagram-js's hand tool keeps the
 * diagram point it started on under the pointer, so its next move would put
 * the view from before back. A pan on the empty canvas needs none of this:
 * it moves by the pointer's way from its last position.
 */
export class HandPanAnchor {
    static $inject = ["eventBus", "canvas", "dragging"];

    /** The view the pan left at its last move, or at its press. */
    private viewThePanLeft: ViewOrigin | undefined;
    private pointerWas: ScreenPoint | undefined;

    constructor(
        eventBus: EventBus,
        private readonly canvas: Canvas,
        private readonly dragging: Dragging,
    ) {
        listen(eventBus, "hand.move.init", () => {
            this.viewThePanLeft = this.view();
            this.pointerWas = this.heldDrag()?.globalStart;
        });
        listen(
            eventBus,
            "hand.move.move",
            (event: HandPanMove) => this.goOnFromTheView(event),
            BEFORE_THE_HAND_TOOL,
        );
        listen(
            eventBus,
            "hand.move.move",
            (event: HandPanMove) => {
                this.viewThePanLeft = this.view();
                this.pointerWas = toPoint(event.originalEvent) ?? undefined;
            },
            AFTER_THE_HAND_TOOL,
        );
        listen(eventBus, "hand.move.cleanup", () => {
            this.viewThePanLeft = undefined;
            this.pointerWas = undefined;
        });
    }

    private goOnFromTheView(event: HandPanMove): void {
        const drag = this.heldDrag();
        const pointerIs = toPoint(event.originalEvent);
        const { viewThePanLeft, pointerWas } = this;
        if (!drag || !pointerIs || !viewThePanLeft || !pointerWas) {
            return;
        }
        const view = this.view();
        if (sameView(view, viewThePanLeft)) {
            return;
        }
        const rect = this.canvas.getContainer().getBoundingClientRect();
        const pan = panGoingOnFromTheView({
            view,
            canvasAt: { x: rect.left, y: rect.top },
            pointerWas,
            pointerIs,
        });
        drag.localStart = pan.start;
        event.dx = pan.moved.x;
        event.dy = pan.moved.y;
    }

    private view(): ViewOrigin {
        const { x, y, scale } = this.canvas.viewbox();
        return { x, y, scale };
    }

    private heldDrag(): HandPanDrag | null {
        return this.dragging.context() as HandPanDrag | null;
    }
}

function sameView(one: ViewOrigin, other: ViewOrigin): boolean {
    return one.x === other.x && one.y === other.y && one.scale === other.scale;
}
