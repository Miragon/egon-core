import CommandInterceptor from "diagram-js/lib/command/CommandInterceptor";
import Canvas from "diagram-js/lib/core/Canvas";
import ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import EventBus from "diagram-js/lib/core/EventBus";
import CroppingConnectionDocking from "diagram-js/lib/layout/CroppingConnectionDocking";
import { Point } from "diagram-js/lib/util/Types";
import { assign, pick } from "min-dash";
import { Connection, Shape } from "diagram-js/lib/model/Types";
import { isGroup } from "../../../story/domain/elementPredicates";
import {
    GroupTree,
    type MembershipChange,
} from "../../../story/domain/groupTree";
import { LiveWaypoint, waypointRecord } from "../../../story/domain/waypoint";
import { DomainStoryModeling } from "../modeling/DomainStoryModeling";
import { placedStoryOf } from "../modeling/storyTree";

const NO_MOVE: Point = { x: 0, y: 0 };

/**
 * The commands that end a user action's group decisions. A nested one, such
 * as each `shape.create` of a paste or each `shape.move` of a bulk move,
 * defers taking in until the outermost has run, so no element is judged at a
 * position it is about to leave. `shape.append` and the align commands are
 * left out on purpose: each `shape.create` or `shape.move` inside them is
 * judged on its own.
 */
const ACTION_COMMANDS = [
    "elements.create",
    "shape.create",
    "elements.move",
    "shape.move",
    "spaceTool",
    "shape.resize",
];

interface AdoptionHints {
    groupTeardown?: boolean;
}

type LandingKey = "parent" | "newParent";

export class DomainStoryUpdater extends CommandInterceptor {
    static override $inject: string[] = [
        "eventBus",
        "connectionDocking",
        "modeling",
        "canvas",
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
        private readonly canvas: Canvas,
        private readonly elementRegistry: ElementRegistry,
    ) {
        super(eventBus);

        // Where a dropped group lands (ADR EDT-6). Written before diagram-js
        // snapshots the old parent, so its handlers still record the inverse.
        this.preExecute("shape.create", (event: any) => {
            this.land(event.context, "parent", [event.context.shape]);
        });
        this.preExecute("shape.move", (event: any) => {
            if (event.context.newParent) {
                this.land(event.context, "newParent", [event.context.shape]);
            }
        });
        this.preExecute("elements.move", (event: any) => {
            if (event.context.newParent) {
                this.land(event.context, "newParent", event.context.shapes);
            }
        });

        this.preExecute(ACTION_COMMANDS, (event: any) => {
            const context = event.context;
            if (this.skip(context)) return;
            this.depth++;
            if (event.command === "elements.move") {
                this.changedIds.push(
                    ...context.shapes.map((shape: Shape) => shape.id),
                );
            } else if (
                event.command === "shape.create" ||
                event.command === "shape.move"
            ) {
                this.changedIds.push(context.shape.id);
            }
        });
        this.postExecuted(ACTION_COMMANDS, (event: any) => {
            const context = event.context;
            if (this.skip(context)) return;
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

        // Order matters: cropping must run before updateElement.
        this.executed(
            ["connection.layout", "connection.create"],
            this.cropConnection(),
        );

        this.reverted(["connection.layout"], function (e) {
            delete e.context.cropped;
        });

        const SHAPE_COMMANDS = [
            "shape.create",
            "shape.move",
            "shape.delete",
            "shape.resize",
        ];

        this.executed(SHAPE_COMMANDS, this.updateElement());

        this.reverted(SHAPE_COMMANDS, this.updateElement());

        this.executed(
            [
                "connection.create",
                "connection.reconnect",
                "connection.updateWaypoints",
                "connection.delete",
                "connection.layout",
                "connection.move",
            ],
            this.updateConnection(),
        );

        this.reverted(
            [
                "connection.create",
                "connection.reconnect",
                "connection.updateWaypoints",
                "connection.delete",
                "connection.layout",
                "connection.move",
            ],
            this.updateConnection(),
        );
    }

    private updateElement(): (event: any) => void {
        return (event: any) => {
            const context = event.context,
                shape: Shape = context.shape;

            if (!shape) {
                return;
            }
            const businessObject = shape.businessObject;
            assign(businessObject, pick(shape, ["x", "y"]));

            if (isGroup(shape)) {
                assign(businessObject, pick(shape, ["height", "width"]));
            }
            // Clear on leaving a group, or the export names a stale group.
            if (shape.parent && isGroup(shape.parent)) {
                assign(businessObject, {
                    parent: shape.parent.id,
                });
            } else {
                delete businessObject.parent;
            }
        };
    }

    /**
     * A move that takes an element in, or that `GroupMemberKeeping` makes for
     * a removed group's members, is no user action of its own.
     */
    private skip(context: { hints?: AdoptionHints }): boolean {
        return this.applying || !!context.hints?.groupTeardown;
    }

    private land(
        context: Record<LandingKey, Shape | undefined> & {
            hints?: AdoptionHints;
        },
        key: LandingKey,
        shapes: Shape[],
    ): void {
        if (this.skip(context)) return;
        const id = this.tree().landingContainer({
            elements: shapes.map(({ id, type }) => ({ id, type })),
            targetId: context[key]?.id,
        });
        if (id !== undefined) {
            context[key] = this.elementRegistry.get(id) as Shape;
        }
    }

    private apply(changes: readonly MembershipChange[]): void {
        const applying = this.applying;
        this.applying = true;
        try {
            changes.forEach(({ elementId, containerId }) => {
                this.modeling.moveShape(
                    this.elementRegistry.get(elementId) as Shape,
                    NO_MOVE,
                    this.elementRegistry.get(containerId) as Shape,
                    undefined,
                    { recurse: false, layout: false },
                );
            });
        } finally {
            this.applying = applying;
        }
    }

    /** Fresh for every question: a cached tree would miss the last command. */
    private tree(): GroupTree {
        return new GroupTree(placedStoryOf(this.canvas));
    }

    private updateConnection(): (event: any) => void {
        return (event: any) => {
            const context = event.context,
                connection: Connection = context.connection,
                businessObject = connection.businessObject;

            // Read the ends off the connection: by `executed`/`reverted` the
            // reconnect has already written them there.
            const source = connection.source,
                target = connection.target;

            assign(businessObject, {
                waypoints: this.copyWaypoints(connection),
            });

            if (source) {
                if (!businessObject.source) {
                    assign(businessObject, { source: source.id });
                } else {
                    businessObject.source = source.id;
                }
            }
            if (target) {
                if (!businessObject.target) {
                    assign(businessObject, { target: target.id });
                } else {
                    businessObject.target = target.id;
                }
            }
        };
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

    /**
     * diagram-js moves a point in place and replaces only the points a layout
     * recomputes, so an imported point keeps its unknown fields until its
     * route changes, and an undo restores them (ADR DOC-4).
     */
    private copyWaypoints(connection: Connection): Record<string, unknown>[] {
        return connection.waypoints.map((point) =>
            waypointRecord(point as unknown as LiveWaypoint),
        );
    }
}
