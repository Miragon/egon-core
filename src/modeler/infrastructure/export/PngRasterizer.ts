import type {
    CancellationSignal,
    PngExportResult,
    SvgExportResult,
} from "../../domain/export/VisualExport";

export async function rasterizePng(
    source: SvgExportResult,
    scale = 1,
    cancellation?: CancellationSignal,
): Promise<PngExportResult> {
    if (!Number.isFinite(scale) || scale <= 0) {
        throw new RangeError("PNG scale must be a positive finite number");
    }
    throwIfCancelled(cancellation);

    const width = Math.max(1, Math.ceil(source.width * scale));
    const height = Math.max(1, Math.ceil(source.height * scale));
    const image = document.createElement("img");
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const url = URL.createObjectURL(
        new Blob([source.svg], { type: "image/svg+xml;charset=utf-8" }),
    );

    try {
        await loadImage(image, url, cancellation);
        // Decoding has already released its subscription, so a cancel that
        // lands before this continuation runs is seen only here, before the
        // costly draw.
        throwIfCancelled(cancellation);
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Could not create a 2D canvas context");
        context.drawImage(image, 0, 0, width, height);
        const blob = await encodePng(canvas, cancellation);
        const buffer = await blob.arrayBuffer();
        throwIfCancelled(cancellation);
        return {
            bytes: new Uint8Array(buffer),
            width,
            height,
        };
    } finally {
        image.onload = null;
        image.onerror = null;
        image.src = "";
        URL.revokeObjectURL(url);
        canvas.width = 0;
        canvas.height = 0;
    }
}

function loadImage(
    image: HTMLImageElement,
    url: string,
    cancellation?: CancellationSignal,
): Promise<void> {
    return cancellable<void>(cancellation, (resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () =>
            reject(new Error("Could not decode exported SVG"));
        image.src = url;
    });
}

function encodePng(
    canvas: HTMLCanvasElement,
    cancellation?: CancellationSignal,
): Promise<Blob> {
    return cancellable<Blob>(cancellation, (resolve, reject) => {
        canvas.toBlob((blob) => {
            if (blob) resolve(blob);
            else reject(new Error("Could not encode PNG"));
        }, "image/png");
    });
}

/**
 * Runs one browser step that the signal can cancel. The step settles once,
 * and the subscription ends when it does. A signal may call back while it
 * is being subscribed to, so everything that callback reaches is declared
 * before the subscription, and the step does not start once it is cancelled.
 */
function cancellable<T>(
    cancellation: CancellationSignal | undefined,
    start: (
        resolve: (value: T) => void,
        reject: (error: Error) => void,
    ) => void,
): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        let settled = false;
        let unsubscribe = (): void => undefined;
        const settle = (outcome: () => void) => {
            if (settled) return;
            settled = true;
            unsubscribe();
            outcome();
        };
        const cancel = () => settle(() => reject(abortError()));
        if (cancellation) unsubscribe = cancellation.onCancel(cancel);
        if (cancellation?.aborted) cancel();
        if (settled) {
            // A callback during the subscription ran before it was stored.
            unsubscribe();
            return;
        }
        start(
            (value) => settle(() => resolve(value)),
            (error) => settle(() => reject(error)),
        );
    });
}

export function abortError(): Error {
    const error = new Error("The operation was aborted");
    error.name = "AbortError";
    return error;
}

function throwIfCancelled(cancellation?: CancellationSignal): void {
    if (cancellation?.aborted) throw abortError();
}
