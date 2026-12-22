import { changesNumbering } from "./activityEdit";
import { isActivity, isActor } from "./elementPredicates";
import type { StoryGraph } from "./storyGraph";

/**
 * One activity as the sequence sees it. The caller builds the snapshot per
 * command, never per render (ADR ARC-7).
 */
export interface SequencedActivity {
    readonly id: string;
    /**
     * Type of the element the activity starts at, such as
     * `domainStory:actorPerson`; undefined when that element is not in the
     * domain story.
     */
    readonly sourceType: string | undefined;
    /**
     * Copied verbatim from the element record: undefined when the field is
     * missing, null for no sequence number, or any number, valid or not.
     */
    readonly sequenceNumber?: number | null;
    /** The element record's `multipleNumberAllowed`, copied verbatim. */
    readonly allowsParallelActivities?: boolean | null;
}

/**
 * The snapshot `ActivitySequence` decides on: every activity of the graph, in
 * its order, with the sequence fields as the graph holds them, because only
 * the sequence judges them.
 */
export function sequencedActivitiesOf(graph: StoryGraph): SequencedActivity[] {
    const typeById = new Map<string | undefined, string>(
        graph.elements.map((element) => [element.id, element.type]),
    );
    return graph.elements.filter(isActivity).map((activity) => ({
        id: activity.id,
        sourceType: typeById.get(activity.sourceId),
        sequenceNumber: activity.sequenceNumber,
        allowsParallelActivities: activity.allowsParallelActivities,
    }));
}

export type SequenceEvent =
    /**
     * A create (paste included), a reconnect, or a reversed direction. The
     * snapshot shows the activity after its source changed.
     */
    | { readonly type: "sourceChanged"; readonly activityId: string }
    /**
     * The activity popup was confirmed. The snapshot shows the activity before
     * the edit; a null sequence number means the field was cleared.
     */
    | {
          readonly type: "edited";
          readonly activityId: string;
          readonly sequenceNumber: number | null;
          readonly allowsParallelActivities: boolean;
      }
    /** Import repair, on the element records before diagram-js sees them. */
    | { readonly type: "imported" };

export interface SequenceNumberChange {
    readonly activityId: string;
    /**
     * Copied verbatim from the snapshot, undefined when the field was missing,
     * so that reverting the change can restore a missing field.
     */
    readonly before: number | null | undefined;
    /** Never undefined and never 0: null is the only "no sequence number". */
    readonly after: number | null;
}

/**
 * The one owner of the rule that an activity is numbered when it starts at an
 * actor, and of how sequence numbers are assigned. It returns the changes a
 * command applies and reverts; it never touches an element (ADR ARC-7).
 */
export class ActivitySequence {
    private readonly activities: readonly SequencedActivity[];

    constructor(activities: readonly SequencedActivity[]) {
        this.activities = activities.map((activity) => ({ ...activity }));
    }

    /**
     * Only real changes: the subject first, then the activities the cascade
     * moves; for an import, in snapshot order.
     */
    changesFor(event: SequenceEvent): readonly SequenceNumberChange[] {
        if (event.type === "imported") {
            return this.repairImport();
        }
        const subject = this.activities.find(
            (activity) => activity.id === event.activityId,
        );
        if (subject === undefined) {
            return [];
        }
        if (!isNumberedActivity(subject.sourceType)) {
            return clearIfHeld(subject);
        }
        return event.type === "edited"
            ? this.edit(subject, event)
            : this.keepOrMint(subject);
    }

    /**
     * The valid sequence numbers in the file are reserved first, duplicates
     * included, so only the gaps are filled and the sequence the file tells
     * stays as it is. An unnumbered activity loses its sequence number, valid
     * or not: it is never drawn or replayed, but a reconnect onto an actor
     * would keep it as a duplicate. A missing field stays missing (ADR DOC-1,
     * DOC-2).
     */
    private repairImport(): SequenceNumberChange[] {
        const reserved = new Set<number>();
        for (const activity of this.activities) {
            if (
                isNumberedActivity(activity.sourceType) &&
                isSequenceNumber(activity.sequenceNumber)
            ) {
                reserved.add(activity.sequenceNumber);
            }
        }

        const changes: SequenceNumberChange[] = [];
        // From here on only this loop adds to `reserved`, and only the
        // candidate itself, so no free sequence number ever lies below the
        // candidate: it never moves back, and the repair stays linear
        // (ADR ARC-11).
        let candidate = 1;
        for (const activity of this.activities) {
            if (!isNumberedActivity(activity.sourceType)) {
                if (activity.sequenceNumber != null) {
                    changes.push(...clearIfHeld(activity));
                }
            } else if (!isSequenceNumber(activity.sequenceNumber)) {
                while (reserved.has(candidate)) {
                    candidate++;
                }
                reserved.add(candidate);
                changeTo(changes, activity, candidate);
            }
        }
        return changes;
    }

    /**
     * Keeps any recorded value, valid or not, so a pasted or a cascaded
     * sequence number survives a reconnect.
     */
    private keepOrMint(subject: SequencedActivity): SequenceNumberChange[] {
        const changes: SequenceNumberChange[] = [];
        if (subject.sequenceNumber == null) {
            changeTo(changes, subject, this.lowestFree(subject.id));
        }
        return changes;
    }

    private edit(
        subject: SequencedActivity,
        event: Extract<SequenceEvent, { type: "edited" }>,
    ): SequenceNumberChange[] {
        if (event.sequenceNumber === null) {
            const changes: SequenceNumberChange[] = [];
            changeTo(changes, subject, this.lowestFree(subject.id));
            return changes;
        }
        // A label-only edit renumbers nothing, not even across a gap
        // (ADR EDT-8).
        const changesTheNumbering = changesNumbering(
            {
                number: subject.sequenceNumber,
                multipleNumberAllowed: subject.allowsParallelActivities,
            },
            {
                sequenceNumber: event.sequenceNumber,
                allowsParallelActivities: event.allowsParallelActivities,
            },
        );
        return changesTheNumbering
            ? this.renumber(
                  subject,
                  event.sequenceNumber,
                  event.allowsParallelActivities,
              )
            : [];
    }

    /**
     * The subject claims `sequenceNumber`, and every other shown sequence
     * number at or above it moves up to the next consecutive one, which
     * compacts the gaps above it.
     */
    private renumber(
        subject: SequencedActivity,
        sequenceNumber: number,
        allowsParallelActivities: boolean,
    ): SequenceNumberChange[] {
        const changes: SequenceNumberChange[] = [];
        changeTo(changes, subject, sequenceNumber);
        if (allowsParallelActivities) {
            return changes;
        }

        // Keyed by the occupied sequence numbers alone, so the cost follows
        // the count of activities, never the size of the largest sequence
        // number.
        const activitiesBySequenceNumber = new Map<
            number,
            SequencedActivity[]
        >();
        for (const activity of this.activities) {
            const occupiedSequenceNumber = shown(activity);
            if (
                occupiedSequenceNumber !== null &&
                occupiedSequenceNumber >= sequenceNumber &&
                activity.id !== subject.id
            ) {
                const group =
                    activitiesBySequenceNumber.get(occupiedSequenceNumber) ??
                    [];
                group.push(activity);
                activitiesBySequenceNumber.set(occupiedSequenceNumber, group);
            }
        }
        const occupied = [...activitiesBySequenceNumber].sort(
            ([left], [right]) => left - right,
        );
        occupied.forEach(([, group], index) => {
            for (const activity of group) {
                changeTo(changes, activity, sequenceNumber + index + 1);
            }
        });
        return changes;
    }

    /** The smallest sequence number no other numbered activity shows. */
    private lowestFree(excludingId: string): number {
        const taken = new Set<number | null>();
        for (const activity of this.activities) {
            if (activity.id !== excludingId) {
                taken.add(shown(activity));
            }
        }
        return lowestNotIn(taken);
    }
}

/**
 * Writes null over a missing field too, as every command does; only import
 * keeps a missing field missing (ADR DOC-1, DOC-2).
 */
function clearIfHeld(activity: SequencedActivity): SequenceNumberChange[] {
    return activity.sequenceNumber === null
        ? []
        : [
              {
                  activityId: activity.id,
                  before: activity.sequenceNumber,
                  after: null,
              },
          ];
}

function changeTo(
    changes: SequenceNumberChange[],
    activity: SequencedActivity,
    after: number | null,
): void {
    if (activity.sequenceNumber !== after) {
        changes.push({
            activityId: activity.id,
            before: activity.sequenceNumber,
            after,
        });
    }
}

function shown(activity: SequencedActivity): number | null {
    return shownSequenceNumber(activity.sourceType, activity.sequenceNumber);
}

function lowestNotIn(taken: ReadonlySet<number | null>): number {
    let candidate = 1;
    while (taken.has(candidate)) {
        candidate++;
    }
    return candidate;
}

/** Only an activity that starts at an actor carries a sequence number. */
export function isNumberedActivity(sourceType: string | undefined): boolean {
    return isActor({ type: sourceType });
}

/**
 * The sequence number a reader shows for an activity. It has no upper bound,
 * unlike what import accepts, because the cascade may legitimately move a
 * sequence number past it (ADR DOC-2).
 */
export function shownSequenceNumber(
    sourceType: string | undefined,
    recorded: number | null | undefined,
): number | null {
    return isNumberedActivity(sourceType) &&
        Number.isInteger(recorded) &&
        (recorded as number) >= 1
        ? (recorded as number)
        : null;
}

/**
 * The sequence numbers import and the activity popup accept: whole numbers
 * from 1 up to a bound (ADR DOC-2). The bound lies far above the number of
 * sentences a domain story is told in, and keeps small what egon.io, which
 * must open every file the core writes, keeps per sequence number.
 */
export const MAX_SEQUENCE_NUMBER = 9999;

export function isSequenceNumber(value: unknown): value is number {
    return (
        Number.isInteger(value) &&
        (value as number) >= 1 &&
        (value as number) <= MAX_SEQUENCE_NUMBER
    );
}

/**
 * What a typed number means in the activity popup. The popup reads an empty
 * field as 0, which asks for no sequence number, so the activity gets the
 * next free one. Any other number is rounded and clamped into the range,
 * because the field's `min` does not stop a typed value.
 */
export function sequenceNumberFromInput(
    value: number | undefined,
): number | null {
    if (value === undefined || value === 0 || Number.isNaN(value)) {
        return null;
    }
    return Math.min(Math.max(Math.round(value), 1), MAX_SEQUENCE_NUMBER);
}
