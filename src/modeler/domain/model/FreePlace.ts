import {
    centerOf,
    type ContentBoundsData,
    type DiagramPoint,
} from "./FreeArea";

/**
 * How far down and right the next place lies, in diagram units. Elements are
 * sized in diagram units too, so two elements a step apart overlap the same
 * way at every zoom, and the zoom at which the user placed them is no part of
 * the story.
 */
const STEP = 20;

/**
 * The first place from `start` on, going down and right by a fixed step, at
 * which the centre of no other element lies. A centre lies at a place when it
 * is less than about half a step away from it, across and down: elements lie
 * on whole diagram units, and one that is a few units off would still be
 * covered.
 *
 * It asks each element once for the place its centre takes, instead of every
 * element at every place, so it is linear in the elements and ends after at
 * most one step per element (ADR ARC-11).
 */
export function freePlaceFrom(
    start: DiagramPoint,
    others: readonly ContentBoundsData[],
): DiagramPoint {
    const takenSteps = new Set<number>();
    for (const other of others) {
        const center = centerOf(other);
        const stepsRight = Math.round((center.x - start.x) / STEP);
        const stepsDown = Math.round((center.y - start.y) / STEP);
        if (stepsRight === stepsDown) {
            takenSteps.add(stepsRight);
        }
    }
    let steps = 0;
    while (takenSteps.has(steps)) {
        steps++;
    }
    return { x: start.x + steps * STEP, y: start.y + steps * STEP };
}
