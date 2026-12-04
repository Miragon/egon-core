/**
 * Tracks whether the domain story has unsaved changes. A plain listener API
 * instead of an rxjs BehaviorSubject avoids a runtime rxjs dependency.
 */
export class DirtyFlagService {
    static $inject: string[] = [];

    private isDirty = false;
    // An icon-set edit changes the story document without a command
    // (ADR ICO-6), so emptying the undo history does not undo it.
    private iconSetEditedSinceClean = false;
    private readonly listeners = new Set<(dirty: boolean) => void>();

    get dirty(): boolean {
        return this.isDirty;
    }

    /** Fires immediately with the current value, like a BehaviorSubject. */
    onDirtyChange(listener: (dirty: boolean) => void): () => void {
        this.listeners.add(listener);
        listener(this.isDirty);
        return () => this.listeners.delete(listener);
    }

    /** Undoing back to the start of history is a return to clean, unless the icon set was edited. */
    historyChanged(hasUndoableCommand: boolean): void {
        this.setDirty(hasUndoableCommand || this.iconSetEditedSinceClean);
    }

    iconSetEdited(): void {
        this.iconSetEditedSinceClean = true;
        this.setDirty(true);
    }

    makeDirty(): void {
        this.setDirty(true);
    }

    /** The story is as it was opened: an earlier icon-set edit no longer counts. */
    makeClean(): void {
        this.iconSetEditedSinceClean = false;
        this.setDirty(false);
    }

    private setDirty(dirty: boolean): void {
        if (this.isDirty === dirty) return;
        this.isDirty = dirty;
        this.listeners.forEach((listener) => listener(dirty));
    }
}
