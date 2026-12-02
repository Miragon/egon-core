import type { CancellationSignal } from "../domain/export/VisualExport";

/**
 * The cancellation of one pending visual export: the host's signal, a
 * successful import or `destroy()` fires it, and `dispose()` releases the
 * host's signal once the export settled (ADR DOC-3).
 */
export class ExportCancellation implements CancellationSignal {
    private cancelled = false;
    private readonly callbacks = new Set<() => void>();
    private readonly removeExternal?: () => void;

    constructor(external?: CancellationSignal) {
        if (external) {
            this.removeExternal = external.onCancel(() => this.abort());
            if (external.aborted) this.abort();
        }
    }

    get aborted(): boolean {
        return this.cancelled;
    }

    onCancel(callback: () => void): () => void {
        if (this.cancelled) callback();
        else this.callbacks.add(callback);
        return () => this.callbacks.delete(callback);
    }

    abort(): void {
        if (this.cancelled) return;
        this.cancelled = true;
        [...this.callbacks].forEach((callback) => callback());
        this.callbacks.clear();
    }

    dispose(): void {
        this.removeExternal?.();
        this.callbacks.clear();
    }
}

export function abortError(): Error {
    const error = new Error("The operation was aborted");
    error.name = "AbortError";
    return error;
}
