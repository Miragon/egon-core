/**
 * The didi service `editorReadOnly` of every editor session: whether the
 * user may not change the domain story right now (ADR EDT-11). An extension
 * module reads it, also in its constructor. The value changes with the
 * client's lock, so a module reads `current` each time instead of keeping it.
 */
export interface EditorReadOnly {
    readonly current: boolean;
}

/** What a client without a lock tells its editor sessions. */
export const NEVER_READ_ONLY: EditorReadOnly = Object.freeze({
    current: false,
});
