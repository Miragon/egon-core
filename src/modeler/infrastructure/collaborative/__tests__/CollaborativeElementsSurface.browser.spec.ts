import { attachedHost } from "@miragon/modeler-api/conformance";
import { afterEach, describe, expect, it } from "vitest";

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

function mountClient(): CollaborativeClientWithExtensions {
    const client = createCollaborativeModeler();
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

/** The ids of the invoice story, in the order its import drew them. */
const INVOICE_ELEMENTS = [
    { id: "shape_3001", name: "Clerk" },
    { id: "shape_3002", name: "Invoice" },
    { id: "connection_4001", name: "files" },
];

describe("the elements surface of a collaborative client", () => {
    it("lists the groups first, then the other shapes and then the connections, with their labels and an annotation's text as names", async () => {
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

    it("reports nothing for a rejected import, which keeps the elements and the selection", async () => {
        const client = mountClient();
        await client.importText(filingAnInvoice);
        client.elements.reveal("shape_3002");
        const deliveries: string[][] = [];
        client.elements.onSelection((ids) => deliveries.push(ids));

        await expect(client.importText("{")).rejects.toThrow();

        expect(deliveries).toEqual([]);
        expect(client.elements.list()).toEqual(INVOICE_ELEMENTS);
        expect(client.elements.selection()).toEqual(["shape_3002"]);
    });
});

describe("the content bounds of a collaborative client", () => {
    it("are unknown before the first import", () => {
        expect(mountClient().contentBounds()).toBeUndefined();
    });

    it("cover an actor's label below its icon", async () => {
        const client = mountClient();
        await client.importText(filingAnInvoice);

        const content = client.contentBounds()!;

        // The clerk's icon spans y 150 to 225; its label is drawn below.
        expect(client.elements.bounds("shape_3001")).toEqual({
            x: 200,
            y: 150,
            width: 75,
            height: 75,
        });
        expect(content.y + content.height).toBeGreaterThan(225);
    });
});
