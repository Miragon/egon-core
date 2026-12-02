import type Diagram from "diagram-js";
import type { ModuleDeclaration } from "didi";
import type Canvas from "diagram-js/lib/core/Canvas";

import type { PreparedImport } from "../../story/service";
import { hostEventDebounceMs } from "../../shared/infrastructure/debounce";
import { EditorSession, EditorSessionOwner } from "./EditorSessionOwner";
import { DiagramJsEditorSessions } from "./DiagramJsEditorSessions";
import { postCommitErrorReporter } from "./postCommitErrorReporter";
import { ImportTransaction } from "../service/ImportTransaction";
import { PromoteCandidate } from "../service/PromoteCandidate";

import {
    ColorPickerClosedData,
    ColorPickerRequestData,
    ImportRepairData,
    ModelerPort,
} from "../domain/ports";
import {
    DomainStoryDocument,
    DomainStoryTextRendererConfig,
    ViewportData,
} from "../domain";
import { ColorPickerCoordinator } from "./color-picker/ColorPickerCoordinator";
import { LabelDictionaryService } from "../../labelDictionary/service";
import type {
    LabelDictionary,
    LabelRenameBatch,
} from "../../labelDictionary/domain/LabelDictionary";
import type {
    CancellationSignal,
    PngExportRequest,
    PngExportResult,
    SvgExportOptions,
    SvgExportResult,
} from "../domain/export/VisualExport";
import type {
    ReplayStartOptions,
    ReplayState,
} from "../../story/domain/replay";
import { exportStaticSvg } from "./export/StaticSvgExporter";
import { rasterizePng } from "./export/PngRasterizer";
import { SessionReplay } from "./replay/SessionReplay";
import { HostEventHub } from "./events/HostEventHub";
import { modelerHostEventChannels } from "./events/hostEventChannels";

export class DiagramJsModelerAdapter implements ModelerPort {
    private readonly sessionOwner: EditorSessionOwner;
    private readonly sessions: DiagramJsEditorSessions;
    private destroyed = false;
    private readonly replay: SessionReplay;
    private readonly pendingExports = new Set<ExportCancellation>();
    private readonly hostEvents: HostEventHub<
        ReturnType<typeof modelerHostEventChannels>
    >;
    private readonly importTransaction: ImportTransaction<
        EditorSession,
        PreparedImport
    >;

    constructor(
        container: HTMLElement,
        width: string,
        height: string,
        additionalModules: ModuleDeclaration[] = [],
        textRenderer?: DomainStoryTextRendererConfig,
        colorPickerEnabled = true,
    ) {
        this.sessionOwner = new EditorSessionOwner(
            container,
            width,
            height,
            additionalModules,
            textRenderer,
            colorPickerEnabled,
        );
        this.sessions = new DiagramJsEditorSessions(this.sessionOwner);
        const active = this.sessions.active();
        this.hostEvents = new HostEventHub(
            active.eventBus,
            modelerHostEventChannels(() => this.getLabelDictionary()),
            hostEventDebounceMs(active.diagram),
        );
        this.replay = new SessionReplay(active, (state) =>
            this.hostEvents.publish("replay.changed", state),
        );
        this.importTransaction = new ImportTransaction({
            sessions: this.sessions,
            promotion: new PromoteCandidate(this.sessions),
            pendingExports: { abortPending: () => this.abortPendingExports() },
            hostSubscriptions: {
                sessionChanged: (session) =>
                    this.hostEvents.sessionChanged(session.eventBus),
            },
            replay: this.replay,
            errors: postCommitErrorReporter,
        });
    }

    import(document: DomainStoryDocument): void {
        this.importTransaction.run(document);
    }

    export(): DomainStoryDocument {
        return this.sessions.exporter(this.sessions.active()).createDocument();
    }

    async exportSVG(options: SvgExportOptions = {}): Promise<SvgExportResult> {
        const { document, session } = this.captureExportSession();
        try {
            return exportStaticSvg(session.canvas, document, options);
        } finally {
            this.sessionOwner.dispose(session);
        }
    }

    exportPNG(options: PngExportRequest = {}): Promise<PngExportResult> {
        const cancellation = new ExportCancellation(options.cancellation);
        if (cancellation.aborted) {
            cancellation.dispose();
            const error = new Error("The operation was aborted");
            error.name = "AbortError";
            return Promise.reject(error);
        }

        // Everything through SVG preparation is synchronous: later edits can
        // only affect the live session, never this captured candidate.
        let capture: ReturnType<
            DiagramJsModelerAdapter["captureExportSession"]
        >;
        try {
            capture = this.captureExportSession();
        } catch (error) {
            cancellation.dispose();
            return Promise.reject(error);
        }
        const { document, session } = capture;
        this.pendingExports.add(cancellation);
        let svg: SvgExportResult;
        try {
            svg = exportStaticSvg(session.canvas, document, {
                padding: options.padding,
                background: options.background ?? "white",
                includeTitle: options.includeTitle,
                includeDescription: options.includeDescription,
                embedDocument: false,
            });
        } catch (error) {
            this.pendingExports.delete(cancellation);
            cancellation.dispose();
            this.sessionOwner.dispose(session);
            return Promise.reject(error);
        }

        return rasterizePng(svg, options.scale, cancellation).finally(() => {
            this.pendingExports.delete(cancellation);
            cancellation.dispose();
            this.sessionOwner.dispose(session);
        });
    }

    getLabelDictionary(): LabelDictionary {
        const dictionary = this.getDiagram()
            .get<LabelDictionaryService>("domainStoryLabelDictionaryService")
            .getDictionary();
        return detachLabels(dictionary);
    }

    renameLabels(changes: LabelRenameBatch): readonly string[] {
        return this.getDiagram()
            .get<LabelDictionaryService>("domainStoryLabelDictionaryService")
            .renameLabels(changes);
    }

    getReplayState(): ReplayState {
        return this.replay.getState();
    }

    startReplay(options?: ReplayStartOptions): ReplayState {
        return this.replay.start(options);
    }

    stopReplay(): ReplayState {
        return this.replay.stop();
    }

    nextReplayStep(): ReplayState {
        return this.replay.next();
    }

    previousReplayStep(): ReplayState {
        return this.replay.previous();
    }

    seekReplayStep(index: number): ReplayState {
        return this.replay.seek(index);
    }

    setReplayShowGroups(value: boolean): ReplayState {
        return this.replay.setShowGroups(value);
    }

    getViewport(): ViewportData {
        return this.sessions.viewport(this.sessions.active()).get();
    }

    setViewport(viewport: ViewportData): void {
        this.sessions.viewport(this.sessions.active()).set(viewport);
    }

    alignToOrigin(): void {
        this.getDiagram().get<{ align(): void }>("alignToOrigin").align();
    }

    fitToScreen(): void {
        this.alignToOrigin();
        // Any center object makes diagram-js centre the story; without one, a
        // story that already fits stays pinned to the canvas origin.
        this.getCanvas().zoom("fit-viewport", { x: 0, y: 0 });
    }

    onStoryChanged(callback: () => void): void {
        this.hostEvents.subscribe("story.changed", callback);
    }

    onViewportChanged(callback: (viewport: ViewportData) => void): void {
        this.hostEvents.subscribe("viewport.changed", callback);
    }

    onImportRepaired(callback: (repair: ImportRepairData) => void): void {
        this.hostEvents.subscribe("import.repaired", callback);
    }

    offStoryChanged(callback: () => void): void {
        this.hostEvents.unsubscribe("story.changed", callback);
    }

    offViewportChanged(callback: (viewport: ViewportData) => void): void {
        this.hostEvents.unsubscribe("viewport.changed", callback);
    }

    offImportRepaired(callback: (repair: ImportRepairData) => void): void {
        this.hostEvents.unsubscribe("import.repaired", callback);
    }

    onLabelsChanged(callback: (labels: LabelDictionary) => void): void {
        this.hostEvents.subscribe("labels.changed", callback);
    }

    offLabelsChanged(callback: (labels: LabelDictionary) => void): void {
        this.hostEvents.unsubscribe("labels.changed", callback);
    }

    onReplayChanged(callback: (state: ReplayState) => void): void {
        this.hostEvents.subscribe("replay.changed", callback);
    }

    offReplayChanged(callback: (state: ReplayState) => void): void {
        this.hostEvents.unsubscribe("replay.changed", callback);
    }

    onColorPickerRequested(
        callback: (request: ColorPickerRequestData) => void,
    ): void {
        this.hostEvents.subscribe("colorPicker.requested", callback);
    }

    onColorPickerClosed(
        callback: (closed: ColorPickerClosedData) => void,
    ): void {
        this.hostEvents.subscribe("colorPicker.closed", callback);
    }

    offColorPickerRequested(
        callback: (request: ColorPickerRequestData) => void,
    ): void {
        this.hostEvents.unsubscribe("colorPicker.requested", callback);
    }

    offColorPickerClosed(
        callback: (closed: ColorPickerClosedData) => void,
    ): void {
        this.hostEvents.unsubscribe("colorPicker.closed", callback);
    }

    confirmPickedColor(requestId: string, color: string): boolean {
        return (
            !this.destroyed &&
            this.getColorPickerCoordinator().confirm(requestId, color)
        );
    }

    cancelColorPicker(requestId: string): boolean {
        return (
            !this.destroyed &&
            this.getColorPickerCoordinator().cancel(requestId)
        );
    }

    /**
     * Unsubscribes before destroying the diagram, so `canvas.destroy` on the
     * still-live bus cannot reach a host handler.
     */
    destroy(): void {
        if (this.destroyed) return;
        this.destroyed = true;
        this.abortPendingExports();
        this.replay.destroy();
        this.hostEvents.destroy();
        this.sessionOwner.destroy();
    }

    getDiagram(): Diagram {
        return this.sessionOwner.getActiveDiagram();
    }

    getSessionOwner(): EditorSessionOwner {
        return this.sessionOwner;
    }

    private getCanvas(): Canvas {
        return this.sessionOwner.getActiveSession().canvas;
    }

    private getColorPickerCoordinator(): ColorPickerCoordinator {
        return this.sessions
            .active()
            .diagram.get<ColorPickerCoordinator>(
                "domainStoryColorPickerCoordinator",
            );
    }

    private captureExportSession(): {
        document: DomainStoryDocument;
        session: EditorSession;
    } {
        if (this.destroyed) throw new Error("EgonClient has been destroyed");
        const document = this.export();
        const active = this.sessions.active();
        const session = this.sessions.createCandidate();
        try {
            this.sessions
                .iconCatalog(session)
                .restore(this.sessions.iconCatalog(active).read());
            const importer = this.sessions.importer(session);
            importer.materialize(importer.prepare(document));
            return { document, session };
        } catch (error) {
            this.sessions.dispose(session);
            throw error;
        }
    }

    private abortPendingExports(): void {
        this.pendingExports.forEach((cancellation) => cancellation.abort());
    }
}

function detachLabels(labels: LabelDictionary): LabelDictionary {
    return {
        activities: labels.activities.map((entry) => ({ ...entry })),
        workObjects: labels.workObjects.map((entry) => ({ ...entry })),
    };
}

class ExportCancellation implements CancellationSignal {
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
