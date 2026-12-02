import { describe, expect, it, vi } from "vitest";

import type { CancellationSignal } from "../../domain/export/VisualExport";
import { abortError, ExportCancellation } from "../ExportCancellation";

function hostSignal() {
    const callbacks = new Set<() => void>();
    const signal: CancellationSignal & {
        aborted: boolean;
        abort(): void;
        listeners(): number;
    } = {
        aborted: false,
        onCancel(callback) {
            callbacks.add(callback);
            return () => callbacks.delete(callback);
        },
        abort() {
            signal.aborted = true;
            [...callbacks].forEach((callback) => callback());
        },
        listeners: () => callbacks.size,
    };
    return signal;
}

describe("ExportCancellation", () => {
    it("tells every waiting callback once, however often it is aborted", () => {
        const cancellation = new ExportCancellation();
        const callback = vi.fn();
        cancellation.onCancel(callback);

        cancellation.abort();
        cancellation.abort();

        expect(cancellation.aborted).toBe(true);
        expect(callback).toHaveBeenCalledOnce();
    });

    it("calls a callback added after the abort at once", () => {
        const cancellation = new ExportCancellation();
        cancellation.abort();
        const callback = vi.fn();

        cancellation.onCancel(callback);

        expect(callback).toHaveBeenCalledOnce();
    });

    it("no longer calls a callback that was removed", () => {
        const cancellation = new ExportCancellation();
        const callback = vi.fn();
        const remove = cancellation.onCancel(callback);

        remove();
        cancellation.abort();

        expect(callback).not.toHaveBeenCalled();
    });

    it("follows the host's signal, also when it was aborted before", () => {
        const running = hostSignal();
        const aborted = hostSignal();
        aborted.abort();

        const following = new ExportCancellation(running);
        running.abort();

        expect(following.aborted).toBe(true);
        expect(new ExportCancellation(aborted).aborted).toBe(true);
    });

    it("releases the host's signal and its callbacks when disposed", () => {
        const signal = hostSignal();
        const cancellation = new ExportCancellation(signal);
        const callback = vi.fn();
        cancellation.onCancel(callback);

        cancellation.dispose();
        signal.abort();
        cancellation.abort();

        expect(signal.listeners()).toBe(0);
        expect(callback).not.toHaveBeenCalled();
    });

    it("names its error the way the platform names an abort", () => {
        expect(abortError()).toMatchObject({
            name: "AbortError",
            message: "The operation was aborted",
        });
    });
});
