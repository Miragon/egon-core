import type { ScreenPoint } from "./Gesture";

/** A point on the diagram, in diagram units. */
export interface DiagramPoint {
    readonly x: number;
    readonly y: number;
}

/** What the canvas shows: the diagram point at its top left, and the zoom. */
export interface ViewOrigin {
    readonly x: number;
    readonly y: number;
    readonly scale: number;
}

/** A pan whose view something else moved since the pan last moved it. */
export interface MovedUnderAPan {
    readonly view: ViewOrigin;
    /** Where the canvas's top left is on the screen. */
    readonly canvasAt: ScreenPoint;
    /** Where the pointer was when the pan last moved the view. */
    readonly pointerWas: ScreenPoint;
    readonly pointerIs: ScreenPoint;
}

export interface PanGoingOn {
    /** The diagram point the pan keeps under the pointer from now on. */
    readonly start: DiagramPoint;
    /** How far the pan moves the view now. */
    readonly moved: DiagramPoint;
}

/**
 * A pan keeps the diagram point it started on under the pointer, so after an
 * import or a host moved the view, its next move would put the view from
 * before back. It goes on from the current view instead: from the diagram
 * point that view shows under where the pointer last was, by only the way
 * the pointer went since (ADR ARC-8).
 */
export function panGoingOnFromTheView({
    view,
    canvasAt,
    pointerWas,
    pointerIs,
}: MovedUnderAPan): PanGoingOn {
    return {
        start: {
            x: view.x + (pointerWas.x - canvasAt.x) / view.scale,
            y: view.y + (pointerWas.y - canvasAt.y) / view.scale,
        },
        moved: {
            x: (pointerIs.x - pointerWas.x) / view.scale,
            y: (pointerIs.y - pointerWas.y) / view.scale,
        },
    };
}
