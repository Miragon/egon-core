import type {
    PreparedConnection,
    PreparedElement,
} from "../storyDocumentPreparation";

/** What a prepared story document puts on an empty canvas. */
export interface StoryDrawing {
    /** Every group before what lies in it. */
    readonly elements: readonly PreparedElement[];
    readonly connections: readonly PreparedConnection[];
}

/**
 * The import decides what is drawn, not how the canvas draws it.
 * Implemented in infrastructure and injected as `domainStoryDrawer`.
 */
export interface StoryDrawingPort {
    draw(drawing: StoryDrawing): void;
}
