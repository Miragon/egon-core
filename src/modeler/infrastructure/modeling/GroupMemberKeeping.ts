import CommandInterceptor from "diagram-js/lib/command/CommandInterceptor";
import EventBus from "diagram-js/lib/core/EventBus";
import ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type {
    Connection,
    Element,
    Parent,
    Shape,
} from "diagram-js/lib/model/Types";
import { isConnection } from "diagram-js/lib/util/ModelUtil";
import type { Point } from "diagram-js/lib/util/Types";

import {
    membersKeptOnRemoval,
    type StoryTreeNode,
} from "../../../story/domain/groupRemoval";
import { DomainStoryModeling } from "./DomainStoryModeling";

/** Lifting a member out of its group is bookkeeping, not a drag: nothing moves. */
const NO_MOVE: Point = { x: 0, y: 0 };

/**
 * Applies the domain's decision that removing a group keeps its members
 * (ADR EDT-6) to every `elements.delete`: the context pad, the Delete key and
 * cut all run it. The lifts are nested in the removal, so the whole removal is
 * one undo step (ADR EDT-5) and diagram-js' handlers own the inverse.
 * - Members move out first: `DeleteShapeHandler.preExecute` deletes children.
 * - `layout: false`: `BaseLayouter` would flatten every bendpoint to two points.
 * - Connections move separately: `MoveHelper.moveClosure` never re-parents
 *   them. `isConnection` is diagram-js' (`waypoints` check), because activities
 *   and annotation links are both moved as connections.
 * - `recurse: false` keeps a lifted group's own members inside it.
 * - `groupTeardown` tells `DomainStoryUpdater` to skip group re-adoption.
 */
export class GroupMemberKeeping extends CommandInterceptor {
    static override $inject: string[] = [
        "eventBus",
        "elementRegistry",
        "modeling",
    ];

    constructor(
        eventBus: EventBus,
        private readonly elementRegistry: ElementRegistry,
        private readonly modeling: DomainStoryModeling,
    ) {
        super(eventBus);

        this.preExecute("elements.delete", (event: any) => {
            this.liftKeptMembers(event.context.elements as Element[]);
        });
    }

    private liftKeptMembers(removedElements: readonly Element[]): void {
        const lifts = membersKeptOnRemoval(
            removedElements.map(({ id }) => id),
            this.storyTree(),
        );

        lifts.forEach(({ memberId, newParentId }) => {
            const member = this.elementRegistry.get(memberId) as Element;
            const newParent = this.elementRegistry.get(newParentId) as Parent;
            if (isConnection(member)) {
                this.modeling.moveConnection(
                    member as Connection,
                    NO_MOVE,
                    newParent,
                );
            } else {
                this.modeling.moveShape(
                    member as Shape,
                    NO_MOVE,
                    newParent,
                    undefined,
                    { recurse: false, layout: false, groupTeardown: true },
                );
            }
        });
    }

    private storyTree(): StoryTreeNode[] {
        return (this.elementRegistry.getAll() as Element[]).map((element) => ({
            id: element.id,
            type: element["type"],
            ...(element.parent ? { parentId: element.parent.id } : {}),
        }));
    }
}
