import { isGroup } from "./elementPredicates";
import { isTopLeftInsideGroup, type TopLeftPosition } from "./groupMembership";
import type { PlacedElement } from "./groupTree";

/**
 * The container a drop at the point lands in: the group drawn last of those
 * whose outline holds it, otherwise the background. A group draws its
 * members over itself, and a member may reach out of its group, so every
 * group is asked, in drawing order. Walked with a stack, because a chain of
 * groups may be deep (ADR ARC-11).
 */
export function containerAt(
    background: PlacedElement,
    point: TopLeftPosition,
): string {
    let container = background;
    const pending = [background];
    for (let node = pending.pop(); node; node = pending.pop()) {
        if (isGroup(node) && isTopLeftInsideGroup(point, node.bounds!)) {
            container = node;
        }
        for (let index = node.contents.length - 1; index >= 0; index--) {
            pending.push(node.contents[index]);
        }
    }
    return container.id;
}
