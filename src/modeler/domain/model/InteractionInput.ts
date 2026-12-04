export interface LabelEditorInput {
    readonly text: string;
}

export interface ActivityPopupInput {
    readonly label: string;
    /** `undefined` for an unnumbered activity, whose popup has no sequence number field. */
    readonly sequenceNumber: number | undefined;
    readonly allowsParallelActivities: boolean;
}

export type InteractionInput = LabelEditorInput | ActivityPopupInput;

export interface ReopenedInput<Input extends InteractionInput> {
    readonly input: Input;
    readonly openedWith: Input;
}

/**
 * Carries only what the user changed, field by field, over the element's
 * current values. A value the user left as it opened was never typed, so
 * carrying it would silently undo a peer's change once the user commits
 * (ADR EDT-7). A field the element no longer has stays empty.
 */
export function reopenInput<Input extends InteractionInput>(
    entered: Input,
    openedWith: Input,
    current: Input,
): ReopenedInput<Input> {
    const input: Record<string, unknown> = {};
    const reopenedWith: Record<string, unknown> = {};
    for (const field of Object.keys(current) as (keyof Input & string)[]) {
        const carried =
            current[field] !== undefined &&
            entered[field] !== openedWith[field];
        input[field] = carried ? entered[field] : current[field];
        reopenedWith[field] = carried ? openedWith[field] : current[field];
    }
    return {
        input: input as unknown as Input,
        openedWith: reopenedWith as unknown as Input,
    };
}
