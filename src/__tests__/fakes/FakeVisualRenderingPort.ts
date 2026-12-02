import type {
    CancellationSignal,
    PngExportResult,
    SvgExportOptions,
    SvgExportResult,
} from "../../modeler/domain/export/VisualExport";
import type { VisualRenderingPort } from "../../modeler/domain/ports/VisualRenderingPort";
import type { DomainStoryDocument } from "../../story/domain/DomainStoryDocument";
import type { FakeSession } from "./FakeEditorSessionPort";
import { InjectedFailures } from "./Subscriptions";

const DEFAULT_PADDING = 20;
const ELEMENT_SIZE = 100;
const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

/** What one SVG rendering saw. */
export interface FakeRendering {
    readonly session: FakeSession;
    readonly title: string;
    readonly options: SvgExportOptions;
}

interface PendingRaster {
    readonly svg: SvgExportResult;
    readonly scale: number;
    readonly resolve: (result: PngExportResult) => void;
    stopListening: () => void;
}

/**
 * An in-memory `VisualRenderingPort` for service specs (ADR TST-5), with the
 * rules of the diagram-js renderer (ADR DOC-3):
 * - it renders only a session that is not disposed, and measures the story
 *   that session shows: each element is 100 pixels wide, plus the padding
 *   (20 by default) on both sides;
 * - rasterizing rejects a scale that is not positive and finite, stays
 *   pending until the spec calls `finishRasters()`, and rejects with an
 *   `AbortError` as soon as its cancellation fires;
 * - rasterizing is asynchronous, so even an armed failure rejects and never
 *   throws.
 */
export class FakeVisualRenderingPort implements VisualRenderingPort<FakeSession> {
    private readonly failures = new InjectedFailures<
        "renderSvg" | "rasterizePng"
    >();
    private readonly renderings: FakeRendering[] = [];
    private readonly rasters = new Set<PendingRaster>();
    private readonly receivedCancellations: CancellationSignal[] = [];

    /** The next call of `step` throws `error`, once. */
    failNext(step: "renderSvg" | "rasterizePng", error: unknown): void {
        this.failures.failNext(step, error);
    }

    get rendered(): readonly FakeRendering[] {
        return [...this.renderings];
    }

    /** Every cancellation rasterizing was given, in order. */
    get cancellations(): readonly CancellationSignal[] {
        return [...this.receivedCancellations];
    }

    get pendingRasters(): number {
        return this.rasters.size;
    }

    /** Every pending raster completes with PNG bytes. */
    finishRasters(): void {
        [...this.rasters].forEach((raster) => {
            this.settle(raster);
            raster.resolve({
                bytes: Uint8Array.from(PNG_SIGNATURE),
                width: Math.ceil(raster.svg.width * raster.scale),
                height: Math.ceil(raster.svg.height * raster.scale),
            });
        });
    }

    renderSvg(
        session: FakeSession,
        document: DomainStoryDocument,
        options: SvgExportOptions,
    ): SvgExportResult {
        this.failures.throwIfArmed("renderSvg");
        if (session.disposed) {
            throw new Error(`${session.name} is disposed`);
        }
        const elementCount = session.story?.domainStory.businessObjects.length;
        const padding = options.padding ?? DEFAULT_PADDING;
        this.renderings.push({
            session,
            title: document.domainStory.title,
            options: { ...options },
        });
        return {
            svg: `<svg data-session="${session.name}"></svg>`,
            width: (elementCount ?? 0) * ELEMENT_SIZE + 2 * padding,
            height: ELEMENT_SIZE + 2 * padding,
        };
    }

    rasterizePng(
        svg: SvgExportResult,
        scale = 1,
        cancellation: CancellationSignal,
    ): Promise<PngExportResult> {
        this.receivedCancellations.push(cancellation);
        try {
            this.failures.throwIfArmed("rasterizePng");
        } catch (error) {
            return Promise.reject(error);
        }
        if (!Number.isFinite(scale) || scale <= 0) {
            return Promise.reject(
                new RangeError("PNG scale must be a positive finite number"),
            );
        }
        return new Promise<PngExportResult>((resolve, reject) => {
            if (cancellation.aborted) {
                reject(abortError());
                return;
            }
            const raster: PendingRaster = {
                svg,
                scale,
                resolve,
                stopListening: () => undefined,
            };
            raster.stopListening = cancellation.onCancel(() => {
                this.settle(raster);
                reject(abortError());
            });
            this.rasters.add(raster);
        });
    }

    private settle(raster: PendingRaster): void {
        this.rasters.delete(raster);
        raster.stopListening();
    }
}

function abortError(): Error {
    const error = new Error("The operation was aborted");
    error.name = "AbortError";
    return error;
}
