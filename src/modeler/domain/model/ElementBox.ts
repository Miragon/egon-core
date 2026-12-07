import {
    isActivity,
    isConnection,
} from "../../../story/domain/elementPredicates";
import type { ElementSnapshot } from "../../../story/domain/listedElement";
import type { ContentBoundsData } from "./FreeArea";
import { Viewport } from "./Viewport";

interface Point {
    readonly x: number;
    readonly y: number;
}

/**
 * The element's box in diagram coordinates: a shape's own box, or the box
 * around the waypoints of a connection, an activity or an annotation link
 * (`isConnection` matches only the annotation link's type). A box without
 * width or height is a box; one that is not finite or has a negative size is
 * unknown, so a broken element shows instead of being measured as some box.
 */
export function elementBox(
    element: ElementSnapshot,
): ContentBoundsData | undefined {
    const box =
        isActivity(element) || isConnection(element)
            ? boxAroundPoints(element.waypoints)
            : element.box;
    return box !== undefined && isMeasurable(box)
        ? fourFieldsOf(box)
        : undefined;
}

/**
 * The smallest box that holds every measurable box, or unknown when there is
 * none.
 */
export function unionOfBoxes(
    boxes: readonly ContentBoundsData[],
): ContentBoundsData | undefined {
    const measurable = boxes.filter(isMeasurable);
    if (measurable.length === 0) {
        return undefined;
    }
    const left = Math.min(...measurable.map(({ x }) => x));
    const top = Math.min(...measurable.map(({ y }) => y));
    const right = Math.max(...measurable.map(({ x, width }) => x + width));
    const bottom = Math.max(...measurable.map(({ y, height }) => y + height));
    return { x: left, y: top, width: right - left, height: bottom - top };
}

/**
 * The box of everything the canvas draws of the story. The drawn layer's
 * measured box includes the labels, so it wins whenever the canvas could
 * measure it. A hidden canvas measures nothing or an empty box; then the
 * element boxes, which come from the model, are all there is. An empty story
 * has no content bounds.
 */
export function contentBounds(
    drawnLayer: ContentBoundsData | undefined,
    elementBoxes: readonly ContentBoundsData[],
): ContentBoundsData | undefined {
    return drawnLayer !== undefined && Viewport.isShowable(drawnLayer)
        ? fourFieldsOf(drawnLayer)
        : unionOfBoxes(elementBoxes);
}

/** No waypoints span an infinite box, which is not measurable. */
function boxAroundPoints(
    points: readonly Point[] | undefined,
): ContentBoundsData | undefined {
    if (points === undefined) {
        return undefined;
    }
    const left = Math.min(...points.map(({ x }) => x));
    const top = Math.min(...points.map(({ y }) => y));
    return {
        x: left,
        y: top,
        width: Math.max(...points.map(({ x }) => x)) - left,
        height: Math.max(...points.map(({ y }) => y)) - top,
    };
}

function isMeasurable({ x, y, width, height }: ContentBoundsData): boolean {
    return (
        Number.isFinite(x) &&
        Number.isFinite(y) &&
        Number.isFinite(width) &&
        Number.isFinite(height) &&
        width >= 0 &&
        height >= 0
    );
}

/** A box handed in may be a canvas's own object with more fields. */
function fourFieldsOf({
    x,
    y,
    width,
    height,
}: ContentBoundsData): ContentBoundsData {
    return { x, y, width, height };
}
