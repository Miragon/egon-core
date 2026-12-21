import type { ElementRecord } from "./elementRecord";
import { isGroup } from "./elementPredicates";
import { resolveElementReferences } from "./elementReferences";

/** An element that is not a connection, ready to draw. */
export interface PreparedElement {
    /** A fresh copy; it becomes the record of the drawn element. */
    readonly record: ElementRecord;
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
 * Puts the elements in draw order and nests each in the group it lies in, as
 * `resolveElementReferences` decides it (ADR DOC-2). The groups come first,
 * round by round, each round in document order: the groups at the root, then
 * the groups that lie in one of those, and so on. So a nested group comes
 * after its group even when the story document lists it first. The other
 * elements follow in document order.
 *
 * Every returned record is a copy without `children` (ADR DOC-2), and keeps
 * `parent` only where it nests the element; the given elements stay as they
 * are.
 */
export function nestInGroups(
    elements: readonly PreparedElement[],
): PreparedElement[] {
    const references = resolveElementReferences(
        elements.map((element) => element.record),
    );
    const drawnGroupIds = new Set<string>();
    const drawn: PreparedElement[] = [];

    // Ends, because the group an element lies in is always one of these
    // groups, and no group lies in itself, however far out.
    // `groupOf` walks the groups out to the root, so each group asks once
    // rather than once per round, or a deep nesting would take cubic time.
    let waiting = elements
        .filter((element) => isGroup(element))
        .map((group) => ({ group, groupId: references.groupOf(group.id) }));
    while (waiting.length > 0) {
        const stillWaiting: typeof waiting = [];
        for (const entry of waiting) {
            const { group, groupId } = entry;
            if (groupId === undefined || drawnGroupIds.has(groupId)) {
                drawn.push(nestedIn(group, groupId));
                drawnGroupIds.add(group.id);
            } else {
                stillWaiting.push(entry);
            }
        }
        waiting = stillWaiting;
    }

    for (const element of elements) {
        if (isGroup(element)) continue;
        drawn.push(nestedIn(element, references.groupOf(element.id)));
    }
    return drawn;
}

/** `groupId` left out: the element lies at the root. */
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
