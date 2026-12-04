import { isGroup } from "./elementPredicates";

/** One element of a domain story and where it lies, as a removal sees it. */
export interface StoryTreeNode {
    readonly id: string;
    readonly type: string;
    /** Absent only for the background, which lies inside nothing. */
    readonly parentId?: string;
}

/** A member that stays when its group is removed, and where it goes. */
export interface MemberLift {
    readonly memberId: string;
    readonly newParentId: string;
}

/**
 * Removing a group keeps its members (ADR EDT-6): every member that is not
 * removed itself moves to the nearest ancestor of its group that stays.
 * Members of a group that stays move with it, so they are not listed.
 * Lifts follow the order of `tree`.
 */
export function membersKeptOnRemoval(
    removedIds: readonly string[],
    tree: readonly StoryTreeNode[],
): MemberLift[] {
    const removed: ReadonlySet<string | undefined> = new Set(removedIds);
    const nodesById = new Map<string | undefined, StoryTreeNode>(
        tree.map((node) => [node.id, node]),
    );
    const lifts: MemberLift[] = [];

    tree.forEach((node) => {
        const group = nodesById.get(node.parentId);
        if (removed.has(node.id) || !group || !removed.has(group.id)) return;
        if (!isGroup(group)) return;

        const newParentId = nearestKeptAncestor(group, removed, nodesById);
        if (newParentId !== undefined) {
            lifts.push({ memberId: node.id, newParentId });
        }
    });

    return lifts;
}

function nearestKeptAncestor(
    removedGroup: StoryTreeNode,
    removed: ReadonlySet<string | undefined>,
    nodesById: ReadonlyMap<string | undefined, StoryTreeNode>,
): string | undefined {
    let ancestorId = removedGroup.parentId;
    while (removed.has(ancestorId)) {
        ancestorId = nodesById.get(ancestorId)?.parentId;
    }
    return ancestorId;
}
