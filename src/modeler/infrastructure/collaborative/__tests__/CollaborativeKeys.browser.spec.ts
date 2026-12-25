import type { CollaborativeModeler } from "@miragon/modeler-api";
import { attachedHost } from "@miragon/modeler-api/conformance";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Injector, ModuleDeclaration } from "didi";
import type CommandStack from "diagram-js/lib/command/CommandStack";
import type EventBus from "diagram-js/lib/core/EventBus";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type Canvas from "diagram-js/lib/core/Canvas";
import type Clipboard from "diagram-js/lib/features/clipboard/Clipboard";
import type CopyPaste from "diagram-js/lib/features/copy-paste/CopyPaste";
import type Modeling from "diagram-js/lib/features/modeling/Modeling";
import type Selection from "diagram-js/lib/features/selection/Selection";
import type {
    Element as CanvasElement,
    Shape,
} from "diagram-js/lib/model/Types";

import { primaryModifier } from "../../../../__tests__/helpers/pointer";
import { createCollaborativeModeler } from "../createCollaborativeModeler";
import buyingACinemaTicket from "./fixtures/buying-a-cinema-ticket.egn?raw";
import filingAnInvoice from "./fixtures/filing-an-invoice.egn?raw";

/**
 * The canvas a collaborative host found once stays the canvas after every
 * import (ADR ARC-8): it keeps its focus and its keys, and keys on a host
 * control next to it reach the page untouched. Browser tier (ADR TST-2): the
 * keys act on a real canvas that each import draws. The client mounts
 * through its production factory, as a contract host mounts it.
 */

interface Mounted {
    readonly modeler: CollaborativeModeler;
    readonly host: HTMLElement;
    /** The injectors of the editor sessions that are not destroyed. */
    readonly sessions: Injector[];
}

const mounted: Mounted[] = [];

function mountClient(extensionModules: ModuleDeclaration[] = []): Mounted {
    const sessions: Injector[] = [];
    function recordSession(injector: Injector, eventBus: EventBus): void {
        sessions.push(injector);
        eventBus.on("diagram.destroy", () => {
            sessions.splice(sessions.indexOf(injector), 1);
        });
    }
    recordSession.$inject = ["injector", "eventBus"];
    const modeler = createCollaborativeModeler({
        additionalModules: [{ __init__: [recordSession] }, ...extensionModules],
    });
    const host = attachedHost(800, 600);
    modeler.attachTo(host);
    const entry = { modeler, host, sessions };
    mounted.push(entry);
    return entry;
}

afterEach(() => {
    vi.unstubAllGlobals();
    mounted.splice(0).forEach(({ modeler, host }) => {
        modeler.destroy();
        host.parentElement?.remove();
    });
});

/** Between imports only the live session is left undestroyed. */
function liveSession(client: Mounted): Injector {
    expect(client.sessions).toHaveLength(1);
    return client.sessions[0]!;
}

function canvasElement(client: Mounted): SVGSVGElement {
    return client.host.querySelector<SVGSVGElement>(".djs-container > svg")!;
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

function elementIds(client: Mounted): string[] {
    return JSON.parse(client.modeler.exportText())
        .domainStory.businessObjects.map(
            (element: { id: string }) => element.id,
        )
        .sort();
}

function select(client: Mounted, id: string): void {
    const session = liveSession(client);
    const element = session.get<ElementRegistry>("elementRegistry").get(id);
    session.get<Selection>("selection").select(element as CanvasElement);
}

/** Copies the element with the key a user presses on the focused canvas. */
function copyOnTheCanvas(client: Mounted, id: string): void {
    select(client, id);
    const svg = canvasElement(client);
    svg.focus();
    press(svg, { key: "c", code: "KeyC", ...primaryModifier() });
    expect(liveSession(client).get<Clipboard>("clipboard").isEmpty()).toBe(
        false,
    );
}

function countContentChanges(client: Mounted): { count: number } {
    const counter = { count: 0 };
    client.modeler.onContentChanged(() => {
        counter.count += 1;
    });
    return counter;
}

/**
 * An extension module whose `diagram.clear` listener returns a value once
 * `stops.always` is set, as an arrow that forwards a call does.
 */
function clearStopper(): {
    module: ModuleDeclaration;
    stops: { always: boolean };
} {
    const stops = { always: false };
    function stopClear(eventBus: EventBus): void {
        eventBus.on("diagram.clear", () => (stops.always ? {} : undefined));
    }
    stopClear.$inject = ["eventBus"];
    return { module: { __init__: [stopClear] }, stops };
}

const KEYS_ON_A_HOST_CONTROL: readonly KeyboardEventInit[] = [
    { key: "Backspace", code: "Backspace" },
    { key: "Delete", code: "Delete" },
    { key: "z", code: "KeyZ", ctrlKey: true },
    { key: "a", code: "KeyA", ctrlKey: true },
    { key: "s", code: "KeyS" },
    { key: "Escape", code: "Escape" },
];

describe("the canvas of a collaborative client across an import", () => {
    it("stays the same element in the document and keeps the focus", async () => {
        const client = mountClient();
        await client.modeler.importText(filingAnInvoice);
        const svg = canvasElement(client);
        svg.focus();

        await client.modeler.importText(buyingACinemaTicket);

        expect(canvasElement(client)).toBe(svg);
        expect(svg.isConnected).toBe(true);
        expect(document.activeElement).toBe(svg);
    });

    it("leaves no change event and nothing to undo or redo after an import over history", async () => {
        const client = mountClient();
        await client.modeler.importText(filingAnInvoice);
        const session = liveSession(client);
        const shape = session
            .get<ElementRegistry>("elementRegistry")
            .get("shape_3001") as Shape;
        session.get<Modeling>("modeling").moveShape(shape, { x: 20, y: 0 });
        session.get<Modeling>("modeling").moveShape(shape, { x: 20, y: 0 });
        session.get<CommandStack>("commandStack").undo();
        const contentChanges = countContentChanges(client);

        await client.modeler.importText(buyingACinemaTicket);

        const commandStack =
            liveSession(client).get<CommandStack>("commandStack");
        expect(contentChanges.count).toBe(0);
        expect(commandStack.canUndo()).toBe(false);
        expect(commandStack.canRedo()).toBe(false);
    });

    it("removes the selected element on Delete pressed on the canvas captured before the import", async () => {
        const client = mountClient();
        await client.modeler.importText(buyingACinemaTicket);
        const svg = canvasElement(client);

        await client.modeler.importText(filingAnInvoice);
        select(client, "shape_3002");
        svg.focus();
        press(svg, { key: "Delete", code: "Delete" });

        expect(elementIds(client)).not.toContain("shape_3002");
        expect(elementIds(client)).toContain("shape_3001");
    });

    it("shows only the imported story after the user copied an element", async () => {
        const client = mountClient();
        await client.modeler.importText(filingAnInvoice);
        copyOnTheCanvas(client, "shape_3001");

        await client.modeler.importText(buyingACinemaTicket);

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
    });

    it("shows the story once when the user copied an element and the same story is imported again", async () => {
        const client = mountClient();
        await client.modeler.importText(filingAnInvoice);
        copyOnTheCanvas(client, "shape_3001");

        await expect(
            client.modeler.importText(filingAnInvoice),
        ).resolves.toEqual({ warnings: [] });

        expect(elementIds(client)).toEqual([
            "connection_4001",
            "shape_3001",
            "shape_3002",
        ]);
    });

    it("shows only the imported story when an extension module stops the clear, and reports the stop", async () => {
        const reported = vi.fn();
        vi.stubGlobal("reportError", reported);
        const stopper = clearStopper();
        const client = mountClient([stopper.module]);
        await client.modeler.importText(filingAnInvoice);
        const svg = canvasElement(client);
        stopper.stops.always = true;

        await expect(
            client.modeler.importText(buyingACinemaTicket),
        ).resolves.toEqual({ warnings: [] });

        expect(client.modeler.exportText()).toBe(buyingACinemaTicket);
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
        expect(canvasElement(client)).toBe(svg);
        expect(reported).toHaveBeenCalledWith(
            expect.objectContaining({
                message: expect.stringContaining(
                    "An extension module stopped diagram.clear:",
                ),
            }),
        );
    });

    it.each([
        ["a button", () => document.createElement("button")],
        ["an input", () => document.createElement("input")],
        ["a textarea", () => document.createElement("textarea")],
        [
            "a contenteditable",
            () => {
                const editable = document.createElement("div");
                editable.contentEditable = "true";
                return editable;
            },
        ],
    ])(
        "lets keys on %s next to the canvas reach the page unprevented and leaves the story alone",
        async (_name, createControl) => {
            const client = mountClient();
            await client.modeler.importText(buyingACinemaTicket);
            const svg = canvasElement(client);
            await client.modeler.importText(filingAnInvoice);
            select(client, "shape_3002");
            const control = createControl();
            svg.parentElement!.appendChild(control);
            control.focus();
            const before = client.modeler.exportText();
            const contentChanges = countContentChanges(client);
            const reachedThePage: KeyboardEvent[] = [];
            const recordKey = (event: KeyboardEvent) =>
                reachedThePage.push(event);
            window.addEventListener("keydown", recordKey);

            let pressed: KeyboardEvent[];
            try {
                pressed = KEYS_ON_A_HOST_CONTROL.map((init) =>
                    press(control, init),
                );
            } finally {
                window.removeEventListener("keydown", recordKey);
                control.remove();
            }

            expect(reachedThePage).toEqual(pressed);
            expect(pressed.map((event) => event.defaultPrevented)).toEqual(
                KEYS_ON_A_HOST_CONTROL.map(() => false),
            );
            expect(client.modeler.exportText()).toBe(before);
            expect(contentChanges.count).toBe(0);
        },
    );
});

/** Pastes onto the canvas at a point, as a drop of the paste does. */
function paste(client: Mounted): void {
    const session = liveSession(client);
    session.get<CopyPaste>("copyPaste").paste({
        element: session.get<Canvas>("canvas").getRootElement(),
        point: { x: 600, y: 450 },
    } as never);
}

function actorNames(client: Mounted): string[] {
    return JSON.parse(client.modeler.exportText())
        .domainStory.businessObjects.filter(
            (element: { type: string }) =>
                element.type === "domainStory:actorPerson",
        )
        .map((element: { name: string }) => element.name)
        .sort();
}

/** The invoice story with an icon set that has no artwork for its actor. */
function withoutTheActorsArtwork(text: string): string {
    const document = JSON.parse(text);
    delete document.iconSet.actors.Person;
    return JSON.stringify(document, null, 2);
}

describe("what the user copied, across an import of the collaborative client", () => {
    it("pastes after the host imports the same text again, as a host's undo does", async () => {
        const client = mountClient();
        await client.modeler.importText(filingAnInvoice);
        copyOnTheCanvas(client, "shape_3001");
        await client.modeler.importText(filingAnInvoice);
        const contentChanges = countContentChanges(client);

        paste(client);

        expect(actorNames(client)).toEqual(["Clerk", "Clerk"]);
        expect(contentChanges.count).toBe(1);
    });

    it("pastes nothing into a story without artwork for the copied actor's icon, and fires no change", async () => {
        const client = mountClient();
        await client.modeler.importText(filingAnInvoice);
        copyOnTheCanvas(client, "shape_3001");
        const imported = withoutTheActorsArtwork(filingAnInvoice);
        await client.modeler.importText(imported);
        const exported = client.modeler.exportText();
        const contentChanges = countContentChanges(client);

        paste(client);

        expect(client.modeler.exportText()).toBe(exported);
        expect(contentChanges.count).toBe(0);
        expect(liveSession(client).get<Clipboard>("clipboard").isEmpty()).toBe(
            false,
        );
    });
});
