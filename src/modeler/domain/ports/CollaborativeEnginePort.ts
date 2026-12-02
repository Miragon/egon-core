import type { DomainStoryDocument } from "../../../story/domain/DomainStoryDocument";
import type { ViewportData } from "../model/Viewport";
import type { ImportRepairData } from "./ModelerPort";

/**
 * The editor engine a collaborative client runs on: the same canvas, import
 * and export as `EgonClient`'s, with change delivery that is synchronous
 * instead of debounced (ADR API-4).
 */
export interface CollaborativeEnginePort {
    /**
     * Imports any story document shape the parser reads, atomically
     * (ADR DOC-2). Throws when it rejects the document, which then leaves the
     * story, its undo history and the viewport as they were.
     */
    import(document: unknown): ImportRepairData;

    export(): DomainStoryDocument;

    /**
     * Calls `listener` synchronously after every change of the undo history
     * that a command, an undo or a redo makes, once the export already
     * returns the changed story. Returns the unsubscribe.
     */
    onStoryChanged(listener: () => void): () => void;

    getViewport(): ViewportData;

    setViewport(viewport: ViewportData): void;

    /** Fits the whole story into the canvas without moving any element. */
    fitViewport(): void;

    destroy(): void;
}
