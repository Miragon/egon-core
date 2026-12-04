/** What an activity shows now, as its element record stores it. */
export interface ActivityState {
    readonly label?: string | null;
    readonly number?: number | null;
    readonly multipleNumberAllowed?: boolean | null;
}

/** What the user confirms for an activity; no number clears it. */
export interface ActivityEditInput {
    readonly label: string;
    readonly number?: number;
    readonly multipleNumberAllowed: boolean;
}

/**
 * Whether confirming `edit` changes the activity. Confirming an activity
 * unchanged adds no undo step (ADR EDT-5). A cleared number counts as a
 * change on a numbered activity, which then gets a new one.
 */
export function changesActivity(
    current: ActivityState,
    edit: ActivityEditInput,
): boolean {
    return (
        (current.label ?? "") !== edit.label ||
        (current.number ?? undefined) !== edit.number ||
        (current.multipleNumberAllowed ?? false) !== edit.multipleNumberAllowed
    );
}
