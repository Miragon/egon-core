/**
 * Whether the story changed since the editor session began (ADR ARC-4).
 * Owns the rule that an icon-set edit counts until the session ends: it
 * changes the story document without a command, so an undo history that
 * empties again does not take it back (ADR ICO-6).
 */
export class DirtyFlag {
    private isDirty = false;
    private iconSetEditedInSession = false;

    get dirty(): boolean {
        return this.isDirty;
    }

    historyChanged(hasUndoableCommand: boolean): void {
        this.isDirty = hasUndoableCommand || this.iconSetEditedInSession;
    }

    iconSetEdited(): void {
        this.iconSetEditedInSession = true;
        this.isDirty = true;
    }

    markDirty(): void {
        this.isDirty = true;
    }

    /** The editor session begins anew: an earlier icon-set edit no longer counts. */
    markClean(): void {
        this.iconSetEditedInSession = false;
        this.isDirty = false;
    }
}
