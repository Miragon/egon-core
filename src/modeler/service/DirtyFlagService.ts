import { DirtyFlag } from "../domain/model/DirtyFlag";

/**
 * Tells listeners whether the domain story has unsaved changes; the
 * {@link DirtyFlag} decides. A plain listener API instead of an rxjs
 * BehaviorSubject avoids a runtime rxjs dependency.
 */
export class DirtyFlagService {
    static $inject: string[] = [];

    private readonly flag = new DirtyFlag();
    private readonly listeners = new Set<(dirty: boolean) => void>();

    get dirty(): boolean {
        return this.flag.dirty;
    }

    /** Fires immediately with the current value, like a BehaviorSubject. */
    onDirtyChange(listener: (dirty: boolean) => void): () => void {
        this.listeners.add(listener);
        listener(this.flag.dirty);
        return () => this.listeners.delete(listener);
    }

    historyChanged(hasUndoableCommand: boolean): void {
        this.notifyAfter(() => this.flag.historyChanged(hasUndoableCommand));
    }

    iconSetEdited(): void {
        this.notifyAfter(() => this.flag.iconSetEdited());
    }

    makeDirty(): void {
        this.notifyAfter(() => this.flag.markDirty());
    }

    /** The editor session begins anew, as after an import. */
    makeClean(): void {
        this.notifyAfter(() => this.flag.markClean());
    }

    /** The story was drawn again from its export (ADR ARC-8). */
    restore(dirty: boolean): void {
        this.notifyAfter(() => this.flag.restore(dirty));
    }

    private notifyAfter(change: () => void): void {
        const wasDirty = this.flag.dirty;
        change();
        const dirty = this.flag.dirty;
        if (dirty !== wasDirty) {
            this.listeners.forEach((listener) => listener(dirty));
        }
    }
}
