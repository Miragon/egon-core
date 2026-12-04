import type Canvas from "diagram-js/lib/core/Canvas";
import type EventBus from "diagram-js/lib/core/EventBus";

import type { ViewportData } from "../../domain";
import {
    ViewportKeeper,
    type ViewportDecision,
} from "../../domain/model/ViewportKeeper";

interface CanvasSize {
    readonly width: number;
    readonly height: number;
}

/**
 * The size a canvas is laid out at while its container has none: the
 * staging host of a candidate, and the view a host reads from a canvas that
 * never had a size.
 */
export const FALLBACK_CANVAS_SIZE: CanvasSize = Object.freeze({
    width: 1024,
    height: 768,
});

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
    private knownSize: CanvasSize | undefined;
    private showingRequested = false;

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
            observer.observe(container);
            eventBus.on("diagram.destroy", () => observer.disconnect());
        }
    }

    /** `undefined` while the canvas has no size and keeps no view. */
    read(): ViewportData | undefined {
        this.followSize();
        return this.keeper.current(this.measure());
    }

    /**
     * What a host reads: the view at scale 1 from the origin, which a canvas
     * that never had a size draws, when nothing is kept.
     */
    readForHost(): ViewportData {
        return this.read() ?? { x: 0, y: 0, ...FALLBACK_CANVAS_SIZE };
    }

    show(viewport: ViewportData): void {
        this.followSize();
        this.apply(this.keeper.request(viewport));
    }

    /** Fits the whole story into the canvas, now or once it has a size. */
    fit(): void {
        this.followSize();
        this.apply(this.keeper.requestFit());
    }

    /** diagram-js caches the viewbox until it hears of a resize. */
    private followSize(): void {
        const size = this.canvas.getSize();
        if (
            !this.knownSize ||
            size.width !== this.knownSize.width ||
            size.height !== this.knownSize.height
        ) {
            this.canvas.resized();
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
            // Any center object makes diagram-js centre the story.
            this.canvas.zoom("fit-viewport", { x: 0, y: 0 });
        }
    }
}
