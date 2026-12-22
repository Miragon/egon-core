import { isGroup } from "./elementPredicates";

/**
 * How deep groups may nest (ADR EDT-9). diagram-js removes a group by
 * recursing once per level of nesting and overflows at about 2,000 levels.
 */
export const GROUP_NESTING_LIMIT = 1000;

/** How deep each group lies and how many levels of groups it holds. */
export interface GroupLevels {
    /**
     * The number of groups a group lies in, plus one: 1 on the background.
     * 0 for the background and for an element that is no group.
     */
    depthOf(id: string): number;
    /**
     * 1 plus the largest height among a group's members. 0 for an element
     * that is no group, so a group that holds no group has height 1.
     */
    heightOf(id: string): number;
}

/**
 * Whether an element of `height` may lie directly in a container at
 * `depth`: its deepest group then lies at `depth + height`.
 */
export function nestsWithinLimit(depth: number, height: number): boolean {
    return depth + height <= GROUP_NESTING_LIMIT;
}

/**
 * The levels of the groups among `elements`. `groupOf` names the group an
 * element lies in, or nothing for one on the background; every group it
 * names is listed, and no group lies in itself, however far out. A story
 * document may nest its groups 20,000 deep, so the groups are walked from
 * the background in, level by level, instead of by recursion
 * (ADR ARC-11).
 */
export function groupLevelsOf(
    elements: readonly { readonly id: string; readonly type: string }[],
    groupOf: (id: string) => string | undefined,
): GroupLevels {
    const membersOf = new Map<string | undefined, Set<string>>();
    for (const element of elements) {
        if (!isGroup(element)) continue;
        const group = groupOf(element.id);
        membersOf.set(
            group,
            (membersOf.get(group) ?? new Set<string>()).add(element.id),
        );
    }

    // From the background in, level by level: each group comes after the
    // group it lies in, so read backwards, every member comes before its
    // group.
    const outermostFirst = [...(membersOf.get(undefined) ?? new Set<string>())];
    const depths = new Map<string, number>();
    for (const id of outermostFirst) {
        const group = groupOf(id);
        depths.set(id, group === undefined ? 1 : depths.get(group)! + 1);
        membersOf.get(id)?.forEach((member) => outermostFirst.push(member));
    }

    const heights = new Map<string, number>();
    for (let index = outermostFirst.length - 1; index >= 0; index--) {
        const id = outermostFirst[index];
        const height = heights.get(id) ?? 1;
        heights.set(id, height);
        const group = groupOf(id);
        if (group !== undefined) {
            heights.set(group, Math.max(heights.get(group) ?? 0, height + 1));
        }
    }

    return {
        depthOf: (id) => depths.get(id) ?? 0,
        heightOf: (id) => heights.get(id) ?? 0,
    };
}
