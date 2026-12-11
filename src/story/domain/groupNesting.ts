import type { BusinessObject } from "./businessObject";
import { isGroup } from "./elementPredicates";

/** An element that is not a connection, ready to draw. */
export interface PreparedElement {
    /** A fresh copy; it becomes the record of the drawn element. */
    readonly record: BusinessObject;
    readonly id: string;
    readonly type: string;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    /** Only when the element lies in a group listed earlier. */
    readonly groupId?: string;
}

/**
 * Puts the elements in draw order and nests each in the group its `parent`
 * names. The groups come first, each after the group it lies in, so a nested
 * group keeps its membership even when the story document lists it first.
 * The other elements follow in document order.
 *
 * A group goes out once it has no `parent`, an empty one counting as none,
 * or once the group its `parent` names has gone out. When a round lets none
 * go out, every remaining group goes to the root: its `parent` names no
 * element, names one that is no group, or the groups lie in each other. An element that is no group lies in its
 * `parent` only when that names a group, one at the root included.
 *
 * Every returned record is a copy without `children` (ADR DOC-2), and keeps
 * `parent` only where it nests the element; the given elements stay as they
 * are.
 */
export function nestInGroups(
    elements: readonly PreparedElement[],
): PreparedElement[] {
    const groups = elements.filter((element) => isGroup(element));
    const groupIds = new Set(groups.map((group) => group.id));
    const drawnGroupIds = new Set<string>();
    const drawn: PreparedElement[] = [];

    // Ends at the latest when a round lets no group go out, which an empty
    // round is too.
    let waiting = groups;
    for (;;) {
        const stillWaiting: PreparedElement[] = [];
        for (const group of waiting) {
            const parent = parentOf(group);
            if (!parent || drawnGroupIds.has(parent)) {
                drawn.push(nestedIn(group, parent));
                drawnGroupIds.add(group.id);
            } else {
                stillWaiting.push(group);
            }
        }
        if (stillWaiting.length === waiting.length) {
            drawn.push(...stillWaiting.map((group) => nestedIn(group)));
            break;
        }
        waiting = stillWaiting;
    }

    for (const element of elements) {
        if (groupIds.has(element.id)) continue;
        const parent = parentOf(element);
        drawn.push(
            nestedIn(element, parent && groupIds.has(parent) ? parent : ""),
        );
    }
    return drawn;
}

function parentOf(element: PreparedElement): string | undefined {
    return (element.record as unknown as Record<string, unknown>)["parent"] as
        string | undefined;
}

/** `groupId` empty or left out: the element lies at the root. */
function nestedIn(element: PreparedElement, groupId?: string): PreparedElement {
    const { id, type, x, y, width, height } = element;
    const record = {
        ...(element.record as unknown as Record<string, unknown>),
    };
    delete record["children"];
    delete record["parent"];
    if (!groupId) {
        return { record: record as never, id, type, x, y, width, height };
    }
    record["parent"] = groupId;
    return { record: record as never, id, type, x, y, width, height, groupId };
}
