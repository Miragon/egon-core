import { isGroup } from "./elementPredicates";
import {
    GROUP_NESTING_LIMIT,
    groupLevelsOf,
    nestsWithinLimit,
    type GroupLevels,
} from "./groupDepth";
import { isTopLeftInsideGroup, type GroupBounds } from "./groupMembership";

/** One element of a domain story, where it lies and what lies inside it. */
export interface PlacedElement {
    readonly id: string;
    readonly type: string;
    /** Absent for an activity or an annotation link: a connection has no outline. */
    readonly bounds?: GroupBounds;
    /** What lies directly inside it, in drawing order. */
    readonly contents: readonly PlacedElement[];
}

/** An element that is to lie directly inside another container. */
export interface MembershipChange {
    readonly elementId: string;
    readonly containerId: string;
}

/** One element the user drops. A created element is not in the tree yet. */
export interface DroppedElement {
    readonly id: string;
    readonly type: string;
    /**
     * What is created inside a created element, such as the members of a
     * pasted group. An element in the tree is measured by what lies in it
     * there.
     */
    readonly contents?: readonly DroppedElement[];
}

/** Elements the user drops together on one target. */
export interface Drop {
    /** In selection order. */
    readonly elements: readonly DroppedElement[];
    readonly targetId: string | undefined;
}

/** What one user action moved, resized or created. */
export interface Reshaping {
    /** Created, moved (directly or carried) or resized, in command order; repeats allowed. */
    readonly changedIds: readonly string[];
    /** Moved by the space tool, in its order. */
    readonly shiftedIds: readonly string[];
}

/**
 * Group nesting over a snapshot of a domain story: where a dropped group
 * lands without lying inside itself, which elements a group takes in, and
 * which members a removal keeps (ADR EDT-6). Neither a landing nor a
 * taking in nests groups deeper than the limit (ADR EDT-9). A container is
 * the background or a group. The snapshot is nested, so every walk up ends
 * at the background.
 */
export class GroupTree {
    private readonly nodes = new Map<string, PlacedElement>();
    private readonly containers = new Map<string, PlacedElement>();
    private readonly levels: GroupLevels;

    constructor(private readonly background: PlacedElement) {
        this.index(background);
        this.levels = levelsBelow(background);
    }

    /**
     * The container a drop with a group lands in, or `undefined` for a drop
     * without one, which the rules alone judge. A group dropped on itself or
     * on one of its members stays in the nearest container it lies in. From
     * there the drop climbs to the nearest container that its tallest group
     * fits in; the background takes every drop.
     */
    landingContainer(drop: Drop): string | undefined {
        const groups = drop.elements.filter((element) => isGroup(element));
        if (!groups.length) return undefined;

        const height = groups.reduce(
            (tallest, group) => Math.max(tallest, this.heightOf(group)),
            0,
        );
        const { targetId } = drop;
        if (targetId === undefined) {
            return this.fittingContainerAtOrAbove(
                this.containers.get(groups[0].id),
                height,
            );
        }
        const blocking = groups.find((group) =>
            this.liesAtOrBelow(targetId, group.id),
        );
        return this.fittingContainerAtOrAbove(
            blocking
                ? this.containers.get(blocking.id)
                : this.nodes.get(targetId),
            height,
        );
    }

    /**
     * The elements the reshaped groups, and the groups a shifted element
     * entered, take in from their own container. Each group judges the
     * contents its container has when its turn comes, so later groups see
     * earlier moves, and the depths and heights those moves left; no member
     * is ever released. A group takes in only a candidate whose groups then
     * stay within the limit.
     */
    membersTakenIn(reshaping: Reshaping): readonly MembershipChange[] {
        const queue = this.groupsToJudge(reshaping);
        const contents = new Map<string, PlacedElement[]>();
        const containers = new Map(this.containers);
        const contentsOf = (node: PlacedElement): PlacedElement[] => {
            const list = contents.get(node.id) ?? [...node.contents];
            contents.set(node.id, list);
            return list;
        };
        const heights = new Map<string, number>();
        const heightOf = (node: PlacedElement): number =>
            heights.get(node.id) ?? this.levels.heightOf(node.id);
        // A member makes its group, and every group above it, at least one
        // level taller than itself. Each group stays taller than every group
        // in it, so the walk ends at the first group that is tall enough
        // already, and an element that is no group costs one step.
        const raise = (group: PlacedElement, height: number): void => {
            for (
                let node: PlacedElement | undefined = group;
                node;
                node = containers.get(node.id)
            ) {
                if (!isGroup(node)) continue;
                // Stryker disable next-line EqualityOperator: a group exactly as tall walks on and sets each height it already has
                if (heightOf(node) >= height) return;
                heights.set(node.id, height++);
            }
        };
        const changes: MembershipChange[] = [];

        queue.forEach((group) => {
            const container = containers.get(group.id)!;
            if (!this.isContainer(container)) return;

            const depth = depthIn(containers, group);
            const into = contentsOf(group);
            const left = contentsOf(container).filter((candidate) => {
                if (
                    candidate === group ||
                    !liesInside(candidate, group) ||
                    !nestsWithinLimit(depth, heightOf(candidate))
                ) {
                    return true;
                }
                into.push(candidate);
                containers.set(candidate.id, group);
                raise(group, heightOf(candidate) + 1);
                changes.push({
                    elementId: candidate.id,
                    containerId: group.id,
                });
                return false;
            });
            contents.set(container.id, left);
        });

        return changes;
    }

    /**
     * Removing a group keeps its members (ADR EDT-6): every member that is
     * not removed itself moves to the nearest ancestor of its group that
     * stays, in drawing order. Members of a group that stays move with it, so
     * they are not listed. The background always stays.
     */
    membersKeptOnRemoval(
        removedIds: readonly string[],
    ): readonly MembershipChange[] {
        const removed = new Set(removedIds);
        const changes: MembershipChange[] = [];

        // A preorder walk with a stack: each member carries where a kept
        // member of its container lifts to, so no member walks up the tree.
        // The background is no group and lifts to itself, so listing it
        // removes nothing.
        const pending: Lift[] = [];
        const visitContentsOf = (container: PlacedElement, liftTo: string) => {
            for (
                let index = container.contents.length - 1;
                index >= 0;
                index--
            ) {
                pending.push({
                    member: container.contents[index],
                    container,
                    liftTo,
                });
            }
        };
        visitContentsOf(this.background, this.background.id);
        for (let lift = pending.pop(); lift; lift = pending.pop()) {
            const { member, container, liftTo } = lift;
            const containerRemoved = removed.has(container.id);
            if (
                containerRemoved &&
                isGroup(container) &&
                !removed.has(member.id)
            ) {
                changes.push({ elementId: member.id, containerId: liftTo });
            }
            visitContentsOf(member, containerRemoved ? liftTo : container.id);
        }

        return changes;
    }

    /** A stack instead of recursion, so a deep chain of groups costs no stack. */
    private index(background: PlacedElement): void {
        const pending = [background];
        for (let node = pending.pop(); node; node = pending.pop()) {
            this.nodes.set(node.id, node);
            for (const member of node.contents) {
                this.containers.set(member.id, node);
                pending.push(member);
            }
        }
    }

    /** Changed groups first, then the groups shifted elements entered. */
    private groupsToJudge(reshaping: Reshaping): PlacedElement[] {
        // A set keeps its insertion order, so each group is judged once, at
        // its first place.
        const queue = new Set<PlacedElement>();

        reshaping.changedIds.forEach((id) => {
            const node = this.nodes.get(id);
            if (isGroup(node)) queue.add(node!);
        });
        reshaping.shiftedIds.forEach((id) => {
            const container = this.containers.get(id);
            if (!container) return;
            const shifted = this.nodes.get(id)!;
            container.contents
                .filter(
                    (sibling) =>
                        isGroup(sibling) && liesInside(shifted, sibling),
                )
                .forEach((group) => queue.add(group));
        });

        return [...queue];
    }

    private liesAtOrBelow(id: string, groupId: string): boolean {
        for (
            let current: string | undefined = id;
            current !== undefined;
            current = this.containers.get(current)?.id
        ) {
            if (current === groupId) return true;
        }
        return false;
    }

    /** The nearest container at or above `node` that `height` fits in. */
    private fittingContainerAtOrAbove(
        node: PlacedElement | undefined,
        height: number,
    ): string {
        let container = this.nearestContainerAtOrAbove(node);
        while (
            container !== this.background &&
            !nestsWithinLimit(this.levels.depthOf(container.id), height)
        ) {
            container = this.nearestContainerAtOrAbove(
                this.containers.get(container.id),
            );
        }
        return container.id;
    }

    /** An element that is not in the tree yet lies on the background. */
    private nearestContainerAtOrAbove(
        node: PlacedElement | undefined,
    ): PlacedElement {
        let current = node;
        while (current && !this.isContainer(current)) {
            current = this.containers.get(current.id);
        }
        return current ?? this.background;
    }

    private heightOf(element: DroppedElement): number {
        return this.nodes.has(element.id)
            ? this.levels.heightOf(element.id)
            : levelsBelow(element).heightOf(element.id);
    }

    private isContainer(node: PlacedElement): boolean {
        return node === this.background || isGroup(node);
    }
}

/**
 * A member met by the walk over a removal, with where it lifts to if its
 * container goes: the nearest ancestor of that container that stays.
 */
interface Lift {
    readonly member: PlacedElement;
    readonly container: PlacedElement;
    readonly liftTo: string;
}

/**
 * The levels of the groups in and below `root`, walked with a stack. An
 * element that is no group but holds others, as in a damaged story, passes
 * the group it lies in on to them.
 */
function levelsBelow(root: DroppedElement): GroupLevels {
    const elements: DroppedElement[] = [];
    const enclosingGroups = new Map<string, string | undefined>();
    const pending = [root];
    for (let node = pending.pop(); node; node = pending.pop()) {
        elements.push(node);
        for (const member of node.contents ?? []) {
            enclosingGroups.set(
                member.id,
                isGroup(node) ? node.id : enclosingGroups.get(node.id),
            );
            pending.push(member);
        }
    }
    return groupLevelsOf(elements, (id) => enclosingGroups.get(id));
}

/**
 * Counted afresh: a group taken in earlier lies one level deeper now. The
 * count stops one level past the limit, where nothing fits any more, so
 * judging every group of a chain deeper than the limit costs no more than
 * the limit per group (ADR ARC-11).
 */
function depthIn(
    containers: ReadonlyMap<string, PlacedElement>,
    group: PlacedElement,
): number {
    let depth = 0;
    for (
        let node: PlacedElement | undefined = group;
        // Stryker disable next-line ConditionalExpression: the bound only stops the count where every decision is already no
        node && depth <= GROUP_NESTING_LIMIT;
        node = containers.get(node.id)
    ) {
        if (isGroup(node)) depth++;
    }
    return depth;
}

/** Only a connection lacks an outline, and a group is no connection. */
function liesInside(candidate: PlacedElement, group: PlacedElement): boolean {
    return (
        candidate.bounds !== undefined &&
        isTopLeftInsideGroup(candidate.bounds, group.bounds!)
    );
}
