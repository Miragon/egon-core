import { QuietCommandInterceptor } from "../../../shared/infrastructure/eventBusListeners";
import ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import EventBus from "diagram-js/lib/core/EventBus";
import CroppingConnectionDocking from "diagram-js/lib/layout/CroppingConnectionDocking";
import { Point } from "diagram-js/lib/util/Types";
import { Connection, Element, Shape } from "diagram-js/lib/model/Types";
import { isConnection } from "diagram-js/lib/util/ModelUtil";
import {
    GroupTree,
    type DroppedElement,
    type MembershipChange,
} from "../../../story/domain/groupTree";
import { placedStoryOf } from "../../../story/domain/placedStory";
import type { StoryGraphPort } from "../../../story/domain/ports/StoryGraphPort";
import { DomainStoryModeling } from "../modeling/DomainStoryModeling";

const NO_MOVE: Point = { x: 0, y: 0 };

/**
 * The commands that end a user action's group decisions. A nested one, such
 * as each `shape.create` of a paste or each `shape.move` of a bulk move,
 * defers taking in until the outermost has run, so no element is judged at a
 * position it is about to leave. `shape.append` and diagram-js's own commands
 * that align a selection are left out on purpose: each `shape.create` or
 * `shape.move` inside them is judged on its own.
 */
const ACTION_COMMANDS = [
    "elements.create",
    "shape.create",
    "elements.move",
    "shape.move",
    "spaceTool",
    "shape.resize",
    "story.alignToOrigin",
];

type LandingKey = "parent" | "newParent";

export class DomainStoryUpdater extends QuietCommandInterceptor {
    static override $inject: string[] = [
        "eventBus",
        "connectionDocking",
        "modeling",
        "domainStoryGraph",
        "elementRegistry",
    ];

    private depth = 0;
    private applying = false;
    private readonly changedIds: string[] = [];
    private readonly shiftedIds: string[] = [];

    constructor(
        eventBus: EventBus,
        private readonly connectionDocking: CroppingConnectionDocking,
        private readonly modeling: DomainStoryModeling,
        private readonly storyGraph: StoryGraphPort,
        private readonly elementRegistry: ElementRegistry,
    ) {
        super(eventBus);

        // Where a dropped group lands (ADR EDT-6, ADR EDT-9). Written before
        // diagram-js snapshots the old parent, so its handlers still record
        // the inverse.
        this.preExecute("shape.create", (event: any) => {
            this.land(event.context, "parent", [
                createdElementOf(event.context.shape),
            ]);
        });
        this.preExecute("shape.move", (event: any) => {
            if (event.context.newParent) {
                this.land(event.context, "newParent", [
                    movedElementOf(event.context.shape),
                ]);
            }
        });
        this.preExecute("elements.move", (event: any) => {
            if (event.context.newParent) {
                this.land(
                    event.context,
                    "newParent",
                    event.context.shapes.map(movedElementOf),
                );
            }
        });

        this.preExecute(ACTION_COMMANDS, (event: any) => {
            if (this.applying) return;
            const context = event.context;
            this.depth++;
            if (event.command === "elements.move") {
                this.changedIds.push(
                    ...context.shapes.map((shape: Shape) => shape.id),
                );
            } else if (event.command === "story.alignToOrigin") {
                this.changedIds.push(
                    ...context.elements.map(({ id }: Element) => id),
                );
            } else if (
                event.command === "shape.create" ||
                event.command === "shape.move"
            ) {
                this.changedIds.push(context.shape.id);
            }
        });
        this.postExecuted(ACTION_COMMANDS, (event: any) => {
            if (this.applying) return;
            const context = event.context;
            if (event.command === "shape.resize") {
                this.changedIds.push(context.shape.id);
            } else if (event.command === "spaceTool") {
                this.shiftedIds.push(
                    ...context.movingShapes.map((shape: Shape) => shape.id),
                );
            }
            if (--this.depth === 0) {
                this.apply(
                    this.tree().membersTakenIn({
                        changedIds: this.changedIds.splice(0),
                        shiftedIds: this.shiftedIds.splice(0),
                    }),
                );
            }
        });

        // Which members a removed group keeps (ADR EDT-6). They move out
        // before `DeleteShapeHandler` removes a group's members with it, and
        // inside the removal, so it stays one undo step (ADR EDT-5).
        this.preExecute("elements.delete", (event: any) => {
            this.apply(
                this.tree().membersKeptOnRemoval(
                    event.context.elements.map(({ id }: Element) => id),
                ),
            );
        });

        this.executed(
            ["connection.layout", "connection.create"],
            this.cropConnection(),
        );

        this.reverted(["connection.layout"], function (e) {
            delete e.context.cropped;
        });
    }

    private land(
        context: Record<LandingKey, Shape | undefined>,
        key: LandingKey,
        elements: DroppedElement[],
    ): void {
        if (this.applying) return;
        const id = this.tree().landingContainer({
            elements,
            targetId: context[key]?.id,
        });
        if (id !== undefined) {
            context[key] = this.elementRegistry.get(id) as Shape;
        }
    }

    /**
     * A membership move is no user action of its own, so `applying` keeps the
     * updater from landing or recording it.
     * - `layout: false`: `BaseLayouter` would flatten every bendpoint.
     * - `recurse: false`: a group that changes container keeps its members.
     * - A connection moves on its own: `MoveHelper` never moves a connection
     *   into another container. diagram-js' `isConnection` is used, because
     *   activities and annotation links are both connections to it.
     */
    private apply(changes: readonly MembershipChange[]): void {
        const applying = this.applying;
        this.applying = true;
        try {
            changes.forEach(({ elementId, containerId }) => {
                const element = this.elementRegistry.get(elementId) as Element;
                const container = this.elementRegistry.get(
                    containerId,
                ) as Shape;
                if (isConnection(element)) {
                    this.modeling.moveConnection(
                        element as Connection,
                        NO_MOVE,
                        container,
                    );
                } else {
                    this.modeling.moveShape(
                        element as Shape,
                        NO_MOVE,
                        container,
                        undefined,
                        { recurse: false, layout: false },
                    );
                }
            });
        } finally {
            this.applying = applying;
        }
    }

    /** Fresh for every question: a cached tree would miss the last command. */
    private tree(): GroupTree {
        return new GroupTree(placedStoryOf(this.storyGraph.storyGraph()));
    }

    private cropConnection(): (event: any) => void {
        return (event: any) => {
            const context = event.context,
                hints = context.hints || {};

            if (!context.cropped && hints.createElementsBehavior !== false) {
                const connection: Connection = context.connection;
                connection.waypoints =
                    this.connectionDocking.getCroppedWaypoints(
                        connection,
                        connection.source,
                        connection.target,
                    );
                context.cropped = true;
            }
        };
    }
}

/** A moved element lies in the tree, which knows what lies in it. */
function movedElementOf({ id, type }: Shape): DroppedElement {
    return { id, type };
}

interface CreatedElement extends DroppedElement {
    readonly contents: CreatedElement[];
}

/**
 * A created shape with what is created inside it: a paste links each
 * member to the copy of its group before it creates any of them, so a
 * pasted group is measured with its members (ADR EDT-9). Walked with a
 * stack, because the copy of a chain of groups is as deep as the chain
 * (ADR ARC-11).
 */
function createdElementOf(shape: Shape): DroppedElement {
    const created: CreatedElement = {
        id: shape.id,
        type: shape["type"],
        contents: [],
    };
    const pending = [{ shape, created }];
    for (let next = pending.pop(); next; next = pending.pop()) {
        for (const child of next.shape.children) {
            const member: CreatedElement = {
                id: child.id,
                type: child["type"],
                contents: [],
            };
            next.created.contents.push(member);
            // diagram-js gives a connection no children.
            if (!isConnection(child)) {
                pending.push({ shape: child as Shape, created: member });
            }
        }
    }
    return created;
}
