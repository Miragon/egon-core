export function degrees(radians: number): number {
    return (radians * 180) / Math.PI;
}

export function angleBetween(startPoint: Point, endPoint: Point): number {
    // Measured from the vertical, negative for an endpoint to the left, so
    // that one formula per vertical half covers both of its quadrants.
    const fromVertical = degrees(
        Math.atan2(
            endPoint.x - startPoint.x,
            Math.abs(startPoint.y - endPoint.y),
        ),
    );
    return startPoint.y >= endPoint.y ? 90 - fromVertical : 270 + fromVertical;
}

export function positionsMatch(
    width: number,
    height: number,
    elementX: number,
    elementY: number,
    clickX: number,
    clickY: number,
): boolean {
    if (clickX > elementX && clickX < elementX + width) {
        if (clickY > elementY && clickY < elementY + height) {
            return true;
        }
    }
    return false;
}

export interface Point {
    x: number;
    y: number;
}
