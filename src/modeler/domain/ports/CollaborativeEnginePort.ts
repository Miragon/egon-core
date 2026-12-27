import type { DomainStoryDocument } from "../../../story/domain/DomainStoryDocument";
import type { ViewportData } from "../model/Viewport";
import type { FreeAreaInsets } from "../model/FreeArea";
import type {
    ImportRepairData,
    LabelDictionaryPort,
    ReplayPort,
    VisualExportPort,
} from "./ModelerPort";
import type { IconPort } from "./IconPort";
import type { CanvasElementsPort } from "./CanvasElementsPort";
import type { GesturePort } from "./GesturePort";

/**
 * What a collaborative client's extensions reach beyond the contract: the
 * icon set, the label dictionary, replay and visual export of the engine's
 * editor, without their host events, so every change of the story document
 * reaches the host through `onStoryChanged` alone (ADR API-4).
 */
export interface CollaborativeExtensionPorts {
    readonly icons: Omit<
        IconPort,
        "onIconsChanged" | "offIconsChanged" | "destroy"
    >;
    readonly labels: Omit<
        LabelDictionaryPort,
        "onLabelsChanged" | "offLabelsChanged"
    >;
    readonly replay: Omit<ReplayPort, "onReplayChanged" | "offReplayChanged">;
    readonly visualExport: VisualExportPort;
}

/** What an import read and what its repair had to drop. */
export interface CollaborativeImportData extends ImportRepairData {
    /**
     * The EGN version the import read the story document as, as the parser
     * decided it (ADR DOC-1).
     */
    importedVersion: string;
}

/**
 * The editor engine a collaborative client runs on: the same canvas, import
 * and export as `EgonClient`'s, with change delivery that is synchronous
 * instead of debounced (ADR API-4). Its elements and gestures are those of
 * the session the user sees, also after an import replaced it.
 */
export interface CollaborativeEnginePort
    extends CanvasElementsPort, GesturePort {
    /**
     * Runs everything the client counts to one import and returns or throws
     * what it does. Tells extension modules the import's start before, and
     * its end, with the warnings or the error, after it (ADR ARC-10). Throws
     * for a run inside another one.
     */
    runImport<Result extends { readonly warnings: readonly string[] }>(
        importStory: () => Result,
    ): Result;

    /**
     * Imports any story document shape the parser reads, atomically
     * (ADR DOC-2). Throws when it rejects the document, which then leaves the
     * story, its undo history and the viewport as they were. Called within
     * `runImport`.
     */
    import(document: unknown): CollaborativeImportData;

    export(): DomainStoryDocument;

    /**
     * Calls `listener` synchronously after every change of the undo history
     * that a command, an undo or a redo makes, and after every icon-set edit
     * that changes the story document (ADR ICO-6), once the export already
     * returns the changed story. Never during `import`, which is no content
     * change (contract law L1). Returns the unsubscribe.
     */
    onStoryChanged(listener: () => void): () => void;

    /**
     * The same editor's icon set, label dictionary, replay and visual export.
     * An icon-set edit or a rename that changes the story document reaches
     * `onStoryChanged` before the call returns.
     */
    readonly extensionPorts: CollaborativeExtensionPorts;

    getViewport(): ViewportData;

    setViewport(viewport: ViewportData): void;

    /**
     * Fits the whole story into the canvas without moving any element: into
     * the free rectangle the insets leave in the container when
     * `readInsets` gives some, into the whole container otherwise. A canvas
     * without a size fits once it has one, unless a view is set first, so
     * `readInsets` is called when the fit runs, possibly later.
     */
    fitViewport(readInsets?: () => FreeAreaInsets | undefined): void;

    /**
     * Whether the user may not change the story, in every editor session of
     * the engine from here on (ADR EDT-11). Locking ends a held gesture as
     * Escape does and closes an open interaction without committing it. The
     * value the engine has already changes nothing.
     */
    setReadOnly(readOnly: boolean): void;

    /**
     * Removes the canvas. An error that its own cleanup catches, such as a
     * failing `diagram.destroy` listener, goes to `reportCleanupError` when
     * given, otherwise to the engine's post-commit error reporter.
     */
    destroy(reportCleanupError?: (error: unknown) => void): void;
}
