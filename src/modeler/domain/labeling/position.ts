import { angleBetween } from "../../../shared/domain/mathExtensions";
import { Waypoint } from "../../../story/domain/waypoint";

type Coordinate = Pick<Waypoint, "x" | "y">;

export function countLines(str: string) {
    return str.split(/\r\n|\r|\n/).length;
}

export function labelPosition(waypoints: readonly Coordinate[], lines = 1) {
    const angles = waypoints
        .slice(1)
        .map((endPoint, i) => angleBetween(waypoints[i], endPoint));
    const selected = selectPartOfActivity(waypoints, angles);
    const startPoint = waypoints[selected];
    const endPoint = waypoints[selected + 1];

    return {
        x: labelPositionX(startPoint, endPoint),
        y: labelPositionY(startPoint, endPoint, lines),
        selected,
    };
}

export function labelPositionX(startPoint: Coordinate, endPoint: Coordinate) {
    const angle = angleBetween(startPoint, endPoint);
    let offsetX = 0;
    if (angle > 0 && angle < 90) {
        // endpoint in upper right quadrant
        offsetX = 5 - angle / 6;
    } else if (angle > 90 && angle < 270) {
        // endpoint in the left half: each quadrant's formula turns negative
        // in the other quadrant, so the larger one belongs to the endpoint.
        // Math.abs(angle - 180) / 18 is equal only in exact arithmetic; it
        // rounds the upper-left quadrant differently.
        offsetX = Math.max(5 - (angle - 90) / 18, (angle - 180) / 18);
    } else if (angle > 270) {
        // endpoint in lower right quadrant
        offsetX = 5 - (angle - 270) / 6;
    }
    return offsetX + (startPoint.x + endPoint.x) / 2;
}

export function labelPositionY(
    startPoint: Coordinate,
    endPoint: Coordinate,
    lines = 1,
) {
    const angle = angleBetween(startPoint, endPoint);
    let offsetY;
    if (angle < 180) {
        // endpoint in the upper half: the upper-right formula is positive
        // only up to 90° and the upper-left one negative only beyond it, so
        // clamping each to its sign leaves the endpoint's quadrant alone.
        offsetY =
            Math.max(15 - angle / 6, 0) +
            Math.min((-(angle - 90) / 9) * lines, 0);
    } else if (angle < 270) {
        // endpoint in lower left quadrant, or due left
        offsetY = 15 - (angle - 180) / 3;
    } else {
        // endpoint in lower right quadrant, or straight down
        offsetY = (-(angle - 270) / 9) * lines;
    }
    return offsetY + (startPoint.y + endPoint.y) / 2;
}

export function selectPartOfActivity(
    waypoints: readonly Coordinate[],
    angleActivity: readonly number[],
) {
    const lineLength = 49;
    let selectedActivity = 0;

    // n waypoints define only n - 1 segments, so the final waypoint has no
    // following point or angle.
    for (let i = 0; i < waypoints.length - 1; i++) {
        if (angleActivity[i] === 0 || angleActivity[i] === 180) {
            const length = Math.abs(waypoints[i].x - waypoints[i + 1].x);
            if (length > lineLength) {
                selectedActivity = i;
            }
        }
    }
    return selectedActivity;
}
