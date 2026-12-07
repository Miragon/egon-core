import type Canvas from "diagram-js/lib/core/Canvas";
import type EventBus from "diagram-js/lib/core/EventBus";

import type { ViewportData } from "../../domain";
import {
    fitIntoFreeArea,
    type FreeAreaInsets,
} from "../../domain/model/FreeArea";
import {
    ViewportKeeper,
    type ViewportDecision,
} from "../../domain/model/ViewportKeeper";

interface CanvasSize {
    readonly width: number;
    readonly height: number;
}

/**
 * One editor session's view, through its `ViewportKeeper`. diagram-js reads
 * the container's size for every viewbox, so a hidden or detached container
 * would give a zero or non-finite zoom. This service tells the keeper when
 * the canvas changes size and applies its decisions to the canvas.
 *
 * A `ResizeObserver` notices when a hidden container is shown again, and
 * every read or change checks the size first, so it never waits for the
 * observer.
 */
export class CanvasViewport {
    static $inject = ["canvas", "eventBus"];

    private readonly keeper = new ViewportKeeper();
    private readonly resizeObserver: ResizeObserver | undefined;
    private knownSize: CanvasSize | undefined;
    private showingRequested = false;
    private readFitInsets: (() => FreeAreaInsets | undefined) | undefined;

    constructor(
        private readonly canvas: Canvas,
        eventBus: EventBus,
    ) {
        eventBus.on("canvas.resized", () => this.canvasResized());
        eventBus.on("canvas.viewbox.changed", () => {
            // The keeper keeps a requested viewport as it was asked for: a
            // canvas of another aspect ratio shows a wider box.
            if (!this.showingRequested) {
                this.keeper.canvasNavigated(this.measure());
            }
        });

        const container = canvas.getContainer();
        const Observer = container.ownerDocument.defaultView?.ResizeObserver;
        if (Observer) {
            const observer = new Observer(() => this.followSize());
            this.resizeObserver = observer;
            observer.observe(container);
            eventBus.on("diagram.destroy", () => observer.disconnect());
        }
    }

    /** `undefined` while the canvas has no size and keeps no view. */
    read(): ViewportData | undefined {
        this.followSize();
        return this.keeper.current(this.measure());
    }

    /** What a host reads: never without an area (`ViewportKeeper`). */
    readForHost(): ViewportData {
        this.followSize();
        return this.keeper.currentForHost(this.measure());
    }

    show(viewport: ViewportData): void {
        this.followSize();
        this.apply(this.keeper.request(viewport));
    }

    /**
     * Fits the whole story into the canvas, now or once it has a size: into
     * the free rectangle of the insets `readInsets` gives when the fit runs,
     * into the whole canvas without them.
     */
    fit(readInsets?: () => FreeAreaInsets | undefined): void {
        this.readFitInsets = readInsets;
        this.followSize();
        this.apply(this.keeper.requestFit());
    }

    /**
     * diagram-js caches the viewbox until it hears of a resize. The observer
     * starts over from the size found here: it compares with the size it
     * saw last, so a container hidden while a read found it hidden, and
     * shown again before the next frame, would never be reported.
     */
    private followSize(): void {
        const size = this.canvas.getSize();
        if (
            !this.knownSize ||
            size.width !== this.knownSize.width ||
            size.height !== this.knownSize.height
        ) {
            this.canvas.resized();
            const container = this.canvas.getContainer();
            this.resizeObserver?.unobserve(container);
            this.resizeObserver?.observe(container);
        }
    }

    private canvasResized(): void {
        this.knownSize = this.canvas.getSize();
        this.apply(this.keeper.canvasResized(this.measure()));
    }

    private measure(): ViewportData | undefined {
        const { width, height } = this.canvas.getSize();
        if (!(width > 0 && height > 0)) return undefined;
        const viewbox = this.canvas.viewbox();
        return {
            x: viewbox.x,
            y: viewbox.y,
            width: viewbox.width,
            height: viewbox.height,
        };
    }

    private apply(decision: ViewportDecision): void {
        if (decision.kind === "show") {
            this.showingRequested = true;
            try {
                this.canvas.viewbox(decision.viewport);
            } finally {
                this.showingRequested = false;
            }
        } else if (decision.kind === "fit") {
            this.applyFit();
        }
    }

    private applyFit(): void {
        const insets = this.readFitInsets?.();
        const fitted =
            insets &&
            fitIntoFreeArea(
                this.canvas.getSize(),
                insets,
                this.canvas.viewbox().inner,
            );
        if (fitted) {
            this.canvas.viewbox(fitted);
            return;
        }
        // Any center object makes diagram-js centre the story.
        this.canvas.zoom("fit-viewport", { x: 0, y: 0 });
    }
}
