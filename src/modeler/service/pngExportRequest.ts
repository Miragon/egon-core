import type {
    CancellationSignal,
    PngExportOptions,
    PngExportRequest,
} from "../domain/export/VisualExport";

/**
 * The port's request for a host's PNG export options: the host's
 * `AbortSignal` becomes the framework-free cancellation the port takes.
 */
export function pngExportRequest(options: PngExportOptions): PngExportRequest {
    const { signal, ...request } = options;
    return {
        ...request,
        ...(signal ? { cancellation: cancellationOf(signal) } : {}),
    };
}

function cancellationOf(signal: AbortSignal): CancellationSignal {
    return {
        get aborted() {
            return signal.aborted;
        },
        onCancel(callback: () => void): () => void {
            signal.addEventListener("abort", callback, { once: true });
            return () => signal.removeEventListener("abort", callback);
        },
    };
}
