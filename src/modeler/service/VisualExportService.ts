import type { DomainStoryDocument } from "../../story/domain/DomainStoryDocument";
import type {
    PngExportRequest,
    PngExportResult,
    SvgExportOptions,
    SvgExportResult,
} from "../domain/export/VisualExport";
import type {
    EditorSessionPort,
    PreparedStory,
} from "../domain/ports/EditorSessionPort";
import type { VisualRenderingPort } from "../domain/ports/VisualRenderingPort";
import { abortError, ExportCancellation } from "./ExportCancellation";
import type { PendingExports } from "./ImportTransaction";

interface ExportCapture<Session> {
    readonly document: DomainStoryDocument;
    readonly session: Session;
}

/**
 * SVG and PNG exports of the live story (ADR DOC-3). Each export captures
 * the story document and draws it again in a session of its own, so later
 * edits, the viewport, replay and color previews never reach the image. A
 * pending PNG export is cancelled by the host's signal, by a successful
 * import and by `destroy()`.
 */
export class VisualExportService<
    Session,
    Prepared extends PreparedStory,
> implements PendingExports {
    private destroyed = false;
    private readonly pending = new Set<ExportCancellation>();

    constructor(
        private readonly sessions: EditorSessionPort<Session, Prepared>,
        private readonly rendering: VisualRenderingPort<Session>,
    ) {}

    async exportSVG(options: SvgExportOptions = {}): Promise<SvgExportResult> {
        const { document, session } = this.capture();
        try {
            return this.rendering.renderSvg(session, document, options);
        } finally {
            this.sessions.dispose(session);
        }
    }

    exportPNG(request: PngExportRequest = {}): Promise<PngExportResult> {
        const cancellation = new ExportCancellation(request.cancellation);
        if (cancellation.aborted) {
            cancellation.dispose();
            return Promise.reject(abortError());
        }

        // Everything through the SVG is synchronous: later edits can only
        // reach the live session, never this capture.
        let capture: ExportCapture<Session>;
        try {
            capture = this.capture();
        } catch (error) {
            cancellation.dispose();
            return Promise.reject(error);
        }
        const { document, session } = capture;
        this.pending.add(cancellation);
        const release = () => {
            this.pending.delete(cancellation);
            cancellation.dispose();
            this.sessions.dispose(session);
        };

        let rasterizing: Promise<PngExportResult>;
        try {
            const svg = this.rendering.renderSvg(session, document, {
                padding: request.padding,
                background: request.background ?? "white",
                includeTitle: request.includeTitle,
                includeDescription: request.includeDescription,
                embedDocument: false,
            });
            rasterizing = this.rendering.rasterizePng(
                svg,
                request.scale,
                cancellation,
            );
        } catch (error) {
            release();
            return Promise.reject(error);
        }
        return rasterizing.finally(release);
    }

    /** Cancels every pending PNG export; each rejects with an `AbortError`. */
    abortPending(): void {
        this.pending.forEach((cancellation) => cancellation.abort());
    }

    destroy(): void {
        this.destroyed = true;
        this.abortPending();
    }

    private capture(): ExportCapture<Session> {
        if (this.destroyed) throw new Error("EgonClient has been destroyed");
        const { sessions } = this;
        const live = sessions.active();
        const document = sessions.exporter(live).createDocument();
        const session = sessions.createCandidate();
        try {
            // The exported document carries every used icon, so the capture
            // draws what the live session shows.
            sessions
                .iconCatalog(session)
                .restoreHostRegistrations(
                    sessions.iconCatalog(live).readHostRegistrations(),
                );
            const importer = sessions.importer(session);
            importer.materialize(importer.prepare(document));
            return { document, session };
        } catch (error) {
            sessions.dispose(session);
            throw error;
        }
    }
}
