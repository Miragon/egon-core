import { describe, expect, it } from "vitest";

import { CollaborativeElements } from "../CollaborativeElements";
import { ClientLifecycle } from "../../domain/model/ClientLifecycle";
import type { CanvasElementsPort } from "../../domain/ports/CanvasElementsPort";
import type { ContentBoundsData } from "../../domain/model/FreeArea";
import type { CanvasItemSnapshot } from "../../../story/domain/listedElement";

/**
 * Unit tier: the elements of a collaborative client are service code behind
 * `CanvasElementsPort`, so an in-memory canvas replaces the real one
 * (ADR TST-5). The canvas side is covered by the browser specs of the
 * session's element snapshots and of the collaborative engine.
 */

/** An item without a story type, which the port may give but no host addresses. */
const NO_ELEMENT: CanvasItemSnapshot = { id: "label_1001", type: "label" };
const MOVIEGOER: CanvasItemSnapshot = {
    id: "shape_1001",
    type: "domainStory:actorPerson",
    name: "Moviegoer",
    box: { x: 100, y: 100, width: 75, height: 75 },
};
const TICKET: CanvasItemSnapshot = {
    id: "shape_1003",
    type: "domainStory:workObjectDocument",
    name: "",
    box: { x: 300, y: 300, width: 75, height: 75 },
};
const PAYS_BY_CARD: CanvasItemSnapshot = {
    id: "shape_1004",
    type: "domainStory:textAnnotation",
    name: "",
    text: "Pays by card",
    box: { x: 80, y: 420, width: 120, height: 40 },
};
const BUYS: CanvasItemSnapshot = {
    id: "connection_2001",
    type: "domainStory:activity",
    name: "buys a ticket from",
    waypoints: [
        { x: 175, y: 138 },
        { x: 500, y: 138 },
    ],
};

/** Selects as diagram-js does: every change is reported, also `[]` to `[]`. */
class InMemoryCanvas implements CanvasElementsPort {
    items: CanvasItemSnapshot[] = [
        NO_ELEMENT,
        MOVIEGOER,
        TICKET,
        PAYS_BY_CARD,
        BUYS,
    ];
    drawnBox: ContentBoundsData | undefined;
    readonly revealed: string[] = [];
    /**
     * Host code the canvas reaches after the reveal has selected, outside a
     * delivery of the client's listeners, as a host's diagram-js module that
     * follows the view does while the reveal scrolls.
     */
    afterRevealSelected?: () => void;
    private selectedIds: string[] = [];
    private readonly selectionListeners = new Set<() => void>();

    canvasItemSnapshots(): CanvasItemSnapshot[] {
        return [...this.items];
    }

    canvasItemSnapshot(id: string): CanvasItemSnapshot | undefined {
        return this.items.find((item) => item.id === id);
    }

    selectedCanvasItemSnapshots(): CanvasItemSnapshot[] {
        return this.selectedIds.flatMap(
            (id) => this.canvasItemSnapshot(id) ?? [],
        );
    }

    onSelectionChanged(listener: () => void): () => void {
        this.selectionListeners.add(listener);
        return () => this.selectionListeners.delete(listener);
    }

    reveal(id: string): void {
        this.revealed.push(id);
        this.select(id);
        this.afterRevealSelected?.();
    }

    drawnContentBox(): ContentBoundsData | undefined {
        return this.drawnBox;
    }

    select(...ids: string[]): void {
        this.selectedIds = ids;
        [...this.selectionListeners].forEach((listener) => listener());
    }

    get selectionListenerCount(): number {
        return this.selectionListeners.size;
    }
}

function setup() {
    const lifecycle = new ClientLifecycle();
    const reportedErrors: unknown[] = [];
    const elements = new CollaborativeElements(lifecycle, (error) =>
        reportedErrors.push(error),
    );
    const canvas = new InMemoryCanvas();
    return {
        lifecycle,
        reportedErrors,
        elements,
        canvas,
        connect: () => {
            elements.connect(canvas);
            return canvas;
        },
        /** What the client does on `destroy()`. */
        destroy: () => {
            lifecycle.close();
            elements.disconnect();
        },
    };
}

function expectNothingKnown(elements: CollaborativeElements): void {
    expect(elements.list()).toEqual([]);
    expect(elements.reveal(MOVIEGOER.id)).toBe(false);
    expect(elements.selection()).toEqual([]);
    expect(elements.bounds(MOVIEGOER.id)).toBeUndefined();
    expect(elements.contentBounds()).toBeUndefined();
}

describe("the elements of a collaborative client before it is attached and after it is destroyed", () => {
    it("knows no element before the client is attached", () => {
        const { elements } = setup();

        expectNothingKnown(elements);
    });

    it("takes a selection listener before the client is attached and delivers to it once attached", () => {
        const { elements, connect } = setup();
        const deliveries: string[][] = [];
        elements.onSelection((ids) => deliveries.push(ids));

        connect().select(MOVIEGOER.id);

        expect(deliveries).toEqual([[MOVIEGOER.id]]);
    });

    it("knows no element once the client is destroyed, and reveals nothing", () => {
        const { elements, connect, destroy } = setup();
        const canvas = connect();

        destroy();

        expectNothingKnown(elements);
        expect(canvas.revealed).toEqual([]);
        expect(canvas.selectionListenerCount).toBe(0);
    });

    it("knows no element once the client is closed, even while its teardown still waits", () => {
        const { elements, connect, lifecycle } = setup();
        const canvas = connect();
        canvas.select(MOVIEGOER.id);

        lifecycle.close();

        expectNothingKnown(elements);
        expect(canvas.revealed).toEqual([]);
    });

    it("delivers no selection once the client is destroyed", () => {
        const { elements, connect, destroy } = setup();
        const canvas = connect();
        const deliveries: string[][] = [];
        elements.onSelection((ids) => deliveries.push(ids));

        destroy();
        canvas.select(MOVIEGOER.id);

        expect(deliveries).toEqual([]);
    });

    it("gives a working unsubscribe after the client is destroyed", () => {
        const { elements, connect, destroy } = setup();
        connect();
        destroy();

        const unsubscribe = elements.onSelection(() => undefined);

        expect(unsubscribe()).toBeUndefined();
    });
});

describe("listing the elements", () => {
    it("lists every element by its id with the label it shows as its name, and an annotation with its text", () => {
        const { elements, connect } = setup();
        connect();

        expect(elements.list()).toEqual([
            { id: "shape_1001", name: "Moviegoer" },
            { id: "shape_1003" },
            { id: "shape_1004", name: "Pays by card" },
            { id: "connection_2001", name: "buys a ticket from" },
        ]);
    });

    it("reads the live canvas: an element added after the attach is listed", () => {
        const { elements, connect } = setup();
        const canvas = connect();

        canvas.items = [NO_ELEMENT, TICKET];

        expect(elements.list()).toEqual([{ id: "shape_1003" }]);
    });
});

describe("revealing an element", () => {
    it("reveals a listed element on the canvas and says so", () => {
        const { elements, connect } = setup();
        const canvas = connect();

        expect(elements.reveal(TICKET.id)).toBe(true);
        expect(canvas.revealed).toEqual([TICKET.id]);
        expect(elements.selection()).toEqual([TICKET.id]);
    });

    it("runs as a method of the client, so a destroy from host code the reveal reaches waits until it has returned", () => {
        const { elements, connect, lifecycle } = setup();
        const canvas = connect();
        const teardowns: string[] = [];
        canvas.afterRevealSelected = () => teardowns.push(lifecycle.close());

        expect(elements.reveal(TICKET.id)).toBe(true);
        expect(teardowns).toEqual(["deferred"]);
    });

    it("ends its method once it has returned, also when the canvas throws", () => {
        const { elements, connect, lifecycle } = setup();
        const canvas = connect();
        const failure = new Error("the canvas could not scroll");
        canvas.afterRevealSelected = () => {
            throw failure;
        };

        expect(() => elements.reveal(TICKET.id)).toThrow(failure);
        expect(lifecycle.close()).toBe("now");
    });

    it("reveals nothing for an id the canvas does not hold", () => {
        const { elements, connect } = setup();
        const canvas = connect();

        expect(elements.reveal("shape_9999")).toBe(false);
        expect(canvas.revealed).toEqual([]);
    });

    it("reveals nothing for an item on the canvas that is no element", () => {
        const { elements, connect } = setup();
        const canvas = connect();

        expect(elements.reveal(NO_ELEMENT.id)).toBe(false);
        expect(canvas.revealed).toEqual([]);
    });
});

describe("the selection", () => {
    it("is the ids of the selected elements, in the order they were selected", () => {
        const { elements, connect } = setup();
        const canvas = connect();

        canvas.select(BUYS.id, MOVIEGOER.id);

        expect(elements.selection()).toEqual([BUYS.id, MOVIEGOER.id]);
    });

    it("leaves out a selected item that is no element", () => {
        const { elements, connect } = setup();
        const canvas = connect();

        canvas.select(NO_ELEMENT.id, TICKET.id);

        expect(elements.selection()).toEqual([TICKET.id]);
    });

    it("delivers each change of the selection as element ids, synchronously", () => {
        const { elements, connect } = setup();
        const canvas = connect();
        const deliveries: string[][] = [];
        elements.onSelection((ids) => deliveries.push(ids));

        canvas.select(MOVIEGOER.id);
        canvas.select(NO_ELEMENT.id, TICKET.id);
        canvas.select();

        expect(deliveries).toEqual([[MOVIEGOER.id], [TICKET.id], []]);
    });

    it("reports an empty selection that stays empty nothing", () => {
        const { elements, connect } = setup();
        const canvas = connect();
        const deliveries: string[][] = [];
        elements.onSelection((ids) => deliveries.push(ids));

        canvas.select();
        canvas.select(MOVIEGOER.id);
        canvas.select();
        canvas.select();

        expect(deliveries).toEqual([[MOVIEGOER.id], []]);
    });

    it("delivers the reveal of the element that is selected already", () => {
        const { elements, connect } = setup();
        const canvas = connect();
        canvas.select(TICKET.id);
        const deliveries: string[][] = [];
        elements.onSelection((ids) => deliveries.push(ids));

        elements.reveal(TICKET.id);

        expect(deliveries).toEqual([[TICKET.id]]);
    });

    it("delivers through the client's lifecycle, so the client sees a delivery on the stack", () => {
        const { elements, connect, lifecycle } = setup();
        const canvas = connect();
        const delivering: boolean[] = [];
        elements.onSelection(() => delivering.push(lifecycle.delivering));

        canvas.select(MOVIEGOER.id);

        expect(delivering).toEqual([true]);
        expect(lifecycle.delivering).toBe(false);
    });

    it("stops delivering to a listener once it unsubscribed", () => {
        const { elements, connect } = setup();
        const canvas = connect();
        const deliveries: string[][] = [];
        const unsubscribe = elements.onSelection((ids) => deliveries.push(ids));

        unsubscribe();
        canvas.select(MOVIEGOER.id);

        expect(deliveries).toEqual([]);
    });

    it("skips a listener that an earlier listener of the same delivery unsubscribed", () => {
        const { elements, connect } = setup();
        const canvas = connect();
        const deliveries: string[][] = [];
        let unsubscribeSecond = (): void => undefined;
        elements.onSelection(() => unsubscribeSecond());
        unsubscribeSecond = elements.onSelection((ids) => deliveries.push(ids));

        canvas.select(MOVIEGOER.id);

        expect(deliveries).toEqual([]);
    });

    it("skips every later listener once an earlier listener of the same delivery destroyed the client", () => {
        const { elements, connect, destroy } = setup();
        const canvas = connect();
        const deliveries: string[][] = [];
        elements.onSelection(() => destroy());
        elements.onSelection((ids) => deliveries.push(ids));

        canvas.select(MOVIEGOER.id);

        expect(deliveries).toEqual([]);
    });

    it("calls a listener subscribed twice once per change", () => {
        const { elements, connect } = setup();
        const canvas = connect();
        const deliveries: string[][] = [];
        const listener = (ids: string[]) => deliveries.push(ids);
        elements.onSelection(listener);
        elements.onSelection(listener);

        canvas.select(MOVIEGOER.id);

        expect(deliveries).toEqual([[MOVIEGOER.id]]);
    });

    it("calls a listener subscribed again once per change, also after an old unsubscribe ran twice", () => {
        const { elements, connect } = setup();
        const canvas = connect();
        const deliveries: string[][] = [];
        const listener = (ids: string[]) => deliveries.push(ids);
        const unsubscribeFirst = elements.onSelection(listener);
        unsubscribeFirst();
        elements.onSelection(listener);

        unsubscribeFirst();
        elements.onSelection(listener);
        canvas.select(MOVIEGOER.id);

        expect(deliveries).toEqual([[MOVIEGOER.id]]);
    });

    it("hands a later listener the newest selection when an earlier one changed it during the delivery", () => {
        const { elements, connect } = setup();
        const canvas = connect();
        const deliveries: string[][] = [];
        elements.onSelection((ids) => {
            if (ids.includes(MOVIEGOER.id)) {
                elements.reveal(TICKET.id);
            }
        });
        elements.onSelection((ids) => deliveries.push(ids));

        canvas.select(MOVIEGOER.id);

        expect(deliveries).toEqual([[TICKET.id]]);
    });

    it("reports a failing listener and still delivers to the next one", () => {
        const { elements, connect, reportedErrors } = setup();
        const canvas = connect();
        const failure = new Error("host listener failed");
        const deliveries: string[][] = [];
        elements.onSelection(() => {
            throw failure;
        });
        elements.onSelection((ids) => deliveries.push(ids));

        canvas.select(MOVIEGOER.id);

        expect(reportedErrors).toEqual([failure]);
        expect(deliveries).toEqual([[MOVIEGOER.id]]);
    });
});

describe("the box of an element", () => {
    it("is a shape's own box", () => {
        const { elements, connect } = setup();
        connect();

        expect(elements.bounds(PAYS_BY_CARD.id)).toEqual({
            x: 80,
            y: 420,
            width: 120,
            height: 40,
        });
    });

    it("is the box around an activity's waypoints", () => {
        const { elements, connect } = setup();
        connect();

        expect(elements.bounds(BUYS.id)).toEqual({
            x: 175,
            y: 138,
            width: 325,
            height: 0,
        });
    });

    it("is unknown for an id the canvas does not hold and for an item that is no element", () => {
        const { elements, connect } = setup();
        connect();

        expect(elements.bounds("shape_9999")).toBeUndefined();
        expect(elements.bounds(NO_ELEMENT.id)).toBeUndefined();
    });
});

describe("the content bounds", () => {
    it("is the box the canvas draws when it covers every element box", () => {
        const { elements, connect } = setup();
        const canvas = connect();
        canvas.drawnBox = { x: 70, y: 95, width: 440, height: 380 };

        expect(elements.contentBounds()).toEqual({
            x: 70,
            y: 95,
            width: 440,
            height: 380,
        });
    });

    it("still covers an element box the drawn box leaves out", () => {
        const { elements, connect } = setup();
        const canvas = connect();
        canvas.drawnBox = { x: 100, y: 100, width: 100, height: 100 };

        expect(elements.contentBounds()).toEqual({
            x: 80,
            y: 100,
            width: 420,
            height: 360,
        });
    });

    it("is the union of the element boxes while the canvas cannot measure", () => {
        const { elements, connect } = setup();
        connect();

        expect(elements.contentBounds()).toEqual({
            x: 80,
            y: 100,
            width: 420,
            height: 360,
        });
    });

    it("is unknown for a story without elements", () => {
        const { elements, connect } = setup();
        const canvas = connect();
        canvas.items = [NO_ELEMENT];

        expect(elements.contentBounds()).toBeUndefined();
    });
});
