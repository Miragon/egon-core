/**
 * Whether the user holds a gesture on the canvas of the active editor
 * session: a drag or a placement, never a pan or an armed tool.
 */
export interface GesturePort {
    isGestureRunning(): boolean;

    /**
     * Calls `listener` synchronously each time a gesture starts or ends, with
     * the new state, where it changes: in a pointer or key handler, or inside
     * an import that cancels it. The end of a gesture still held on a session
     * an import replaced comes once the import has drawn the story, before
     * the emptied selection. Returns the unsubscribe.
     */
    onGestureChanged(listener: (running: boolean) => void): () => void;
}
