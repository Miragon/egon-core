import type { DomainStoryDocument } from "../../../story/domain/DomainStoryDocument";
import type {
    CancellationSignal,
    PngExportResult,
    SvgExportOptions,
    SvgExportResult,
} from "../../domain/export/VisualExport";
import type { VisualRenderingPort } from "../../domain/ports/VisualRenderingPort";
import type { EditorSession } from "../EditorSessionOwner";
import { rasterizePng } from "./PngRasterizer";
import { exportStaticSvg } from "./StaticSvgExporter";

/** Renders an editor session's canvas as SVG and rasterizes it in the browser. */
export class DiagramJsVisualRendering implements VisualRenderingPort<EditorSession> {
    renderSvg(
        session: EditorSession,
        document: DomainStoryDocument,
        options: SvgExportOptions,
    ): SvgExportResult {
        return exportStaticSvg(session.canvas, document, options);
    }

    rasterizePng(
        svg: SvgExportResult,
        scale: number | undefined,
        cancellation: CancellationSignal,
    ): Promise<PngExportResult> {
        return rasterizePng(svg, scale, cancellation);
    }
}
