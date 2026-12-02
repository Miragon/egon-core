import { DomainStoryDocument } from "../../../story/domain/DomainStoryDocument";
import { ViewportData } from "../model/Viewport";
import type {
    PngExportRequest,
    PngExportResult,
    SvgExportOptions,
    SvgExportResult,
} from "../export/VisualExport";
import type {
    LabelDictionary,
    LabelRenameBatch,
} from "../../../labelDictionary/domain/LabelDictionary";
import type {
    ReplayStartOptions,
    ReplayState,
} from "../../../story/domain/replay";

/**
 * What an import had to drop to produce a loadable story. Ids only, so the
 * internal business objects do not leak across the public API.
 */
export interface ImportRepairData {
    removedConnectionIds: string[];
}

/**
 * Importing and exporting the story document. `story.changed` and
 * `import.repaired` belong here: a host saves on the first and warns before a
 * save on the second.
 */
export interface StoryDocumentPort {
    /** Import an untrusted domain story document atomically. */
    import(document: DomainStoryDocument): void;

    export(): DomainStoryDocument;

    /**
     * Every `on*` of a port is idempotent per callback; one matching `off*`
     * removes it, including a pending debounced delivery (ADR API-2).
     */
    onStoryChanged(callback: () => void): void;
    offStoryChanged(callback: () => void): void;

    /** Fires at most once per `import()`, and only when damage was repaired. */
    onImportRepaired(callback: (repair: ImportRepairData) => void): void;
    offImportRepaired(callback: (repair: ImportRepairData) => void): void;
}

/** Images of the domain story; reading them never changes it (ADR API-3). */
export interface VisualExportPort {
    exportSVG(options?: SvgExportOptions): Promise<SvgExportResult>;
    exportPNG(options?: PngExportRequest): Promise<PngExportResult>;
}

/** What part of the canvas is shown, and where the story sits on it. */
export interface ViewportPort {
    /** Returns a fresh object containing exactly `{ x, y, width, height }`. */
    getViewport(): ViewportData;

    setViewport(viewport: ViewportData): void;

    /**
     * Shift all contents to positive coordinates, which external tools need.
     * Undoable and fires story-changed, so call it before an export, not per edit.
     */
    alignToOrigin(): void;

    /**
     * Align to origin, then fit the story into the canvas. May fire
     * story-changed because it aligns first.
     */
    fitToScreen(): void;

    /** Receives a fresh object containing exactly `{ x, y, width, height }`. */
    onViewportChanged(callback: (viewport: ViewportData) => void): void;
    offViewportChanged(callback: (viewport: ViewportData) => void): void;
}

/** The label dictionary and renames through it (ADR EDT-3). */
export interface LabelDictionaryPort {
    getLabelDictionary(): LabelDictionary;
    renameLabels(changes: LabelRenameBatch): readonly string[];

    onLabelsChanged(callback: (labels: LabelDictionary) => void): void;
    offLabelsChanged(callback: (labels: LabelDictionary) => void): void;
}

/** Headless replay; the host runs the timers (ADR EDT-4). */
export interface ReplayPort {
    getReplayState(): ReplayState;
    startReplay(options?: ReplayStartOptions): ReplayState;
    stopReplay(): ReplayState;
    nextReplayStep(): ReplayState;
    previousReplayStep(): ReplayState;
    seekReplayStep(index: number): ReplayState;
    setReplayShowGroups(value: boolean): ReplayState;

    onReplayChanged(callback: (state: ReplayState) => void): void;
    offReplayChanged(callback: (state: ReplayState) => void): void;
}

/**
 * Everything `EgonClient` asks of the editor for one domain story, one role
 * per interface (ADR API-1). The color-picker bridge is not part of it.
 */
export interface ModelerPort
    extends
        StoryDocumentPort,
        VisualExportPort,
        ViewportPort,
        LabelDictionaryPort,
        ReplayPort {
    destroy(): void;
}
