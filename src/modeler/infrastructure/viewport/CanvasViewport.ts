import type Canvas from "diagram-js/lib/core/Canvas";
import type EventBus from "diagram-js/lib/core/EventBus";

import type { ViewportData } from "../../domain";
import { fitIntoFreeArea, FreeAreaInsets } from "../../domain/model/FreeArea";
import {
    ViewportKeeper,
    type ViewportDecision,
} from "../../domain/model/ViewportKeeper";
import type { DomainStoryInteractions } from "../interaction/DomainStoryInteractions";
import { listen } from "../../../shared/infrastructure/eventBusListeners";
import {
    observeSize,
    untilDestroyed,
} from "../../../shared/infrastructure/pageListeners";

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
 *
 * Every view it shows is one the user did not scroll or zoom to: the host's,
 * or the one the keeper held or waited for while the canvas had no size. So
 * none of them commits the interaction the user has open (ADR EDT-7).
 */
export class CanvasViewport {
    static $inject = ["canvas", "eventBus", "domainStoryInteractions"];

    private readonly keeper = new ViewportKeeper();
    private readonly window: (Window & typeof globalThis) | null;
    private pendingRecheck: number | undefined;
    private knownSize: CanvasSize | undefined;
    private showingRequested = false;
    private readFitInsets: (() => FreeAreaInsets | undefined) | undefined;

    constructor(
        private readonly canvas: Canvas,
        eventBus: EventBus,
        private readonly interactions: DomainStoryInteractions,
    ) {
        listen(eventBus, "canvas.resized", () => this.canvasResized());
        listen(eventBus, "canvas.viewbox.changed", () => {
            // The keeper keeps a requested viewport as it was asked for: a
            // canvas of another aspect ratio shows a wider box.
            if (!this.showingRequested) {
                this.keeper.canvasNavigated(this.measure());
            }
        });

        const container = canvas.getContainer();
        this.window = container.ownerDocument.defaultView;
        observeSize(
            container,
            () => this.followSize(),
            untilDestroyed(eventBus),
        );
        listen(eventBus, "diagram.destroy", () => {
            if (this.pendingRecheck !== undefined) {
                this.window?.cancelAnimationFrame(this.pendingRecheck);
            }
        });
    }

    /** `undefined` while the canvas has no size and keeps no view. */
    read(): ViewportData | undefined {
        this.followSizeOnRead();
        return this.keeper.current(this.measure());
    }

    /** What a host reads: never without an area (`ViewportKeeper`). */
    readForHost(): ViewportData {
        this.followSizeOnRead();
        return this.keeper.currentForHost(this.measure());
    }

    show(viewport: ViewportData): void {
        this.followSizeOnRead();
        this.apply(this.keeper.request(viewport));
    }

    /**
     * Fits the whole story into the canvas, now or once it has a size: into
     * the free rectangle of the insets `readInsets` gives when the fit runs,
     * into the whole canvas without them. A story too large for a fit leaves
     * the view as it is.
     */
    fit(readInsets?: () => FreeAreaInsets | undefined): void {
        this.readFitInsets = readInsets;
        this.followSizeOnRead();
        this.apply(this.keeper.requestFit());
    }

    /**
     * A size change a read finds is checked once more in the next frame: the
     * observer compares with the size it reported last, so a container
     * hidden while a read found it hidden, and shown again before the next
     * frame, would never be reported. Restarting the observer instead would
     * make it report inside its own callback, which the browser announces as
     * an error on the window.
     */
    private followSizeOnRead(): void {
        if (!this.followSize() || this.pendingRecheck !== undefined) return;
        this.pendingRecheck = this.window?.requestAnimationFrame(() => {
            this.pendingRecheck = undefined;
            this.followSize();
        });
    }

    /**
     * diagram-js caches the viewbox until it hears of a resize. `true` when
     * the canvas changed size since it last heard of one.
     */
    private followSize(): boolean {
        const size = this.canvas.getSize();
        if (
            this.knownSize &&
            size.width === this.knownSize.width &&
            size.height === this.knownSize.height
        ) {
            return false;
        }
        this.canvas.resized();
        return true;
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

    /**
     * A decision to show nothing leaves the interaction alone: reopening it
     * would rebuild the label editor's box for no change of the view.
     */
    private apply(decision: ViewportDecision): void {
        const isFit = decision.kind === "fit";
        const fitted = isFit ? this.fittedView() : undefined;
        if (fitted) {
            this.interactions.keepOpenThrough(() =>
                this.canvas.viewbox(fitted),
            );
            return;
        }
        const shown = isFit ? decision.otherwise : decision;
        if (shown.kind === "show") {
            const { viewport } = shown;
            this.interactions.keepOpenThrough(() => this.showKept(viewport));
        }
    }

    private showKept(viewport: ViewportData): void {
        this.showingRequested = true;
        try {
            this.canvas.viewbox(viewport);
        } finally {
            this.showingRequested = false;
        }
    }

    /** `undefined` when no scale the canvas can show holds the story. */
    private fittedView(): ViewportData | undefined {
        // First, because the host may lay out its chrome when asked for them.
        const insets = this.readFitInsets?.() ?? FreeAreaInsets.NONE;
        return fitIntoFreeArea(
            this.canvas.getSize(),
            insets,
            this.canvas.viewbox().inner,
        );
    }
}
