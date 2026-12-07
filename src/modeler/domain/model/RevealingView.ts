import type { ContentBoundsData } from "./FreeArea";
import type { ViewportData } from "./Viewport";

/**
 * The view that shows a box with `padding` diagram units around it. A view
 * that already shows it stays where it is, so revealing an element the user
 * can see does not move the canvas under them. Otherwise the box is centred
 * at the same zoom, which also keeps it in view when it is larger than the
 * view. The result has only the four fields of a view, also when it is
 * unmoved, so a caller compares it by value (`Viewport.equals`), never by
 * identity.
 */
export function viewRevealing(
    view: ViewportData,
    box: ContentBoundsData,
    padding: number,
): ViewportData {
    const shows =
        box.x - padding >= view.x &&
        box.y - padding >= view.y &&
        box.x + box.width + padding <= view.x + view.width &&
        box.y + box.height + padding <= view.y + view.height;
    if (shows) {
        return { x: view.x, y: view.y, width: view.width, height: view.height };
    }
    return {
        x: box.x + box.width / 2 - view.width / 2,
        y: box.y + box.height / 2 - view.height / 2,
        width: view.width,
        height: view.height,
    };
}
