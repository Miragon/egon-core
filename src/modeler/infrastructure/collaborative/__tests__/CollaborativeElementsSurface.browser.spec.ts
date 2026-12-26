import { attachedHost } from "@miragon/modeler-api/conformance";
import type { ModuleDeclaration } from "didi";
import type EventBus from "diagram-js/lib/core/EventBus";
import type EditorActions from "diagram-js/lib/features/editor-actions/EditorActions";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
    createCollaborativeModeler,
    type CollaborativeClientWithExtensions,
} from "../createCollaborativeModeler";
import buyingACinemaTicket from "./fixtures/buying-a-cinema-ticket.egn?raw";
import filingAnInvoice from "./fixtures/filing-an-invoice.egn?raw";

/**
 * Browser tier: each import draws the story on a real canvas, and the
 * content bounds are measured from what it draws (ADR TST-2). The client
 * mounts through its production factory into a sized host, as a contract
 * host mounts it; the conformance kit covers the contract's elements cases,
 * this spec what an import does to the elements surface (ADR ARC-8).
 */

const mounted: {
    client: CollaborativeClientWithExtensions;
    host: HTMLElement;
}[] = [];

function mountClient(
    additionalModules: ModuleDeclaration[] = [],
): CollaborativeClientWithExtensions {
    const client = createCollaborativeModeler({ additionalModules });
    const host = attachedHost();
    client.attachTo(host);
    mounted.push({ client, host });
    return client;
}

afterEach(() => {
    mounted.splice(0).forEach(({ client, host }) => {
        client.destroy();
        host.parentElement?.remove();
    });
});

/**
 * Makes drawing the ids of `failingIds` fail in the first editor session, the
 * live one: the rehearsal draws in a candidate session and passes, so the
 * import fails only once it is applied in place, after the clear (ADR ARC-8).
 */
function failInTheLiveSession(failingIds: string[]): ModuleDeclaration {
    let liveSessionSeen = false;
    function failOnShapeAdded(eventBus: EventBus): void {
        const live = !liveSessionSeen;
        liveSessionSeen = true;
        eventBus.on("shape.added", (event: { element: { id: string } }) => {
            if (live && failingIds.includes(event.element.id)) {
                throw new Error(`injected live failure at ${event.element.id}`);
            }
        });
    }
    failOnShapeAdded.$inject = ["eventBus"];
    return { __init__: [failOnShapeAdded] };
}

/** Hands out the editor actions of the first editor session, the live one. */
function captureEditorActions(): {
    module: ModuleDeclaration;
    trigger(action: string): void;
} {
    let live: EditorActions | undefined;
    function capture(editorActions: EditorActions): void {
        live ??= editorActions;
    }
    capture.$inject = ["editorActions"];
    return {
        module: { __init__: [capture] },
        trigger: (action) => live!.trigger(action, {}),
    };
}

/** Parses, but two elements share one id, so the rehearsal rejects it. */
const DUPLICATE_ID_TEXT =
    '{"domainStory":{"businessObjects":[{"id":"shape_1","type":"domainStory:actorPerson","x":0,"y":0},{"id":"shape_1","type":"domainStory:actorPerson","x":9,"y":9}],"title":"","description":"","version":"4.0.0"}}';

/** The invoice story with its clerk moved below every other element. */
function withClerkBelowTheInvoice(text: string): string {
    const document = JSON.parse(text);
    document.domainStory.businessObjects.find(
        (element: { id: string }) => element.id === "shape_3001",
    ).y = 300;
    return JSON.stringify(document);
}

/** The ids of the invoice story, in the order its import drew them. */
const INVOICE_ELEMENTS = [
    { id: "shape_3001", name: "Clerk" },
    { id: "shape_3002", name: "Invoice" },
    { id: "connection_4001", name: "files" },
];

describe("the elements surface of a collaborative client", () => {
    it("lists the groups first, then the actors, work objects and annotations, and then the activities and annotation links, with their labels and an annotation's text as names", async () => {
        const client = mountClient();

        await client.importText(buyingACinemaTicket);

        expect(client.elements.list()).toEqual([
            { id: "shape_1005", name: "Box office" },
            { id: "shape_1001", name: "Moviegoer" },
            { id: "shape_1002", name: "Cashier" },
            { id: "shape_1003", name: "Ticket" },
            { id: "shape_1004", name: "Pays by card" },
            { id: "connection_2001", name: "buys a ticket from" },
            { id: "connection_2002", name: "hands over" },
            { id: "connection_2003" },
        ]);
    });

    it("stays the same object across an import, and then lists the imported story", async () => {
        const client = mountClient();
        await client.importText(buyingACinemaTicket);
        const elements = client.elements;

        await client.importText(filingAnInvoice);

        expect(client.elements).toBe(elements);
        expect(elements.list()).toEqual(INVOICE_ELEMENTS);
    });

    it("reports the selection an import empties once, before the import settles, and the listener reads the imported elements", async () => {
        const client = mountClient();
        await client.importText(buyingACinemaTicket);
        client.elements.reveal("shape_1001");
        const deliveries: { ids: string[]; listed: unknown[] }[] = [];
        client.elements.onSelection((ids) =>
            deliveries.push({ ids, listed: client.elements.list() }),
        );

        const importing = client.importText(filingAnInvoice);
        const deliveredBeforeTheImportSettled = deliveries.length;
        await importing;

        expect(deliveredBeforeTheImportSettled).toBe(1);
        expect(deliveries).toEqual([{ ids: [], listed: INVOICE_ELEMENTS }]);
        expect(client.elements.selection()).toEqual([]);
    });

    it("reports nothing for an import into an empty selection", async () => {
        const client = mountClient();
        await client.importText(buyingACinemaTicket);
        const deliveries: string[][] = [];
        client.elements.onSelection((ids) => deliveries.push(ids));

        await client.importText(filingAnInvoice);

        expect(deliveries).toEqual([]);
    });

    it.each(["removeSelection", "cut"])(
        "reports the selection once, as empty, when the user removes every selected element with %s",
        async (removal) => {
            const editorActions = captureEditorActions();
            const client = mountClient([editorActions.module]);
            await client.importText(buyingACinemaTicket);
            editorActions.trigger("selectElements");
            expect(client.elements.selection()).toHaveLength(8);
            const deliveries: string[][] = [];
            client.elements.onSelection((ids) => deliveries.push(ids));

            editorActions.trigger(removal);

            expect(client.elements.list()).toEqual([]);
            expect(deliveries).toEqual([[]]);
            expect(client.elements.selection()).toEqual([]);
        },
    );

    it.each([
        { rejectedBy: "the parser", text: "{" },
        { rejectedBy: "the rehearsal", text: DUPLICATE_ID_TEXT },
    ])(
        "reports nothing for an import that $rejectedBy rejects, which keeps the elements and the selection",
        async ({ text }) => {
            const client = mountClient();
            await client.importText(filingAnInvoice);
            client.elements.reveal("shape_3002");
            const deliveries: string[][] = [];
            client.elements.onSelection((ids) => deliveries.push(ids));

            await expect(client.importText(text)).rejects.toThrow();

            expect(deliveries).toEqual([]);
            expect(client.elements.list()).toEqual(INVOICE_ELEMENTS);
            expect(client.elements.selection()).toEqual(["shape_3002"]);
        },
    );

    it("reports the emptied selection once for an import rejected after the clear, and lists the previous story again", async () => {
        const client = mountClient([failInTheLiveSession(["shape_1005"])]);
        await client.importText(filingAnInvoice);
        client.elements.reveal("shape_3002");
        const deliveries: { ids: string[]; listed: unknown[] }[] = [];
        client.elements.onSelection((ids) =>
            deliveries.push({ ids, listed: client.elements.list() }),
        );
        const consoleError = vi
            .spyOn(console, "error")
            .mockImplementation(() => {});

        try {
            await expect(
                client.importText(buyingACinemaTicket),
            ).rejects.toThrow("injected live failure at shape_1005");
        } finally {
            consoleError.mockRestore();
        }

        expect(deliveries).toEqual([{ ids: [], listed: INVOICE_ELEMENTS }]);
        expect(client.elements.list()).toEqual(INVOICE_ELEMENTS);
        expect(client.elements.selection()).toEqual([]);
    });
});

describe("the content bounds of a collaborative client", () => {
    it("are unknown before the first import", () => {
        expect(mountClient().contentBounds()).toBeUndefined();
    });

    it("cover an actor's label below its icon", async () => {
        const client = mountClient();
        await client.importText(withClerkBelowTheInvoice(filingAnInvoice));

        const content = client.contentBounds()!;

        // The clerk's icon spans y 300 to 375, below everything else; only
        // its label, drawn under the icon, reaches further down.
        expect(client.elements.bounds("shape_3001")).toEqual({
            x: 200,
            y: 300,
            width: 75,
            height: 75,
        });
        expect(content.y + content.height).toBeGreaterThan(375);
    });
});
