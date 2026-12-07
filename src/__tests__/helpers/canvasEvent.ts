import type Canvas from "diagram-js/lib/core/Canvas";
import type { Point } from "diagram-js/lib/util/Types";

/** A position in the page's client coordinates, as pointer events carry it. */
export interface ClientPoint {
    clientX: number;
    clientY: number;
}

/**
 * Where a point in diagram coordinates lies on the page; it inverts
 * `Dragging.toLocalPoint`.
 */
export function clientPointOf(canvas: Canvas, point: Point): ClientPoint {
    const viewbox = canvas.viewbox();
    const containerRect = (
        canvas as unknown as { _container: HTMLElement }
    )._container.getBoundingClientRect();

    return {
        clientX: containerRect.left + (point.x - viewbox.x) * viewbox.scale,
        clientY: containerRect.top + (point.y - viewbox.y) * viewbox.scale,
    };
}

/**
 * The mouse event `dragging.move()` expects, from a point in diagram
 * coordinates. Only a real drag fires `create.end`, where paste restores
 * colour, text and height. Hand-rolled because diagram-js does not publish
 * its `test/util/MockEvents`.
 */
export function canvasEvent(
    canvas: Canvas,
    point: Point,
    data: Record<string, unknown> = {},
): Record<string, unknown> {
    return {
        target: canvas.getContainer(),
        ...clientPointOf(canvas, point),
        // Dragging's `trapClick` path calls these on the original event.
        preventDefault: () => {},
        stopPropagation: () => {},
        ...data,
    };
}
