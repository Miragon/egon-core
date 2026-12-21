import type Canvas from "diagram-js/lib/core/Canvas";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type EventBus from "diagram-js/lib/core/EventBus";
import type Selection from "diagram-js/lib/features/selection/Selection";
import type { Element } from "diagram-js/lib/model/Types";
import { getVisual } from "diagram-js/lib/util/GraphicsUtil";

import type { CanvasItemSnapshot } from "../../../story/domain/listedElement";
import { elementBox, unionOfBoxes } from "../../domain/model/ElementBox";
import type { ContentBoundsData } from "../../domain/model/FreeArea";
import { viewRevealing } from "../../domain/model/RevealingView";
import { Viewport } from "../../domain/model/Viewport";
import type { CanvasElementsPort } from "../../domain/ports/CanvasElementsPort";
import type { DomainStoryInteractions } from "../interaction/DomainStoryInteractions";
import type { CanvasViewport } from "../viewport/CanvasViewport";
import { listen } from "../../../shared/infrastructure/eventBusListeners";

/** The room, in diagram units, a revealed element gets from the view's edge. */
const REVEAL_PADDING = 50;

/** Below diagram-js's own listeners, so the canvas has settled before a host hears the change. */
const AFTER_THE_CANVAS = 250;

/** What the snapshots read of a diagram-js element. */
interface CanvasItem {
    readonly id: string;
    readonly type?: string;
    readonly businessObject?: {
        readonly name?: unknown;
        readonly text?: unknown;
    };
    readonly x?: number;
    readonly y?: number;
    readonly width?: number;
    readonly height?: number;
    readonly waypoints?: readonly { readonly x: number; readonly y: number }[];
}

/** A measurement of the drawn content, and whether something hidden was left out. */
interface DrawnContent {
    readonly box: ContentBoundsData | undefined;
    readonly complete: boolean;
}

/**
 * One editor session's canvas as the domain reads it: snapshots of the
 * items it holds and selects, the box of what it draws, and the reveal a
 * host asks for. Egon draws every label inside its element, so the canvas
 * holds no shape that only labels another.
 */
export class DiagramJsElementSnapshots implements CanvasElementsPort {
    static $inject = [
        "canvas",
        "elementRegistry",
        "selection",
        "eventBus",
        "domainStoryInteractions",
        "domainStoryCanvasViewport",
    ];

    private keptDrawnBox: ContentBoundsData | undefined;

    constructor(
        private readonly canvas: Canvas,
        private readonly elementRegistry: ElementRegistry,
        private readonly selection: Selection,
        private readonly eventBus: EventBus,
        private readonly interactions: DomainStoryInteractions,
        private readonly viewport: CanvasViewport,
    ) {
        // Every change of what is drawn, never a change of the view: a
        // browser lays out text differently at each zoom, so a box measured
        // again after a zoom would differ from the one before.
        listen(
            eventBus,
            [
                "elements.changed",
                "shape.added",
                "shape.removed",
                "connection.added",
                "connection.removed",
                "diagram.clear",
            ],
            () => {
                this.keptDrawnBox = undefined;
            },
        );
    }

    canvasItemSnapshots(): CanvasItemSnapshot[] {
        return this.items().map(snapshotOf);
    }

    canvasItemSnapshot(id: string): CanvasItemSnapshot | undefined {
        const item = this.elementRegistry.get(id) as CanvasItem | undefined;
        return item && snapshotOf(item);
    }

    selectedCanvasItemSnapshots(): CanvasItemSnapshot[] {
        return (this.selection.get() as CanvasItem[]).map(snapshotOf);
    }

    onSelectionChanged(listener: () => void): () => void {
        return listen(
            this.eventBus,
            "selection.changed",
            listener,
            AFTER_THE_CANVAS,
        );
    }

    /**
     * Never through `canvas.scrollToElement`: its scroll fires
     * `canvas.viewbox.changing`, which commits an open label editor as the
     * user's own scroll does (ADR EDT-7).
     */
    reveal(id: string): void {
        const item = this.elementRegistry.get(id) as CanvasItem | undefined;
        if (!item) {
            return;
        }
        this.interactions.keepOpenThrough(() => {
            this.selection.select(item as Element);
            this.showRevealing(snapshotOf(item));
        });
    }

    drawnContentBox(): ContentBoundsData | undefined {
        if (this.keptDrawnBox) {
            return this.keptDrawnBox;
        }
        if (!this.canvasHasSize()) {
            return undefined;
        }
        const drawn = this.measureDrawnContent();
        // An element or a label hidden for a while, as the label editor
        // hides the label it edits, counts again once it is shown, without
        // a change of the story.
        if (drawn.complete) {
            this.keptDrawnBox = drawn.box;
        }
        return drawn.box;
    }

    /**
     * A hidden canvas only selects: the view it keeps, or the fit it waits
     * for, is what the host left, and it shows that once it is shown again.
     */
    private showRevealing(snapshot: CanvasItemSnapshot): void {
        if (!this.canvasHasSize()) {
            return;
        }
        const view = this.viewport.read();
        const box = elementBox(snapshot);
        if (!view || !box) {
            return;
        }
        const revealing = viewRevealing(view, box, REVEAL_PADDING);
        if (
            !Viewport.fromPlainObject(revealing).equals(
                Viewport.fromPlainObject(view),
            )
        ) {
            this.viewport.show(revealing);
        }
    }

    /**
     * Each element's visual, labels included, without the outlines and hit
     * areas around it, which are the canvas's chrome, not the story.
     */
    private measureDrawnContent(): DrawnContent {
        const boxes: ContentBoundsData[] = [];
        let complete = true;
        for (const item of this.items()) {
            const graphics = this.elementRegistry.getGraphics(item as Element);
            const view = graphics.ownerDocument.defaultView;
            if (view?.getComputedStyle(graphics).display === "none") {
                complete = false;
                continue;
            }
            const visual = getVisual(graphics) as SVGGraphicsElement;
            if (hidesALabel(visual)) {
                complete = false;
            }
            const { x, y, width, height } = visual.getBBox();
            // diagram-js draws a shape's visual relative to the shape and a
            // connection's at its absolute waypoints.
            const offset = item.waypoints ? { x: 0, y: 0 } : item;
            boxes.push({
                x: x + (offset.x ?? 0),
                y: y + (offset.y ?? 0),
                width,
                height,
            });
        }
        return { box: unionOfBoxes(boxes), complete };
    }

    private canvasHasSize(): boolean {
        const { width, height } = this.canvas.getSize();
        return width > 0 && height > 0;
    }

    /** Every item but the canvas root, which draws nothing of the story. */
    private items(): CanvasItem[] {
        const root = this.canvas.getRootElement();
        return (this.elementRegistry.getAll() as CanvasItem[]).filter(
            (item) => item !== (root as CanvasItem),
        );
    }
}

function hidesALabel(visual: SVGGraphicsElement): boolean {
    const view = visual.ownerDocument.defaultView;
    return [...visual.querySelectorAll(".djs-label")].some(
        (label) => view?.getComputedStyle(label).display === "none",
    );
}

function snapshotOf(item: CanvasItem): CanvasItemSnapshot {
    const base = {
        id: item.id,
        type: item.type,
        name: item.businessObject?.name,
        text: item.businessObject?.text,
    };
    if (item.waypoints) {
        return {
            ...base,
            waypoints: item.waypoints.map(({ x, y }) => ({ x, y })),
        };
    }
    const { x, y, width, height } = item;
    if (x === undefined || y === undefined) {
        return base;
    }
    return { ...base, box: { x, y, width: width ?? 0, height: height ?? 0 } };
}
