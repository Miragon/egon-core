import { CommandContext } from "diagram-js/lib/command/CommandStack";
import EventBus from "diagram-js/lib/core/EventBus";
import CommandHandler from "diagram-js/lib/command/CommandHandler";
import { Connection, Element, ElementLike } from "diagram-js/lib/model/Types";
import type { Point } from "diagram-js/lib/util/Types";
import { ElementRegistryService } from "../../../service/ElementRegistryService";
import { ActivityCanvasObject } from "../../../../story/domain/canvasObject";
import { restoredNumberAssignments } from "../../../../story/domain/activityNumbering";
import { isActor } from "../../../../story/domain/elementPredicates";
import { changesNumbering } from "../../../../story/domain/activityEdit";
import {
    LiveWaypoint,
    waypointRecord,
} from "../../../../story/domain/waypoint";
import { ActivitySequence } from "../../../../story/domain/activitySequence";
import { DomainStoryNumberingRegistry } from "../../popup/DomainStoryNumberingRegistry";
import { SequenceNumberWriter } from "../../popup/SequenceNumberWriter";

/**
 * The whole activity-edit transaction: label, number, multiple-number allowance
 * and the renumbering cascade. All of it lives here so undo and redo cover every
 * step; the popup only builds the context.
 */
export class ActivityChangedHandler implements CommandHandler {
    static $inject: string[] = [
        "domainStoryElementRegistryService",
        "eventBus",
        "domainStoryNumberingRegistry",
    ];

    constructor(
        private readonly elementRegistryService: ElementRegistryService,
        private readonly eventBus: EventBus,
        private readonly numberingRegistry: DomainStoryNumberingRegistry,
    ) {}

    /** Snapshots only: skipped on redo, so a mutation here breaks redo. */
    preExecute(context: CommandContext) {
        context.oldLabel = context.businessObject.name;
        context.oldNumber = context.businessObject.number;
        context.oldMultipleNumberAllowed =
            context.businessObject.multipleNumberAllowed;
        context.oldNumbersWithIDs = this.numberingRegistry.getNumbersAndIDs();
        context.oldMultipleNumberRegistry =
            this.numberingRegistry.snapshotMultipleNumberRegistry();
    }

    /**
     * Also the redo path (diagram-js re-runs `execute` alone), so the cascade must
     * run here. It may not use the command stack: `CommandStack._atomicDo` throws
     * "illegal invocation" on nested actions.
     *
     * The truthiness guard on `newNumber` matters: `PopupMenu` maps an empty field
     * to `0`, and cascading from `0` would renumber everything from the registry's
     * `[false]` sentinel slot. Clearing an actor-sourced activity's number mints a
     * new one so the step stays in the sequence.
     */
    execute(context: CommandContext): ElementLike[] {
        const businessObject = context.businessObject;
        const element: Element = context.element;

        // Read pre-mutation: the cascade must see the numbers it has to move.
        const activities =
            this.elementRegistryService.getActivitiesFromActors();

        businessObject.name = context.newLabel;
        // `null`, never `undefined`: `JSON.stringify` drops `undefined`, and every
        // fixture persists `"number": null` for an unnumbered activity.
        businessObject.number = context.newNumber ?? null;
        businessObject.multipleNumberAllowed =
            context.newMultipleNumberAllowed ?? false;

        // After the clear above, so the new number cannot collide with this
        // activity's old one.
        if (!context.newNumber && isActor(element["source"])) {
            businessObject.number =
                this.numberingRegistry.generateAutomaticNumber();
        }

        // Compares with the `preExecute` snapshot, which redo keeps, because
        // the cascade compacts gaps above the number even when it stays.
        if (
            context.newNumber &&
            changesNumbering(
                {
                    number: context.oldNumber,
                    multipleNumberAllowed: context.oldMultipleNumberAllowed,
                },
                {
                    label: context.newLabel,
                    sequenceNumber: context.newNumber,
                    allowsParallelActivities:
                        businessObject.multipleNumberAllowed,
                },
            )
        ) {
            this.numberingRegistry.updateExistingNumbersAtEditing(activities, {
                id: businessObject.id,
                number: context.newNumber,
                multipleAllowed: businessObject.multipleNumberAllowed,
            });
        }

        // Only this element: the registry already fired `element.changed` for the
        // cascaded ones, and returning them would redraw them twice.
        this.eventBus.fire("element.changed", { element });

        return [element];
    }

    revert(context: CommandContext): ElementLike[] {
        const semantic = context.businessObject;
        const element = context.element;
        semantic.name = context.oldLabel;
        semantic.number = context.oldNumber;
        semantic.multipleNumberAllowed = context.oldMultipleNumberAllowed;

        this.numberingRegistry.restoreMultipleNumberRegistry(
            context.oldMultipleNumberRegistry,
        );

        // Re-assigns an actor-sourced activity's number again. Harmless; the line
        // above covers work-object-sourced ones, which the snapshot lacks.
        revertAutomaticNumberGenerationChange(
            context.oldNumbersWithIDs,
            this.elementRegistryService.getActivitiesFromActors(),
            this.eventBus,
        );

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

function revertAutomaticNumberGenerationChange(
    iDWithNumber: { id: string; number?: number }[],
    activities: ActivityCanvasObject[],
    eventBus: EventBus,
) {
    const activitiesById = new Map(
        activities.map((activity) => [activity.businessObject.id, activity]),
    );

    restoredNumberAssignments(
        iDWithNumber,
        activities.map((activity) => activity.businessObject.id),
    ).forEach(({ id, number }) => {
        const element = activitiesById.get(id);
        if (!element) {
            return;
        }
        element.businessObject.number = number;
        eventBus.fire("element.changed", { element });
    });
}
