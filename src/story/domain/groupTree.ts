import { isGroup } from "./elementPredicates";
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

/** Elements the user drops together on one target. */
export interface Drop {
    /** In selection order. A created element is not in the tree yet. */
    readonly elements: readonly {
        readonly id: string;
        readonly type: string;
    }[];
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
 * which members a removal keeps (ADR EDT-6). A container is the background
 * or a group. The snapshot is nested, so every walk up ends at the
 * background.
 */
export class GroupTree {
    private readonly nodes = new Map<string, PlacedElement>();
    private readonly containers = new Map<string, PlacedElement>();

    constructor(private readonly background: PlacedElement) {
        this.index(background);
    }

    /**
     * The container a drop with a group lands in, or `undefined` for a drop
     * without one, which the rules alone judge. A group dropped on itself or
     * on one of its members stays in the nearest container it lies in.
     */
    landingContainer(drop: Drop): string | undefined {
        const groups = drop.elements.filter((element) => isGroup(element));
        if (!groups.length) return undefined;

        const { targetId } = drop;
        if (targetId === undefined) {
            return this.nearestContainerAtOrAbove(
                this.containers.get(groups[0].id),
            );
        }
        const blocking = groups.find((group) =>
            this.liesAtOrBelow(targetId, group.id),
        );
        return this.nearestContainerAtOrAbove(
            blocking
                ? this.containers.get(blocking.id)
                : this.nodes.get(targetId),
        );
    }

    /**
     * The elements the reshaped groups, and the groups a shifted element
     * entered, take in from their own container. Each group judges the
     * contents its container has when its turn comes, so later groups see
     * earlier moves; no member is ever released.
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
        const changes: MembershipChange[] = [];

        queue.forEach((group) => {
            const container = containers.get(group.id)!;
            if (!this.isContainer(container)) return;

            const into = contentsOf(group);
            const left = contentsOf(container).filter((candidate) => {
                if (candidate === group || !liesInside(candidate, group)) {
                    return true;
                }
                into.push(candidate);
                containers.set(candidate.id, group);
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

    /** An element that is not in the tree yet lies on the background. */
    private nearestContainerAtOrAbove(node: PlacedElement | undefined): string {
        let current = node;
        while (current && !this.isContainer(current)) {
            current = this.containers.get(current.id);
        }
        return (current ?? this.background).id;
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

/** Only a connection lacks an outline, and a group is no connection. */
function liesInside(candidate: PlacedElement, group: PlacedElement): boolean {
    return (
        candidate.bounds !== undefined &&
        isTopLeftInsideGroup(candidate.bounds, group.bounds!)
    );
}
