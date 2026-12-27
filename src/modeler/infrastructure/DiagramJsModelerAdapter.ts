import type Diagram from "diagram-js";
import type { ModuleDeclaration } from "didi";

import { importWarnings } from "../../story/domain/importWarnings";
import type { PreparedStoryDocument } from "../../story/domain/storyDocumentPreparation";
import { hostEventDebounceMs } from "../../shared/infrastructure/debounce";
import { EditorSession, EditorSessionOwner } from "./EditorSessionOwner";
import {
    canvasViewportOf,
    DiagramJsEditorSessions,
} from "./DiagramJsEditorSessions";
import { postCommitErrorReporter } from "./postCommitErrorReporter";
import type { FreeAreaInsets } from "../domain/model/FreeArea";
import { ImportLifecycle } from "../service/ImportLifecycle";
import {
    ImportTransaction,
    type ImportReading,
} from "../service/ImportTransaction";
import { VisualExportService } from "../service/VisualExportService";

import {
    ColorPickerBridgePort,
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
    PngExportRequest,
    PngExportResult,
    SvgExportOptions,
    SvgExportResult,
} from "../domain/export/VisualExport";
import type {
    ReplayStartOptions,
    ReplayState,
} from "../../story/domain/replay";
import { DiagramJsVisualRendering } from "./export/DiagramJsVisualRendering";
import { SessionReplay } from "./replay/SessionReplay";
import { HostEventHub } from "./events/HostEventHub";
import { modelerHostEventChannels } from "./events/hostEventChannels";

/**
 * The modeler port over diagram-js editor sessions. It wires the sessions to
 * the application services that work on them (the import transaction and the
 * visual exports) and translates the rest of the port to the live session.
 * It is also the color-picker bridge, because the picker's coordinator lives
 * in that session.
 */
export class DiagramJsModelerAdapter
    implements ModelerPort, ColorPickerBridgePort
{
    private readonly sessionOwner: EditorSessionOwner;
    private readonly sessions: DiagramJsEditorSessions;
    private destroyed = false;
    private readonly replay: SessionReplay;
    private readonly hostEvents: HostEventHub<
        ReturnType<typeof modelerHostEventChannels>
    >;
    private readonly visualExports: VisualExportService<
        EditorSession,
        PreparedStoryDocument
    >;
    private readonly importLifecycle: ImportLifecycle<EditorSession>;
    private readonly importTransaction: ImportTransaction<
        EditorSession,
        PreparedStoryDocument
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
        // Also after a redraw in place, whose bus stays: deliveries still
        // pending and the replay's steps describe the document before
        // (ADR ARC-8). The owner forgets both listeners when it is destroyed.
        this.sessionOwner.onSessionChanged(({ current }) =>
            this.hostEvents.sessionChanged(current.eventBus),
        );
        this.sessionOwner.onSessionChanged(({ current }) =>
            this.replay.sessionChanged(current),
        );
        this.visualExports = new VisualExportService(
            this.sessions,
            new DiagramJsVisualRendering(),
        );
        this.importLifecycle = new ImportLifecycle({
            sessions: this.sessions,
            errors: postCommitErrorReporter,
        });
        this.importTransaction = new ImportTransaction({
            sessions: this.sessions,
            pendingExports: this.visualExports,
            errors: postCommitErrorReporter,
        });
    }

    import(document: DomainStoryDocument): void {
        this.runImport(() => {
            const { importedVersion, removedConnectionIds } =
                this.replaceStory(document);
            return {
                warnings: importWarnings(importedVersion, removedConnectionIds),
            };
        });
    }

    /**
     * Tells the import's start before `importStory` and its end after it,
     * for a facade that does more in its import than replace the story.
     */
    runImport<Result extends { readonly warnings: readonly string[] }>(
        importStory: () => Result,
    ): Result {
        return this.importLifecycle.run(importStory);
    }

    /** Only within `runImport`. */
    replaceStory(document: DomainStoryDocument): ImportReading {
        // A listener of the import's start may have destroyed the client;
        // what an import draws then would outlive it.
        if (this.destroyed) {
            throw new Error("The client was destroyed before the import ran");
        }
        return this.importTransaction.run(document);
    }

    export(): DomainStoryDocument {
        return this.sessions.exporter(this.sessions.active()).createDocument();
    }

    exportSVG(options?: SvgExportOptions): Promise<SvgExportResult> {
        return this.visualExports.exportSVG(options);
    }

    exportPNG(options?: PngExportRequest): Promise<PngExportResult> {
        return this.visualExports.exportPNG(options);
    }

    getLabelDictionary(): LabelDictionary {
        const dictionary = this.getDiagram()
            .get<LabelDictionaryService>("domainStoryLabelDictionaryService")
            .getLabelDictionary();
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

    /** Never without an area, also while the container has no size. */
    getViewport(): ViewportData {
        return canvasViewportOf(this.sessions.active()).readForHost();
    }

    setViewport(viewport: ViewportData): void {
        this.sessions.viewport(this.sessions.active()).set(viewport);
    }

    /**
     * Fits the whole story without moving it, now or once the canvas has a
     * size: into the free rectangle of the insets `readInsets` gives when
     * the fit runs, into the whole canvas without them.
     */
    fitViewport(readInsets?: () => FreeAreaInsets | undefined): void {
        this.sessions.viewport(this.sessions.active()).fit(readInsets);
    }

    fitToScreen(): void {
        this.fitViewport();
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
     * still-live bus cannot reach a host handler. Errors of the session's
     * own cleanup go to `reportCleanupError`, by default the post-commit
     * error reporter.
     */
    destroy(reportCleanupError?: (error: unknown) => void): void {
        if (this.destroyed) return;
        this.destroyed = true;
        this.visualExports.destroy();
        this.replay.destroy();
        this.hostEvents.destroy();
        this.sessionOwner.destroy(reportCleanupError);
    }

    getDiagram(): Diagram {
        return this.sessionOwner.getActiveDiagram();
    }

    getSessionOwner(): EditorSessionOwner {
        return this.sessionOwner;
    }

    private getColorPickerCoordinator(): ColorPickerCoordinator {
        return this.getDiagram().get<ColorPickerCoordinator>(
            "domainStoryColorPickerCoordinator",
        );
    }
}

function detachLabels(labels: LabelDictionary): LabelDictionary {
    return {
        activities: labels.activities.map((entry) => ({ ...entry })),
        workObjects: labels.workObjects.map((entry) => ({ ...entry })),
    };
}
