import type Diagram from "diagram-js";
import type { ModuleDeclaration } from "didi";
import type Canvas from "diagram-js/lib/core/Canvas";

import {
    DomainStoryImportService,
    DomainStoryExportService,
} from "../../story/service";
import { hostEventDebounceMs } from "../../shared/infrastructure/debounce";
import { reportPostCommitError } from "../../shared/infrastructure/reportError";
import { EditorSession, EditorSessionOwner } from "./EditorSessionOwner";
import { IconDictionaryService } from "../../iconSet/service";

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
import { ReplayController } from "./replay/ReplayController";
import { fireEditorEvent } from "./events/editorEvents";
import { HostEventHub } from "./events/HostEventHub";
import { modelerHostEventChannels } from "./events/hostEventChannels";

/** Project diagram-js' richer viewbox onto the stable public port shape. */
function projectViewport(viewbox: ViewportData): ViewportData {
    return {
        x: viewbox.x,
        y: viewbox.y,
        width: viewbox.width,
        height: viewbox.height,
    };
}

export class DiagramJsModelerAdapter implements ModelerPort {
    private readonly sessionOwner: EditorSessionOwner;
    private importInProgress = false;
    private destroyed = false;
    private replayController: ReplayController;
    private readonly pendingExports = new Set<ExportCancellation>();
    private readonly hostEvents: HostEventHub<
        ReturnType<typeof modelerHostEventChannels>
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
        const active = this.sessionOwner.getActiveSession();
        this.hostEvents = new HostEventHub(
            active.eventBus,
            modelerHostEventChannels(() => this.getLabelDictionary()),
            hostEventDebounceMs(active.diagram),
        );
        this.replayController = this.createReplayController(
            this.sessionOwner.getActiveDiagram(),
        );
    }

    import(document: DomainStoryDocument): void {
        if (this.importInProgress) {
            throw new Error("Cannot start a reentrant import");
        }

        this.importInProgress = true;
        let candidate: EditorSession | undefined;
        let committed = false;

        try {
            const active = this.sessionOwner.getActiveSession();
            const importService = active.diagram.get<DomainStoryImportService>(
                "domainStoryImportService",
            );
            const prepared = importService.prepare(document);
            const viewport = projectViewport(active.canvas.viewbox());

            candidate = this.sessionOwner.createCandidate();
            this.copyCustomIconPool(active, candidate);
            candidate.diagram
                .get<DomainStoryImportService>("domainStoryImportService")
                .materialize(prepared);
            candidate.canvas.viewbox(viewport);

            const previous = this.sessionOwner.promote(candidate);
            committed = true;
            this.abortPendingExports();
            // Only a successful promotion expires the open request, while its
            // old-bus callbacks can still dismiss the host UI.
            try {
                this.getColorPickerCoordinator(previous).cancelActive();
            } catch (error) {
                reportPostCommitError(error);
            }
            try {
                this.hostEvents.sessionChanged(candidate.eventBus);
            } catch (error) {
                reportPostCommitError(error);
            }
            this.replaceReplayController(candidate.diagram);

            // Re-fire the public notifications now that listeners have moved.
            this.publishCommittedImport(candidate, prepared.removedConnections);

            try {
                this.sessionOwner.dispose(previous);
            } catch (error) {
                reportPostCommitError(error);
            }
        } catch (error) {
            if (committed) {
                reportPostCommitError(error);
                return;
            }
            if (candidate && !committed) {
                try {
                    this.sessionOwner.dispose(candidate);
                } catch (cleanupError) {
                    reportPostCommitError(cleanupError);
                }
            }
            throw error;
        } finally {
            this.importInProgress = false;
        }
    }

    export(): DomainStoryDocument {
        const exportService = this.getDiagram().get<DomainStoryExportService>(
            "domainStoryExportService",
        );
        return JSON.parse(exportService.export());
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
        return this.replayController.getState();
    }

    startReplay(options?: ReplayStartOptions): ReplayState {
        return this.replayController.start(options);
    }

    stopReplay(): ReplayState {
        return this.replayController.stop();
    }

    nextReplayStep(): ReplayState {
        return this.replayController.next();
    }

    previousReplayStep(): ReplayState {
        return this.replayController.previous();
    }

    seekReplayStep(index: number): ReplayState {
        return this.replayController.seek(index);
    }

    setReplayShowGroups(value: boolean): ReplayState {
        return this.replayController.setShowGroups(value);
    }

    getViewport(): ViewportData {
        return projectViewport(this.getCanvas().viewbox());
    }

    setViewport(viewport: ViewportData): void {
        this.getCanvas().viewbox(viewport);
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
        this.replayController.destroy();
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

    private getColorPickerCoordinator(
        session: EditorSession = this.sessionOwner.getActiveSession(),
    ): ColorPickerCoordinator {
        return session.diagram.get<ColorPickerCoordinator>(
            "domainStoryColorPickerCoordinator",
        );
    }

    private copyCustomIconPool(
        previous: EditorSession,
        candidate: EditorSession,
    ): void {
        const source = previous.diagram.get<IconDictionaryService>(
            "domainStoryIconDictionaryService",
        );
        candidate.diagram
            .get<IconDictionaryService>("domainStoryIconDictionaryService")
            .restoreCustomIcons(source.getFullDictionary());
    }

    private publishCommittedImport(
        session: EditorSession,
        removedConnections: readonly { id: string }[],
    ): void {
        try {
            fireEditorEvent(session.eventBus, "dst.config.changed", {});
        } catch (error) {
            reportPostCommitError(error);
        }
        try {
            fireEditorEvent(session.eventBus, "dst.import.committed", {});
        } catch (error) {
            reportPostCommitError(error);
        }
        // The only place `dst.import.repaired` is fired: after the swap, so the
        // host hears it on the session it now subscribes to, before `import()`
        // returns (ADR API-2, ADR DOC-2).
        if (removedConnections.length > 0) {
            try {
                fireEditorEvent(session.eventBus, "dst.import.repaired", {
                    removedConnections,
                });
            } catch (error) {
                reportPostCommitError(error);
            }
        }
    }

    private captureExportSession(): {
        document: DomainStoryDocument;
        session: EditorSession;
    } {
        if (this.destroyed) throw new Error("EgonClient has been destroyed");
        const document = this.export();
        const active = this.sessionOwner.getActiveSession();
        const session = this.sessionOwner.createCandidate();
        try {
            this.copyCustomIconPool(active, session);
            const importService = session.diagram.get<DomainStoryImportService>(
                "domainStoryImportService",
            );
            importService.materialize(importService.prepare(document));
            return { document, session };
        } catch (error) {
            this.sessionOwner.dispose(session);
            throw error;
        }
    }

    private abortPendingExports(): void {
        this.pendingExports.forEach((cancellation) => cancellation.abort());
    }

    private createReplayController(
        diagram: Diagram,
        showGroups = false,
    ): ReplayController {
        return new ReplayController(
            diagram,
            (state) => this.publishReplayChanged(state),
            showGroups,
        );
    }

    private replaceReplayController(diagram: Diagram): void {
        const previousState = this.replayController.getState();
        this.replayController.destroy();
        this.replayController = this.createReplayController(
            diagram,
            previousState.showGroups,
        );
        if (previousState.active) {
            this.publishReplayChanged(this.replayController.getState());
        }
    }

    private publishReplayChanged(state: ReplayState): void {
        this.hostEvents.publish("replay.changed", state);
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
