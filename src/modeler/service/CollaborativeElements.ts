import type { ClientLifecycle } from "../domain/model/ClientLifecycle";
import {
    contentBounds,
    elementBox,
    listedElementBoxes,
} from "../domain/model/ElementBox";
import type { ContentBoundsData } from "../domain/model/FreeArea";
import type { CanvasElementsPort } from "../domain/ports/CanvasElementsPort";
import {
    isListedElement,
    listedElements,
    reportsSelectionChange,
    selectedElementIds,
    type ListedElement,
} from "../../story/domain/listedElement";
import { HostListeners } from "./HostListeners";

/** Shaped like the collaborative-modeler contract's `ElementInfo`. */
export interface CollaborativeElementInfo {
    readonly id: string;
    readonly name?: string;
}

type SelectionListener = (ids: string[]) => void;

/** Shaped like the collaborative-modeler contract's `ElementsSurface`. */
export interface CollaborativeElementsSurface {
    list(): CollaborativeElementInfo[];
    reveal(id: string): boolean;
    selection(): string[];
    onSelection(listener: SelectionListener): () => void;
    bounds(id: string): ContentBoundsData | undefined;
}

/**
 * The elements of a collaborative client, shaped like the contract's
 * elements surface plus its content bounds: read live from the canvas the
 * client is attached to, and nothing before the attach or once the client is
 * closed. No method throws before the attach or once the client is closed;
 * a reveal passes on an error of the canvas. Selections reach the host through the client's
 * one lifecycle, so an import or a destroy from a selection listener is seen
 * as one from a listener (ADR API-4).
 */
export class CollaborativeElements {
    /**
     * What the client hands a host: a frozen object of the contract's
     * methods and nothing else, so `connect` and `disconnect` stay the
     * client's, and a method detached from it still works.
     */
    readonly surface: CollaborativeElementsSurface = Object.freeze({
        list: () => this.list(),
        reveal: (id: string) => this.reveal(id),
        selection: () => this.selection(),
        onSelection: (listener: SelectionListener) =>
            this.onSelection(listener),
        bounds: (id: string) => this.bounds(id),
    });
    private canvas?: CanvasElementsPort;
    private stopFollowingSelection?: () => void;
    private readonly selectionListeners: HostListeners<[string[]]>;
    private readonly deliveringListeners = new Map<
        SelectionListener,
        SelectionListener
    >();
    private lastSelection: string[] = [];

    constructor(
        private readonly lifecycle: ClientLifecycle,
        reportError: (error: unknown) => void,
    ) {
        this.selectionListeners = new HostListeners(lifecycle, reportError);
    }

    /** Called once the client is attached to the canvas. */
    connect(canvas: CanvasElementsPort): void {
        this.canvas = canvas;
        this.lastSelection = this.selection();
        this.stopFollowingSelection = canvas.onSelectionChanged(() =>
            this.selectionChanged(),
        );
    }

    /** Called when the client is destroyed, before its canvas goes. */
    disconnect(): void {
        this.selectionListeners.clear();
        this.deliveringListeners.clear();
        this.stopFollowingSelection?.();
        this.stopFollowingSelection = undefined;
        this.canvas = undefined;
    }

    list(): CollaborativeElementInfo[] {
        return listedElements(
            this.openCanvas()?.canvasItemSnapshots() ?? [],
        ).map(asElementInfo);
    }

    /**
     * `false` for an id that is no listed element. A method of the client:
     * the canvas goes on scrolling after the selection listeners, and a
     * host's diagram-js module may follow that scroll, so a destroy from
     * either leaves the canvas until the reveal has returned (ADR API-4).
     */
    reveal(id: string): boolean {
        const canvas = this.openCanvas();
        const snapshot = canvas?.canvasItemSnapshot(id);
        if (!canvas || !snapshot || !isListedElement(snapshot)) {
            return false;
        }
        this.lifecycle.startMethod();
        try {
            canvas.reveal(id);
        } finally {
            this.lifecycle.endMethod();
        }
        return true;
    }

    selection(): string[] {
        return selectedElementIds(
            this.openCanvas()?.selectedCanvasItemSnapshots() ?? [],
        );
    }

    onSelection(listener: SelectionListener): () => void {
        const delivering =
            this.deliveringListeners.get(listener) ??
            this.onlyNewestSelection(listener);
        this.deliveringListeners.set(listener, delivering);
        const unsubscribe = this.selectionListeners.add(delivering);
        return () => {
            // An old unsubscribe, called again, must not drop the wrapper of
            // a later subscription of the same listener.
            if (this.deliveringListeners.get(listener) === delivering) {
                this.deliveringListeners.delete(listener);
                unsubscribe();
            }
        };
    }

    /** `undefined` for an id that is no listed element. */
    bounds(id: string): ContentBoundsData | undefined {
        const snapshot = this.openCanvas()?.canvasItemSnapshot(id);
        return snapshot && isListedElement(snapshot)
            ? elementBox(snapshot)
            : undefined;
    }

    contentBounds(): ContentBoundsData | undefined {
        const canvas = this.openCanvas();
        if (!canvas) {
            return undefined;
        }
        return contentBounds(
            canvas.drawnContentBox(),
            listedElementBoxes(canvas.canvasItemSnapshots()),
        );
    }

    private openCanvas(): CanvasElementsPort | undefined {
        return this.lifecycle.closed ? undefined : this.canvas;
    }

    /** diagram-js reports every `select()`, also one that tells the host nothing. */
    private selectionChanged(): void {
        const ids = this.selection();
        if (!reportsSelectionChange(this.lastSelection, ids)) {
            return;
        }
        this.lastSelection = ids;
        this.selectionListeners.deliver(ids);
    }

    /**
     * An earlier listener may have changed the selection during the
     * delivery, which reached every listener with the newer ids already.
     */
    private onlyNewestSelection(
        listener: SelectionListener,
    ): SelectionListener {
        return (ids) => {
            if (ids === this.lastSelection) {
                listener(ids);
            }
        };
    }
}

/**
 * The contract calls the words an element shows its `name`. In the glossary
 * they are the element's label, and an annotation, which has no label, shows
 * its text, which a host shows for it just the same.
 */
function asElementInfo({
    id,
    label,
    text,
}: ListedElement): CollaborativeElementInfo {
    const name = label ?? text;
    return name === undefined ? { id } : { id, name };
}
