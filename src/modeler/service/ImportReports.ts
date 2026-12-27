/**
 * Where a collaborative client's import stands: `"drawing"` while it changes
 * the canvas, `"reporting"` while it catches up on what it held back.
 */
type ImportPhase = "none" | "drawing" | "reporting";

/** One listener set of the engine; a listener may unsubscribe during a call. */
class Listeners<Args extends unknown[]> {
    private readonly listeners = new Set<(...args: Args) => void>();

    add(listener: (...args: Args) => void): () => void {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    }

    deliver(...args: Args): void {
        [...this.listeners].forEach((listener) => listener(...args));
    }

    clear(): void {
        this.listeners.clear();
    }
}

/**
 * The one rule on what a collaborative client hears of its canvas while an
 * import runs (ADR API-4). The engine says what happened, and this decides
 * whether and when it is reported:
 *
 * - A change of the story is never reported: an import is no content change
 *   (contract law L1).
 * - A changed selection is reported once, when the import has drawn: a
 *   listener that reads the canvas then reads the new story, one that imports
 *   again is not refused as a reentrant import, and one that destroys the
 *   client does not tear it down in the middle of the import.
 * - The end of a gesture the import cancels is reported at once: ADR ARC-8
 *   cancels it before the clear, so the canvas still shows the story it ran
 *   on. The end of one still held on a session the import replaced waits
 *   like the selection, and comes before it as on every other import.
 *
 * Outside an import everything is reported where it happens.
 */
export class ImportReports {
    private readonly story = new Listeners<[]>();
    private readonly selection = new Listeners<[]>();
    private readonly gesture = new Listeners<[boolean]>();
    private phase: ImportPhase = "none";
    private gestureEndWaits = false;
    private selectionWaits = false;

    onStoryChanged(listener: () => void): () => void {
        return this.story.add(listener);
    }

    onSelectionChanged(listener: () => void): () => void {
        return this.selection.add(listener);
    }

    onGestureChanged(listener: (running: boolean) => void): () => void {
        return this.gesture.add(listener);
    }

    /**
     * Runs the import and then reports what waited, also after an import
     * that throws, which may have cleared the canvas before.
     */
    during<Result>(drawStory: () => Result): Result {
        const phaseBefore = this.phase;
        this.phase = "drawing";
        try {
            return drawStory();
        } finally {
            // Last, since a listener may import again or destroy the client.
            this.phase = "reporting";
            try {
                this.reportWhatWaited();
            } finally {
                this.phase = phaseBefore;
            }
        }
    }

    storyChanged(): void {
        if (this.phase === "none") {
            this.story.deliver();
        }
    }

    selectionChanged(): void {
        this.selectionWaits = true;
        this.reportUnlessDrawing();
    }

    gestureChanged(running: boolean): void {
        this.gesture.deliver(running);
    }

    /**
     * The new session starts with nothing selected and no gesture, and the
     * one before reports to no one any more, so both ends are told here.
     */
    sessionReplaced({
        gestureWasRunning,
    }: {
        readonly gestureWasRunning: boolean;
    }): void {
        this.gestureEndWaits ||= gestureWasRunning;
        this.selectionWaits = true;
        this.reportUnlessDrawing();
    }

    /** Nothing is reported afterwards, also not what still waits. */
    close(): void {
        this.story.clear();
        this.selection.clear();
        this.gesture.clear();
    }

    private reportUnlessDrawing(): void {
        if (this.phase !== "drawing") {
            this.reportWhatWaited();
        }
    }

    private reportWhatWaited(): void {
        if (this.gestureEndWaits) {
            this.gestureEndWaits = false;
            this.gesture.deliver(false);
        }
        if (this.selectionWaits) {
            this.selectionWaits = false;
            this.selection.deliver();
        }
    }
}
