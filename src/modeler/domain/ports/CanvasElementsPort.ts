import type { CanvasItemSnapshot } from "../../../story/domain/listedElement";
import type { ContentBoundsData } from "../model/FreeArea";

/**
 * What the canvas of the active editor session holds and shows, read live,
 * and the reveal a host asks for. Each item is given under its own id;
 * `isListedElement` tells an element from an item that is none.
 */
export interface CanvasElementsPort {
    /** Every item on the canvas but its root, which draws nothing of the story. */
    canvasItemSnapshots(): CanvasItemSnapshot[];

    /** `undefined` for an id the canvas does not hold. */
    canvasItemSnapshot(id: string): CanvasItemSnapshot | undefined;

    /** The selected items, in the order they were selected. */
    selectedCanvasItemSnapshots(): CanvasItemSnapshot[];

    /**
     * Calls `listener` synchronously each time the selection may have
     * changed: where the canvas changes it, also inside a command and a
     * drag's start, and for an import that emptied it once the import has
     * drawn the story. Returns the unsubscribe.
     */
    onSelectionChanged(listener: () => void): () => void;

    /**
     * Selects the item, then shows it: a host's view change, which keeps an
     * open label editor or activity popup open (ADR EDT-7). A hidden canvas
     * only selects, so the view it keeps, or the fit it waits for, stays.
     * Does nothing for an id the canvas does not hold.
     */
    reveal(id: string): void;

    /**
     * The box of what the canvas draws of the story, labels included, in
     * diagram coordinates: measured at the zoom of the first read after a
     * change of the story and kept across view changes, because a browser
     * lays out text differently at each zoom. A measurement that misses a
     * hidden element or label is not kept. `undefined` while the canvas has
     * no size and cannot measure.
     */
    drawnContentBox(): ContentBoundsData | undefined;
}
