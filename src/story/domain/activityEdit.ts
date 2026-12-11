/** What an activity shows now, as its element record stores it. */
export interface ActivityState {
    readonly label?: string | null;
    readonly number?: number | null;
    readonly multipleNumberAllowed?: boolean | null;
}

/**
 * What the user confirms for an activity; a null sequence number clears it.
 * `allowsParallelActivities` lets other activities share the sequence number.
 */
export interface ActivityEditInput {
    readonly label: string;
    readonly sequenceNumber: number | null;
    readonly allowsParallelActivities: boolean;
}

/**
 * Whether confirming `edit` changes the activity. Confirming an activity
 * unchanged adds no undo step (ADR EDT-5). A cleared sequence number counts
 * as a change on a numbered activity, which then gets a new one.
 */
export function changesActivity(
    current: ActivityState,
    edit: ActivityEditInput,
): boolean {
    return (
        (current.label ?? "") !== edit.label || changesNumbering(current, edit)
    );
}

/**
 * Whether confirming `edit` changes the sequence number or the allowance for
 * parallel activities. Only such an edit may move other activities: a
 * label-only edit renumbers nothing, not even across a gap (ADR EDT-8).
 */
export function changesNumbering(
    current: ActivityState,
    edit: Pick<
        ActivityEditInput,
        "sequenceNumber" | "allowsParallelActivities"
    >,
): boolean {
    return (
        (current.number ?? null) !== edit.sequenceNumber ||
        (current.multipleNumberAllowed ?? false) !==
            edit.allowsParallelActivities
    );
}
