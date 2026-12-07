import type { CanvasItemSnapshot } from "../../../story/domain/listedElement";
import type { ContentBoundsData } from "../model/FreeArea";

/**
 * What the canvas of the active editor session holds and shows, read live,
 * and the reveal a host asks for. A shape that only labels another item is
 * given as that item, so every id is an element's id in the story document.
 */
export interface CanvasElementsPort {
    /** Every item on the canvas, the canvas root included. */
    canvasItemSnapshots(): CanvasItemSnapshot[];

    /** `undefined` for an id the canvas does not hold. */
    canvasItemSnapshot(id: string): CanvasItemSnapshot | undefined;

    /** The selected items, in the order they were selected. */
    selectedCanvasItemSnapshots(): CanvasItemSnapshot[];

    /**
     * Calls `listener` synchronously each time the selection may have
     * changed: where the canvas changes it, also inside a command, a drag's
     * start and an import, and after an import that replaced the session.
     * Returns the unsubscribe.
     */
    onSelectionChanged(listener: () => void): () => void;

    /**
     * Selects the item, then shows it: a host's view change, which keeps an
     * open label editor or activity popup open (ADR EDT-7). A canvas without
     * a size only selects. Does nothing for an id the canvas does not hold.
     */
    reveal(id: string): void;

    /**
     * The box of what the canvas draws of the story, labels included, in
     * diagram coordinates: measured once per change of the story and kept
     * across view changes, because a browser lays out text differently at
     * each zoom. `undefined` while the canvas has no size and cannot measure.
     */
    drawnContentBox(): ContentBoundsData | undefined;
}
