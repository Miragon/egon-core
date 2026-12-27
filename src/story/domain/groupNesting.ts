import type { ElementRecord } from "./elementRecord";
import { isGroup } from "./elementPredicates";
import { resolveElementReferences } from "./elementReferences";
import type { ElementRecordFields } from "./elementRecordValidation";
import { GROUP_NESTING_LIMIT, groupLevelsOf } from "./groupDepth";
import { fieldAt, refuse } from "./storyDocumentField";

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
 * round by round, each round in document order: a group at the root in
 * round 0, any other group in the round of the group it lies in, or one
 * round later when the story document lists it before that group. So a
 * nested group comes after its group even when the story document lists it
 * first. The other elements follow in document order.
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
    const groups = elements.filter((element) => isGroup(element));
    const groupIds = groups.map((group) => references.groupOf(group.id));
    const positionOf = new Map<string | undefined, number>(
        groups.map((group, position) => [group.id, position]),
    );

    const drawn = roundsOf(
        groupIds.map((groupId) => positionOf.get(groupId)),
    ).map((position) => nestedIn(groups[position], groupIds[position]));
    for (const element of elements) {
        if (isGroup(element)) continue;
        drawn.push(nestedIn(element, references.groupOf(element.id)));
    }
    return drawn;
}

/**
 * Checks that the groups, as {@link nestInGroups} nested them, nest at most
 * `GROUP_NESTING_LIMIT` deep (ADR EDT-9): diagram-js removes a group by
 * recursing once per level of nesting, so the editor could draw a deeper
 * story but not delete its groups, and editing never nests them deeper.
 *
 * @throws StoryDocumentRefusal naming the first group in draw order that
 * lies deeper, and the group it lies in.
 */
export function assertGroupsNestWithinLimit(
    nested: readonly PreparedElement[],
    fieldOf: ElementRecordFields,
): void {
    const groupIds = new Map(
        nested.map((element) => [element.id, element.groupId]),
    );
    const levels = groupLevelsOf(nested, (id) => groupIds.get(id));
    const tooDeep = nested.find(
        (element) => levels.depthOf(element.id) > GROUP_NESTING_LIMIT,
    );
    if (tooDeep === undefined) return;
    refuse(
        "groups-nested-too-deep",
        fieldAt(fieldOf(tooDeep.id), "parent"),
        `the group lies in ` +
            `${JSON.stringify(tooDeep.groupId)} at nesting depth ` +
            `${levels.depthOf(tooDeep.id)}, deeper than ${GROUP_NESTING_LIMIT}`,
    );
}

/**
 * The positions of the groups, round by round, each round in document order,
 * given the position of the group each group lies in. A story document may
 * nest its groups 20,000 deep, so each group's round is found once, walking
 * out on an explicit stack to the first group whose round is known
 * (ADR ARC-11). The walk ends, because no group lies in itself, however far
 * out.
 */
function roundsOf(
    enclosingPositions: readonly (number | undefined)[],
): number[] {
    const roundAt: number[] = [];
    const rounds: number[][] = [];
    enclosingPositions.forEach((_, position) => {
        const walk: number[] = [];
        for (
            let at: number | undefined = position;
            at !== undefined && roundAt[at] === undefined;
            at = enclosingPositions[at]
        ) {
            walk.push(at);
        }
        for (let at = walk.pop(); at !== undefined; at = walk.pop()) {
            const enclosing = enclosingPositions[at];
            roundAt[at] =
                enclosing === undefined
                    ? 0
                    : roundIn(roundAt[enclosing], enclosing, at);
        }
        (rounds[roundAt[position]] ??= []).push(position);
    });
    return rounds.flat();
}

/**
 * The round of the group at `position`, given the round of the group it lies
 * in at `enclosing`: a group listed before the group it lies in waits one
 * round for it.
 */
function roundIn(
    enclosingRound: number,
    enclosing: number,
    position: number,
): number {
    // Stryker disable next-line EqualityOperator: no group lies in itself, so the two positions never match
    return enclosing > position ? enclosingRound + 1 : enclosingRound;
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
