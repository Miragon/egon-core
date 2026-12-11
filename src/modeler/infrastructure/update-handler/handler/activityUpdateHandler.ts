import { CommandContext } from "diagram-js/lib/command/CommandStack";
import EventBus from "diagram-js/lib/core/EventBus";
import CommandHandler from "diagram-js/lib/command/CommandHandler";
import { Connection, Element, ElementLike } from "diagram-js/lib/model/Types";
import type { Point } from "diagram-js/lib/util/Types";
import { ElementRegistryService } from "../../../service/ElementRegistryService";
import {
    LiveWaypoint,
    waypointRecord,
} from "../../../../story/domain/waypoint";
import { ActivitySequence } from "../../../../story/domain/activitySequence";
import { SequenceNumberWriter } from "../../popup/SequenceNumberWriter";

/**
 * The whole activity edit: label, allowance for parallel activities, and the
 * sequence number changes `ActivitySequence` decides for it. All of it lives
 * here so undo and redo cover every step; the popup only builds the context.
 */
export class ActivityChangedHandler implements CommandHandler {
    static $inject: string[] = [
        "domainStoryElementRegistryService",
        "eventBus",
        "sequenceNumberWriter",
    ];

    constructor(
        private readonly elementRegistryService: ElementRegistryService,
        private readonly eventBus: EventBus,
        private readonly writer: SequenceNumberWriter,
    ) {}

    /** Snapshots only: skipped on redo, so a mutation here breaks redo. */
    preExecute(context: CommandContext) {
        context.oldLabel = context.businessObject.name;
        context.oldMultipleNumberAllowed =
            context.businessObject.multipleNumberAllowed;
    }

    /**
     * Also the redo path (diagram-js re-runs `execute` alone). It may not use
     * the command stack: `CommandStack._atomicDo` throws "illegal invocation"
     * on nested actions.
     */
    execute(context: CommandContext): ElementLike[] {
        const businessObject = context.businessObject;
        const element: Element = context.element;

        // Before any write: the sequence decides on the activity as it was,
        // so a label-only edit renumbers nothing (ADR EDT-8). The popup sends
        // null for a cleared field; a context that leaves `newNumber` out
        // means the same.
        this.writer.apply(context, element, () =>
            new ActivitySequence(
                this.elementRegistryService.sequencedActivities(),
            ).changesFor({
                type: "edited",
                activityId: businessObject.id,
                sequenceNumber: context.newNumber ?? null,
                allowsParallelActivities:
                    context.newMultipleNumberAllowed ?? false,
            }),
        );

        businessObject.name = context.newLabel;
        businessObject.multipleNumberAllowed =
            context.newMultipleNumberAllowed ?? false;

        this.eventBus.fire("element.changed", { element });

        return [element];
    }

    /**
     * Restores verbatim, so undo never adds a key to a record from an older
     * story document.
     */
    revert(context: CommandContext): ElementLike[] {
        const businessObject = context.businessObject;
        const element = context.element;
        businessObject.name = context.oldLabel;
        businessObject.multipleNumberAllowed = context.oldMultipleNumberAllowed;
        this.writer.revert(context);

        this.eventBus.fire("element.changed", { element });

        return [element];
    }
}

/**
 * Reverses an activity and asks `ActivitySequence` for the sequence number
 * its new source leads to, so the swap and the sequence number undo as one.
 */
export class ActivityDirectionChangedHandler implements CommandHandler {
    static $inject: string[] = [
        "eventBus",
        "sequenceNumberWriter",
        "domainStoryElementRegistryService",
    ];

    constructor(
        private readonly eventBus: EventBus,
        private readonly writer: SequenceNumberWriter,
        private readonly elementRegistryService: ElementRegistryService,
    ) {}

    /** Snapshots only: skipped on redo. */
    preExecute(context: CommandContext) {
        context.oldWaypoints = context.element.waypoints;
    }

    execute(context: CommandContext): ElementLike[] {
        const businessObject = context.businessObject;
        const element: Connection = context.element;
        const swapSource = element.source;
        const waypoints = element.waypoints;
        // Copy, never reverse in place: imported connections can alias
        // `element.waypoints` and `businessObject.waypoints`.
        const newWaypoints = [...waypoints].reverse();

        element.source = element.target;
        businessObject.source = businessObject.target;
        element.target = swapSource;
        businessObject.target = swapSource?.id;
        element.waypoints = newWaypoints;
        businessObject.waypoints = copyWaypoints(newWaypoints);

        // After the swap: the sequence decides on the new source.
        this.writer.apply(context, element, () =>
            new ActivitySequence(
                this.elementRegistryService.sequencedActivities(),
            ).changesFor({ type: "sourceChanged", activityId: element.id }),
        );

        this.eventBus.fire("element.changed", { element });

        return [element];
    }

    revert(context: CommandContext): ElementLike[] {
        const semantic = context.businessObject;
        const element: Connection = context.element;
        this.writer.revert(context);

        const swapSource = element.source;
        element.source = element.target;
        semantic.source = semantic.target;
        element.target = swapSource;
        semantic.target = swapSource?.id;
        element.waypoints = context.oldWaypoints;
        semantic.waypoints = copyWaypoints(context.oldWaypoints);

        this.eventBus.fire("element.changed", { element });

        return [element];
    }
}

/**
 * Fresh records, so persisted geometry never aliases the live points, and each
 * keeps the unknown fields its point carried in (ADR DOC-4).
 */
function copyWaypoints(waypoints: readonly Point[]): Record<string, unknown>[] {
    return waypoints.map((point) =>
        waypointRecord(point as unknown as LiveWaypoint),
    );
}
