import { describe, expect, it, vi } from "vitest";

import type {
    CancellationSignal,
    SvgExportResult,
} from "../../../domain/export/VisualExport";
import { rasterizePng } from "../PngRasterizer";

/**
 * How the PNG export fails and cancels: invalid scales, a signal that is
 * cancelled before, during or between decoding and encoding, and a browser
 * that cannot decode, draw or encode.
 *
 * Browser tier (ADR TST-2, ADR TST-5): jsdom neither decodes an SVG image nor
 * implements a 2D canvas context or `toBlob`, so a unit spec could only
 * replace the very steps whose failures it pins.
 */

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function anSvg(width: number, height: number): SvgExportResult {
    return {
        svg:
            `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">` +
            `<rect width="${width}" height="${height}" fill="#ff0000"/></svg>`,
        width,
        height,
    };
}

/** Width and height from the PNG's IHDR chunk, which follows the signature. */
function pngSize(bytes: Uint8Array): { width: number; height: number } {
    const view = new DataView(bytes.buffer, bytes.byteOffset);
    return { width: view.getUint32(16), height: view.getUint32(20) };
}

/**
 * A cancellation the spec fires by hand. `cancelOnSubscription: n` fires it
 * while the n-th subscriber registers, the way an `ExportCancellation` that is
 * already cancelled calls a new subscriber back at once.
 */
class SpecCancellation implements CancellationSignal {
    aborted = false;
    private readonly subscribers = new Set<() => void>();
    private subscriptions = 0;

    constructor(private readonly cancelOnSubscription?: number) {}

    get liveSubscriptions(): number {
        return this.subscribers.size;
    }

    onCancel(callback: () => void): () => void {
        this.subscribers.add(callback);
        this.subscriptions += 1;
        if (this.subscriptions === this.cancelOnSubscription) this.cancel();
        return () => this.subscribers.delete(callback);
    }

    cancel(): void {
        this.aborted = true;
        [...this.subscribers].forEach((callback) => callback());
    }
}

const DECODING = 1;
const ENCODING = 2;

/** Records the object URL each rasterization creates for its SVG. */
function objectUrls(): string[] {
    const urls: string[] = [];
    const create = URL.createObjectURL.bind(URL);
    vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
        const url = create(blob);
        urls.push(url);
        return url;
    });
    return urls;
}

async function isRevoked(url: string): Promise<boolean> {
    try {
        await fetch(url);
        return false;
    } catch {
        return true;
    }
}

/** Runs `whileEncoding` right after the canvas starts encoding the PNG. */
function duringEncoding(whileEncoding: () => void): void {
    const toBlob = HTMLCanvasElement.prototype.toBlob;
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(
        function (this: HTMLCanvasElement, callback, type, quality) {
            toBlob.call(this, callback, type, quality);
            whileEncoding();
        },
    );
}

/** Runs `withBlob` right after the encoded PNG reaches the rasterizer. */
function onceEncoded(withBlob: () => void): void {
    const toBlob = HTMLCanvasElement.prototype.toBlob;
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(
        function (this: HTMLCanvasElement, callback, type, quality) {
            toBlob.call(
                this,
                (blob) => {
                    callback(blob);
                    withBlob();
                },
                type,
                quality,
            );
        },
    );
}

/** Runs `onceDecoded` right after the SVG image's own load handler. */
function afterDecoding(onceDecoded: () => void): void {
    const onload = Object.getOwnPropertyDescriptor(
        HTMLElement.prototype,
        "onload",
    )!;
    vi.spyOn(HTMLElement.prototype, "onload", "set").mockImplementation(
        function (this: HTMLElement, handler) {
            const decoded =
                handler && this instanceof HTMLImageElement
                    ? function (this: HTMLElement, event: Event) {
                          handler.call(this, event);
                          onceDecoded();
                      }
                    : handler;
            onload.set!.call(this, decoded);
        },
    );
}

const ABORT_ERROR = { name: "AbortError" };

describe("rasterizePng", () => {
    it("encodes the SVG as a PNG of the scaled size", async () => {
        const png = await rasterizePng(anSvg(4, 2), 2);

        expect([...png.bytes.slice(0, 8)]).toEqual(PNG_SIGNATURE);
        expect(pngSize(png.bytes)).toEqual({ width: 8, height: 4 });
        expect({ width: png.width, height: png.height }).toEqual({
            width: 8,
            height: 4,
        });
    });

    it("draws at the SVG's own size without a scale", async () => {
        const png = await rasterizePng(anSvg(3, 5));

        expect(pngSize(png.bytes)).toEqual({ width: 3, height: 5 });
    });

    it("rounds a fractional size up", async () => {
        const png = await rasterizePng(anSvg(7, 12), 0.3);

        expect(pngSize(png.bytes)).toEqual({ width: 3, height: 4 });
        expect({ width: png.width, height: png.height }).toEqual({
            width: 3,
            height: 4,
        });
    });

    it("draws an empty story as a single pixel", async () => {
        const empty = { ...anSvg(4, 2), width: 0, height: 0 };

        const png = await rasterizePng(empty);

        expect(pngSize(png.bytes)).toEqual({ width: 1, height: 1 });
    });

    it.each([0, -1, Number.NaN, Infinity, -Infinity])(
        "rejects the scale %s before it decodes anything",
        async (scale) => {
            const urls = objectUrls();

            await expect(rasterizePng(anSvg(4, 2), scale)).rejects.toThrow(
                new RangeError("PNG scale must be a positive finite number"),
            );
            expect(urls).toEqual([]);
        },
    );

    it("rejects a signal that is already cancelled before it decodes anything", async () => {
        const urls = objectUrls();
        const cancellation = new SpecCancellation();
        cancellation.cancel();

        await expect(
            rasterizePng(anSvg(4, 2), 1, cancellation),
        ).rejects.toMatchObject(ABORT_ERROR);
        expect(urls).toEqual([]);
        expect(cancellation.liveSubscriptions).toBe(0);
    });

    it("rejects a cancellation while the SVG decodes and releases the object URL", async () => {
        const urls = objectUrls();
        const cancellation = new SpecCancellation();

        const png = rasterizePng(anSvg(4, 2), 1, cancellation);
        cancellation.cancel();

        await expect(png).rejects.toMatchObject(ABORT_ERROR);
        expect(cancellation.liveSubscriptions).toBe(0);
        expect(urls).toHaveLength(1);
        expect(await isRevoked(urls[0]!)).toBe(true);
    });

    it("rejects a cancellation while the PNG encodes and releases the object URL", async () => {
        const urls = objectUrls();
        const cancellation = new SpecCancellation();
        duringEncoding(() => cancellation.cancel());

        await expect(
            rasterizePng(anSvg(4, 2), 1, cancellation),
        ).rejects.toMatchObject(ABORT_ERROR);
        expect(cancellation.liveSubscriptions).toBe(0);
        expect(await isRevoked(urls[0]!)).toBe(true);
    });

    it("rejects a cancellation that arrives between decoding and encoding, without encoding", async () => {
        const cancellation = new SpecCancellation();
        const getContext = HTMLCanvasElement.prototype.getContext;
        vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
            function (this: HTMLCanvasElement, ...args: [string]) {
                cancellation.cancel();
                return getContext.apply(this, args) as RenderingContext;
            } as typeof getContext,
        );
        const toBlob = vi.spyOn(HTMLCanvasElement.prototype, "toBlob");

        await expect(
            rasterizePng(anSvg(4, 2), 1, cancellation),
        ).rejects.toMatchObject(ABORT_ERROR);
        expect(toBlob).not.toHaveBeenCalled();
        expect(cancellation.liveSubscriptions).toBe(0);
    });

    it("rejects a cancellation that arrives as the SVG finishes decoding, without drawing", async () => {
        const cancellation = new SpecCancellation();
        afterDecoding(() => cancellation.cancel());
        const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext");

        await expect(
            rasterizePng(anSvg(4, 2), 1, cancellation),
        ).rejects.toMatchObject(ABORT_ERROR);
        expect(getContext).not.toHaveBeenCalled();
        expect(cancellation.liveSubscriptions).toBe(0);
    });

    it("rejects a cancellation that arrives with the encoded PNG", async () => {
        const cancellation = new SpecCancellation();
        onceEncoded(() => cancellation.cancel());

        await expect(
            rasterizePng(anSvg(4, 2), 1, cancellation),
        ).rejects.toMatchObject(ABORT_ERROR);
        expect(cancellation.liveSubscriptions).toBe(0);
    });

    it.each([
        ["decoding", DECODING],
        ["encoding", ENCODING],
    ])(
        "rejects a signal that cancels as %s subscribes to it, and keeps no subscription",
        async (_step, subscription) => {
            const urls = objectUrls();
            const cancellation = new SpecCancellation(subscription);

            await expect(
                rasterizePng(anSvg(4, 2), 1, cancellation),
            ).rejects.toMatchObject(ABORT_ERROR);
            expect(cancellation.liveSubscriptions).toBe(0);
            expect(await isRevoked(urls[0]!)).toBe(true);
        },
    );

    it("keeps no subscription once it resolves", async () => {
        const cancellation = new SpecCancellation();

        await rasterizePng(anSvg(4, 2), 1, cancellation);

        expect(cancellation.liveSubscriptions).toBe(0);
    });

    it("rejects an SVG the browser cannot decode and releases the object URL", async () => {
        const urls = objectUrls();
        const broken = { svg: "<svg", width: 4, height: 2 };

        await expect(rasterizePng(broken)).rejects.toThrow(
            "Could not decode exported SVG",
        );
        expect(await isRevoked(urls[0]!)).toBe(true);
    });

    it("rejects a canvas without a 2D context and releases the object URL", async () => {
        const urls = objectUrls();
        vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
            null,
        );

        await expect(rasterizePng(anSvg(4, 2))).rejects.toThrow(
            "Could not create a 2D canvas context",
        );
        expect(await isRevoked(urls[0]!)).toBe(true);
    });

    it("rejects an encoder that yields no PNG", async () => {
        vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(
            (callback) => callback(null),
        );

        await expect(rasterizePng(anSvg(4, 2))).rejects.toThrow(
            "Could not encode PNG",
        );
    });
});
