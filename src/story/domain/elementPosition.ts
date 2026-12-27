import {
    fieldAt,
    finiteNumber,
    refuse,
    type StoryDocumentField,
} from "./storyDocumentField";

/**
 * The largest 32-bit float. Drawing an element hands its position to SVG as
 * such floats, and the browser throws an error that names no element for a
 * number past it. `Math.fround` is no test for that: it rounds the numbers
 * just past the largest float down to it, and Chromium throws for them too.
 */
const LARGEST_COORDINATE = 3.4028234663852886e38;

interface PositionedRecord {
    readonly x?: unknown;
    readonly y?: unknown;
}

/**
 * Checks where an element lies (ADR DOC-2). A size and a waypoint have no
 * such bound, because drawing hands them to SVG as text, which does not throw.
 *
 * @throws StoryDocumentRefusal naming the coordinate of `element`.
 */
export function assertDrawablePosition(
    record: PositionedRecord,
    element: StoryDocumentField,
): void {
    assertDrawableCoordinate(record.x, fieldAt(element, "x"));
    assertDrawableCoordinate(record.y, fieldAt(element, "y"));
}

function assertDrawableCoordinate(
    value: unknown,
    field: StoryDocumentField,
): void {
    if (Math.abs(finiteNumber(value, field)) > LARGEST_COORDINATE) {
        refuse(
            "position-out-of-range",
            field,
            `expected a number from -${LARGEST_COORDINATE} to ${LARGEST_COORDINATE}`,
        );
    }
}
