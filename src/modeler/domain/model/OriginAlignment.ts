/** A point or a distance in diagram coordinates. */
interface PointData {
    readonly x: number;
    readonly y: number;
}

/** Where the content's top left corner goes. */
const OFFSET: PointData = Object.freeze({ x: 150, y: 75 });

/** Content this close to the offset counts as aligned. */
const TOLERANCE = 50;

/**
 * How far the content moves so that its top left corner lies at the offset
 * from the origin (ADR EDT-1). An axis off by less than the tolerance stays;
 * `undefined` when both do.
 */
export function originAdjustment(
    contentOrigin: PointData,
): PointData | undefined {
    const x = axisAdjustment(OFFSET.x - contentOrigin.x);
    const y = axisAdjustment(OFFSET.y - contentOrigin.y);
    return x === 0 && y === 0 ? undefined : { x, y };
}

function axisAdjustment(distance: number): number {
    return Math.abs(distance) < TOLERANCE ? 0 : distance;
}
