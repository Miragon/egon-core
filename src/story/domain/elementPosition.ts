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
 * @throws Error naming the field under `path`.
 */
export function assertDrawablePosition(
    record: PositionedRecord,
    path: string,
): void {
    assertDrawableCoordinate(record.x, `${path}.x`);
    assertDrawableCoordinate(record.y, `${path}.y`);
}

function assertDrawableCoordinate(value: unknown, path: string): void {
    if (Math.abs(finiteNumber(value, path)) > LARGEST_COORDINATE) {
        throw new Error(
            `${path}: expected a number from -${LARGEST_COORDINATE} to ${LARGEST_COORDINATE}`,
        );
    }
}

export function finiteNumber(value: unknown, path: string): number {
    if (typeof value !== "number" || !Number.isFinite(value)) {
        throw new Error(`${path}: expected a finite number`);
    }
    return value;
}
