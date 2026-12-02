import type { DomainStoryDocument } from "../../../story/domain/DomainStoryDocument";
import type {
    CancellationSignal,
    PngExportResult,
    SvgExportOptions,
    SvgExportResult,
} from "../export/VisualExport";

/** Turns what an editor session draws into images (ADR DOC-3). */
export interface VisualRenderingPort<Session> {
    /**
     * A standalone SVG of everything the session draws, measured from the
     * drawing, not the viewport. `document` supplies the heading and the
     * embedded story.
     */
    renderSvg(
        session: Session,
        document: DomainStoryDocument,
        options: SvgExportOptions,
    ): SvgExportResult;

    /**
     * PNG bytes of an SVG at a positive, finite scale. Rejects with an
     * `AbortError` once `cancellation` fires.
     */
    rasterizePng(
        svg: SvgExportResult,
        scale: number | undefined,
        cancellation: CancellationSignal,
    ): Promise<PngExportResult>;
}
