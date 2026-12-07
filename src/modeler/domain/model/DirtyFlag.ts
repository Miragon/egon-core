/**
 * Whether the story changed since the editor session began (ADR ARC-4).
 * Owns the rule that a change the undo history does not hold counts until
 * the session begins anew, so an undo history that empties again does not
 * take it back: an icon-set edit, which changes the story document without a
 * command (ADR ICO-6), and the changes of a story drawn again from its
 * export, whose history the redraw emptied (ADR ARC-8).
 */
export class DirtyFlag {
    private isDirty = false;
    private changedOutsideHistory = false;

    get dirty(): boolean {
        return this.isDirty;
    }

    historyChanged(hasUndoableCommand: boolean): void {
        this.isDirty = hasUndoableCommand || this.changedOutsideHistory;
    }

    iconSetEdited(): void {
        this.changedOutsideHistory = true;
        this.isDirty = true;
    }

    markDirty(): void {
        this.isDirty = true;
    }

    /** The editor session begins anew: an earlier change no longer counts. */
    markClean(): void {
        this.changedOutsideHistory = false;
        this.isDirty = false;
    }

    /**
     * The story was drawn again from its export with an empty undo history,
     * and the flag it had before comes back.
     */
    restore(dirty: boolean): void {
        this.changedOutsideHistory = dirty;
        this.isDirty = dirty;
    }
}
