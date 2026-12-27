import type {
    CollaborativeModeler,
    CollaborativeModelerOptions,
} from "@miragon/modeler-api";
import { attachedHost } from "@miragon/modeler-api/conformance";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Injector } from "didi";
import type CommandStack from "diagram-js/lib/command/CommandStack";
import type EventBus from "diagram-js/lib/core/EventBus";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type Modeling from "diagram-js/lib/features/modeling/Modeling";
import type { Element as CanvasElement } from "diagram-js/lib/model/Types";
import type { DirectEditing } from "diagram-js-direct-editing";

import {
    createCollaborativeModeler,
    type CollaborativeClientOptions,
} from "../createCollaborativeModeler";
import buyingACinemaTicket from "./fixtures/buying-a-cinema-ticket.egn?raw";
import filingAnInvoice from "./fixtures/filing-an-invoice.egn?raw";

/**
 * Browser tier: the keys act on a real canvas and the fit runs on a real
 * container size after an import draws the story (ADR TST-2). The client
 * mounts through its production factory, as a contract host mounts it,
 * with the contract's `undoRedoKeys` and `freeArea` options.
 */

interface Mounted {
    readonly modeler: CollaborativeModeler;
    readonly host: HTMLElement;
    /**
     * The injectors of the editor sessions that are not destroyed: between
     * imports only the live one, since an import lets its rehearsal go
     * (ADR ARC-8).
     */
    readonly sessions: Injector[];
}

const mounted: Mounted[] = [];

function mountClient(
    options: CollaborativeClientOptions = {},
    size: { width: number; height: number } = { width: 800, height: 600 },
): Mounted {
    const sessions: Injector[] = [];
    function recordSession(injector: Injector, eventBus: EventBus): void {
        sessions.push(injector);
        eventBus.on("diagram.destroy", () => {
            sessions.splice(sessions.indexOf(injector), 1);
        });
    }
    recordSession.$inject = ["injector", "eventBus"];
    const modeler = createCollaborativeModeler({
        ...options,
        additionalModules: [{ __init__: [recordSession] }],
    });
    const host = attachedHost(size.width, size.height);
    modeler.attachTo(host);
    const entry = { modeler, host, sessions };
    mounted.push(entry);
    return entry;
}

afterEach(() => {
    mounted.splice(0).forEach(({ modeler, host }) => {
        modeler.destroy();
        host.parentElement?.remove();
    });
});

function activeSession(client: Mounted): Injector {
    const [session, ...others] = client.sessions;
    if (!session || others.length > 0) {
        throw new Error("no single live editor session");
    }
    return session;
}

function canvasElement(client: Mounted): SVGSVGElement {
    const svg = client.host.querySelector<SVGSVGElement>(
        ".djs-container > svg",
    );
    if (!svg) throw new Error("no canvas element");
    return svg;
}

function press(target: Element, init: KeyboardEventInit): KeyboardEvent {
    const event = new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        ...init,
    });
    target.dispatchEvent(event);
    return event;
}

/** Selects every element with Ctrl+A and removes them with Delete. */
function removeEverythingByKeys(client: Mounted): void {
    const canvas = canvasElement(client);
    canvas.focus();
    press(canvas, { key: "a", code: "KeyA", ctrlKey: true });
    press(canvas, { key: "Delete", code: "Delete" });
}

function elementIds(client: Mounted): string[] {
    return JSON.parse(client.modeler.exportText())
        .domainStory.businessObjects.map(
            (element: { id: string }) => element.id,
        )
        .sort();
}

function countContentChanges(client: Mounted): { count: number } {
    const counter = { count: 0 };
    client.modeler.onContentChanged(() => {
        counter.count += 1;
    });
    return counter;
}

/** Records the keydowns that bubble up to the page, past the canvas. */
function keysReachingThePage(): { keys: KeyboardEvent[]; stop(): void } {
    const keys: KeyboardEvent[] = [];
    const listener = (event: KeyboardEvent) => keys.push(event);
    document.addEventListener("keydown", listener);
    return {
        keys,
        stop: () => document.removeEventListener("keydown", listener),
    };
}

const UNDO_KEYS: [string, KeyboardEventInit][] = [
    ["Ctrl+Z", { key: "z", code: "KeyZ", ctrlKey: true }],
    ["Cmd+Z", { key: "z", code: "KeyZ", metaKey: true }],
];

const REDO_KEYS: [string, KeyboardEventInit][] = [
    ["Ctrl+Shift+Z", { key: "Z", code: "KeyZ", ctrlKey: true, shiftKey: true }],
    ["Cmd+Shift+Z", { key: "Z", code: "KeyZ", metaKey: true, shiftKey: true }],
    ["Ctrl+Y", { key: "y", code: "KeyY", ctrlKey: true }],
    ["Cmd+Y", { key: "y", code: "KeyY", metaKey: true }],
    ["Ctrl+Shift+Y", { key: "Y", code: "KeyY", ctrlKey: true, shiftKey: true }],
    ["Cmd+Shift+Y", { key: "Y", code: "KeyY", metaKey: true, shiftKey: true }],
];

describe("undoRedoKeys", () => {
    it.each(UNDO_KEYS)(
        "by default, %s on the canvas undoes the last command and keeps the key from the page",
        async (_name, key) => {
            const client = mountClient();
            await client.modeler.importText(buyingACinemaTicket);
            const imported = elementIds(client);
            removeEverythingByKeys(client);

            const event = press(canvasElement(client), key);

            expect(elementIds(client)).toEqual(imported);
            expect(event.defaultPrevented).toBe(true);
        },
    );

    it.each(REDO_KEYS)(
        "by default, %s on the canvas redoes the undone command and keeps the key from the page",
        async (_name, key) => {
            const client = mountClient();
            await client.modeler.importText(buyingACinemaTicket);
            removeEverythingByKeys(client);
            press(canvasElement(client), UNDO_KEYS[0]![1]);

            const event = press(canvasElement(client), key);

            expect(elementIds(client)).toEqual([]);
            expect(event.defaultPrevented).toBe(true);
        },
    );

    /** Presses the key on the canvas while recording what reaches the page. */
    function pressReachingThePage(
        client: Mounted,
        key: KeyboardEventInit,
    ): { event: KeyboardEvent; pageKeys: KeyboardEvent[] } {
        const page = keysReachingThePage();
        try {
            return {
                event: press(canvasElement(client), key),
                pageKeys: page.keys,
            };
        } finally {
            page.stop();
        }
    }

    it.each(UNDO_KEYS)(
        "when false, %s on the canvas leaves the history alone and reaches the page unprevented",
        async (_name, key) => {
            const client = mountClient({ undoRedoKeys: false });
            await client.modeler.importText(buyingACinemaTicket);
            // The removal stays on the canvas's undo stack, so an undo that
            // reached the canvas would bring the story back.
            removeEverythingByKeys(client);
            const contentChanges = countContentChanges(client);

            const { event, pageKeys } = pressReachingThePage(client, key);

            expect(elementIds(client)).toEqual([]);
            expect(contentChanges.count).toBe(0);
            expect(event.defaultPrevented).toBe(false);
            expect(pageKeys).toEqual([event]);
        },
    );

    it.each(REDO_KEYS)(
        "when false, %s on the canvas leaves the history alone and reaches the page unprevented",
        async (_name, key) => {
            const client = mountClient({ undoRedoKeys: false });
            await client.modeler.importText(buyingACinemaTicket);
            const imported = elementIds(client);
            removeEverythingByKeys(client);
            // The host's own history undoes, so the canvas has a redo that a
            // redo reaching the canvas would apply.
            activeSession(client).get<CommandStack>("commandStack").undo();
            const contentChanges = countContentChanges(client);

            const { event, pageKeys } = pressReachingThePage(client, key);

            expect(elementIds(client)).toEqual(imported);
            expect(contentChanges.count).toBe(0);
            expect(event.defaultPrevented).toBe(false);
            expect(pageKeys).toEqual([event]);
        },
    );

    it("when false, the canvas keeps its other keys", async () => {
        const client = mountClient({ undoRedoKeys: false });
        await client.modeler.importText(buyingACinemaTicket);

        removeEverythingByKeys(client);

        expect(elementIds(client)).toEqual([]);
    });

    it("when false, the keys stay unbound after a later import, on the canvas the host found before it", async () => {
        const client = mountClient({ undoRedoKeys: false });
        await client.modeler.importText(filingAnInvoice);
        const canvasFoundBefore = canvasElement(client);
        await client.modeler.importText(buyingACinemaTicket);
        // The bound keys act on that canvas, so a dead canvas would leave
        // the imported story in place.
        canvasFoundBefore.focus();
        press(canvasFoundBefore, { key: "a", code: "KeyA", ctrlKey: true });
        press(canvasFoundBefore, { key: "Delete", code: "Delete" });
        expect(elementIds(client)).toEqual([]);

        const event = press(canvasFoundBefore, UNDO_KEYS[0]![1]);

        expect(canvasElement(client)).toBe(canvasFoundBefore);
        expect(elementIds(client)).toEqual([]);
        expect(event.defaultPrevented).toBe(false);
    });

    it("is decided per client: a client with the default still undoes next to one without", async () => {
        const hostOwned = mountClient({ undoRedoKeys: false });
        const canvasOwned = mountClient();
        await hostOwned.modeler.importText(buyingACinemaTicket);
        await canvasOwned.modeler.importText(buyingACinemaTicket);
        const imported = elementIds(canvasOwned);
        removeEverythingByKeys(hostOwned);
        removeEverythingByKeys(canvasOwned);

        press(canvasElement(hostOwned), UNDO_KEYS[0]![1]);
        press(canvasElement(canvasOwned), UNDO_KEYS[0]![1]);

        expect(elementIds(hostOwned)).toEqual([]);
        expect(elementIds(canvasOwned)).toEqual(imported);
    });

    // Pins that nothing on the canvas intercepts the key in the text field,
    // not the browser's own text undo, which an untrusted event never runs.
    it.each([true, false])(
        "with undoRedoKeys %s, Ctrl+Z in an open label editor is not intercepted by the canvas",
        async (undoRedoKeys) => {
            const client = mountClient({ undoRedoKeys });
            await client.modeler.importText(buyingACinemaTicket);
            const session = activeSession(client);
            const elementRegistry =
                session.get<ElementRegistry>("elementRegistry");
            // A removal on the undo stack, which a canvas undo would revert.
            session
                .get<Modeling>("modeling")
                .removeElements([
                    elementRegistry.get("shape_1003") as CanvasElement,
                ]);
            const before = client.modeler.exportText();
            const actor = elementRegistry.get("shape_1001") as CanvasElement;
            session.get<DirectEditing>("directEditing").activate(actor);
            const contentChanges = countContentChanges(client);
            const textField = client.host.querySelector(
                ".djs-direct-editing-content",
            );

            const event = press(textField!, UNDO_KEYS[0]![1]);

            expect(event.defaultPrevented).toBe(false);
            expect(contentChanges.count).toBe(0);
            expect(client.modeler.exportText()).toBe(before);
        },
    );
});

interface ScreenBox {
    left: number;
    top: number;
    right: number;
    bottom: number;
}

/** Where the drawn story lies on screen, in px from the container's corner. */
function storyOnScreen(client: Mounted): ScreenBox {
    const viewport = canvasElement(client).querySelector(".viewport");
    if (!viewport) throw new Error("no viewport layer");
    const story = viewport.getBoundingClientRect();
    const container = client.host.getBoundingClientRect();
    return {
        left: story.left - container.left,
        top: story.top - container.top,
        right: story.right - container.left,
        bottom: story.bottom - container.top,
    };
}

function expectCentredInside(box: ScreenBox, free: ScreenBox): void {
    expect(box.left).toBeGreaterThanOrEqual(free.left - 1);
    expect(box.top).toBeGreaterThanOrEqual(free.top - 1);
    expect(box.right).toBeLessThanOrEqual(free.right + 1);
    expect(box.bottom).toBeLessThanOrEqual(free.bottom + 1);
    expect((box.left + box.right) / 2).toBeCloseTo(
        (free.left + free.right) / 2,
        0,
    );
    expect((box.top + box.bottom) / 2).toBeCloseTo(
        (free.top + free.bottom) / 2,
        0,
    );
}

function insetsArea(
    insets: () => {
        top: number;
        right: number;
        bottom: number;
        left: number;
    },
): CollaborativeModelerOptions["freeArea"] {
    return { insets };
}

async function viewStateWith(
    options: CollaborativeClientOptions,
): Promise<{ x: number; y: number; width: number; height: number }> {
    const client = mountClient(options, { width: 1000, height: 800 });
    await client.modeler.importText(buyingACinemaTicket);
    return client.modeler.getViewState() as {
        x: number;
        y: number;
        width: number;
        height: number;
    };
}

function expectSameView(
    actual: { x: number; y: number; width: number; height: number },
    expected: { x: number; y: number; width: number; height: number },
): void {
    expect(actual.x).toBeCloseTo(expected.x, 3);
    expect(actual.y).toBeCloseTo(expected.y, 3);
    expect(actual.width).toBeCloseTo(expected.width, 3);
    expect(actual.height).toBeCloseTo(expected.height, 3);
}

describe("freeArea", () => {
    it("with insets, the post-import fit shows the whole story centred in the free rectangle", async () => {
        const client = mountClient(
            {
                freeArea: insetsArea(() => ({
                    top: 100,
                    right: 500,
                    bottom: 50,
                    left: 20,
                })),
            },
            { width: 1000, height: 800 },
        );

        await client.modeler.importText(buyingACinemaTicket);

        const box = storyOnScreen(client);
        const free = { left: 20, top: 100, right: 500, bottom: 750 };
        expectCentredInside(box, free);
        // Scaled down to the free width: the story touches both its sides.
        expect(box.left).toBeCloseTo(free.left, 0);
        expect(box.right).toBeCloseTo(free.right, 0);
    });

    it("fits into the size the container has once the host has read its insets", async () => {
        const client: Mounted = mountClient(
            {
                freeArea: insetsArea(() => {
                    client.host.style.width = "400px";
                    return { top: 0, right: 0, bottom: 0, left: 0 };
                }),
            },
            { width: 1000, height: 800 },
        );

        await client.modeler.importText(buyingACinemaTicket);

        expectCentredInside(storyOnScreen(client), {
            left: 0,
            top: 0,
            right: 400,
            bottom: 800,
        });
    });

    it("reads the insets each time the fit runs", async () => {
        let insets = { top: 0, right: 0, bottom: 0, left: 0 };
        const client = mountClient(
            { freeArea: insetsArea(() => insets) },
            { width: 1000, height: 800 },
        );
        await client.modeler.importText(buyingACinemaTicket);

        insets = { top: 0, right: 0, bottom: 300, left: 400 };
        await client.modeler.importText(buyingACinemaTicket);

        expectCentredInside(storyOnScreen(client), {
            left: 400,
            top: 0,
            right: 1000,
            bottom: 500,
        });
    });

    it("reads the container's size when the fit runs", async () => {
        const client = mountClient(
            {
                freeArea: insetsArea(() => ({
                    top: 0,
                    right: 0,
                    bottom: 0,
                    left: 200,
                })),
            },
            { width: 1000, height: 800 },
        );
        await client.modeler.importText(buyingACinemaTicket);

        client.host.parentElement!.style.width = "700px";
        client.host.parentElement!.style.height = "500px";
        await client.modeler.importText(buyingACinemaTicket);

        expectCentredInside(storyOnScreen(client), {
            left: 200,
            top: 0,
            right: 700,
            bottom: 500,
        });
    });

    it("in a hidden container, fits once it is shown, with the insets read then", async () => {
        let insets = { top: 0, right: 0, bottom: 0, left: 0 };
        const client = mountClient(
            { freeArea: insetsArea(() => insets) },
            { width: 1000, height: 800 },
        );
        const wrapper = client.host.parentElement!;
        wrapper.style.display = "none";

        await client.modeler.importText(buyingACinemaTicket);
        insets = { top: 0, right: 0, bottom: 300, left: 400 };
        wrapper.style.display = "";

        await vi.waitFor(() =>
            expectCentredInside(storyOnScreen(client), {
                left: 400,
                top: 0,
                right: 1000,
                bottom: 500,
            }),
        );
    });

    it("given only a center, fits as without the option", async () => {
        const withoutOption = await viewStateWith({});

        const withCenter = await viewStateWith({
            freeArea: { center: () => ({ x: 400, y: 300 }) },
        });

        expect(withCenter).toEqual(withoutOption);
    });

    it("with zero insets, fits as without the option", async () => {
        const withoutOption = await viewStateWith({});

        const withZeroInsets = await viewStateWith({
            freeArea: insetsArea(() => ({
                top: 0,
                right: 0,
                bottom: 0,
                left: 0,
            })),
        });

        expectSameView(withZeroInsets, withoutOption);
    });

    it.each([
        ["negative", { top: -50, right: -10, bottom: -1, left: -300 }],
        [
            "not numbers",
            {
                top: Number.NaN,
                right: Number.NaN,
                bottom: Number.NaN,
                left: Number.NaN,
            },
        ],
        [
            "wider than the container",
            { top: 0, right: 600, bottom: 0, left: 500 },
        ],
        [
            "taller than the container",
            { top: 0, right: 0, bottom: 801, left: 0 },
        ],
    ])(
        "with insets that are %s, fits into the whole container",
        async (_case, insets) => {
            const withoutOption = await viewStateWith({});

            const withInsets = await viewStateWith({
                freeArea: insetsArea(() => insets),
            });

            expectSameView(withInsets, withoutOption);
        },
    );

    it("without fitOnImport, leaves the view to the host whatever the insets", async () => {
        const client = mountClient(
            {
                fitOnImport: false,
                freeArea: insetsArea(() => ({
                    top: 100,
                    right: 500,
                    bottom: 50,
                    left: 20,
                })),
            },
            { width: 1000, height: 800 },
        );
        const before = client.modeler.getViewState();

        await client.modeler.importText(buyingACinemaTicket);

        expect(client.modeler.getViewState()).toEqual(before);
    });
});

describe("the post-import fit in a container that lost its size", () => {
    const FREE_AREA = insetsArea(() => ({
        top: 10,
        right: 10,
        bottom: 10,
        left: 10,
    }));

    it.each([
        ["hidden, without a free area", "none", 600, {}],
        ["hidden, with a free area", "none", 600, { freeArea: FREE_AREA }],
        ["with width but no height", "block", 0, {}],
        [
            "with width but no height, with a free area",
            "block",
            0,
            { freeArea: FREE_AREA },
        ],
    ] as [string, string, number, CollaborativeClientOptions][])(
        "%s: the import resolves and the story is imported",
        async (_case, display, height, options) => {
            const client = mountClient(options);
            await client.modeler.importText(filingAnInvoice);
            // The host reads the view while the container still has a size.
            client.modeler.getViewState();
            const wrapper = client.host.parentElement!;
            wrapper.style.display = display;
            wrapper.style.height = `${height}px`;

            await expect(
                client.modeler.importText(buyingACinemaTicket),
            ).resolves.toEqual({ warnings: [] });

            expect(elementIds(client)).toEqual([
                "connection_2001",
                "connection_2002",
                "connection_2003",
                "shape_1001",
                "shape_1002",
                "shape_1003",
                "shape_1004",
                "shape_1005",
            ]);
        },
    );
});
