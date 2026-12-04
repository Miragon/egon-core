import type { CollaborativeModeler } from "@miragon/modeler-api";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
    createCollaborativeModeler,
    type CollaborativeClientOptions,
} from "../createCollaborativeModeler";
import buyingACinemaTicket from "./fixtures/buying-a-cinema-ticket.egn?raw";
import filingAnInvoice from "./fixtures/filing-an-invoice.egn?raw";

/**
 * A collaborative host re-imports into panels the user does not see: a
 * hidden tab, a collapsed split view, a panel mounted before it is shown.
 * The facade's own paths, the fit after an import and the view state, must
 * leave a view that is shown correctly once the panel has a size again.
 *
 * Browser tier (ADR TST-2): each import draws the story on a real canvas,
 * and the outcomes are viewbox maths over real layout.
 */

interface ViewState {
    x: number;
    y: number;
    width: number;
    height: number;
}

const HOST_VIEW: ViewState = { x: 50, y: 40, width: 400, height: 300 };

const mounted: { modeler: CollaborativeModeler; host: HTMLElement }[] = [];

/** An 800 × 600 host in the document, hidden with `display: none` if asked. */
function mountClient(
    options: CollaborativeClientOptions & { hidden?: boolean } = {},
): { modeler: CollaborativeModeler; host: HTMLElement } {
    const host = document.createElement("div");
    Object.assign(host.style, { width: "800px", height: "600px" });
    if (options.hidden) host.style.display = "none";
    document.body.appendChild(host);
    const modeler = createCollaborativeModeler(options);
    modeler.attachTo(host);
    const client = { modeler, host };
    mounted.push(client);
    return client;
}

function viewOf(modeler: CollaborativeModeler): ViewState {
    return modeler.getViewState() as ViewState;
}

function expectShowable(view: ViewState): void {
    expect(Number.isFinite(view.x)).toBe(true);
    expect(Number.isFinite(view.y)).toBe(true);
    expect(view.width).toBeGreaterThan(0);
    expect(view.height).toBeGreaterThan(0);
}

/** The transform the canvas draws the story with, as the user sees it. */
function drawnTransform(host: HTMLElement): string | null {
    return (
        host.querySelector("svg g.viewport")?.getAttribute("transform") ?? null
    );
}

afterEach(() => {
    mounted.splice(0).forEach(({ modeler, host }) => {
        modeler.destroy();
        host.remove();
    });
});

describe("a collaborative client in a hidden host", () => {
    it("fits an import into a hidden host once the host is shown, as it fits one into a shown host", async () => {
        const shown = mountClient();
        await shown.modeler.importText(buyingACinemaTicket);
        const hidden = mountClient({ hidden: true });

        await expect(
            hidden.modeler.importText(buyingACinemaTicket),
        ).resolves.toEqual({ warnings: [] });
        expectShowable(viewOf(hidden.modeler));
        hidden.host.style.display = "";

        await vi.waitFor(() =>
            expect(drawnTransform(hidden.host)).toBe(
                drawnTransform(shown.host),
            ),
        );
        expect(viewOf(hidden.modeler)).toEqual(viewOf(shown.modeler));
    });

    it("keeps the host's view across a re-import into the hidden panel", async () => {
        const { modeler, host } = mountClient({ fitOnImport: false });
        await modeler.importText(buyingACinemaTicket);
        modeler.setViewState(HOST_VIEW);
        const transformAtHostView = drawnTransform(host);

        host.style.display = "none";
        await modeler.importText(filingAnInvoice);

        expect(viewOf(modeler)).toEqual(HOST_VIEW);
        host.style.display = "";
        await vi.waitFor(() =>
            expect(drawnTransform(host)).toBe(transformAtHostView),
        );
        expect(viewOf(modeler)).toEqual(HOST_VIEW);
    });

    it("shows a view state set while hidden once the host is shown, instead of a fit still waiting", async () => {
        const reference = mountClient({ fitOnImport: false });
        await reference.modeler.importText(filingAnInvoice);
        reference.modeler.setViewState(HOST_VIEW);
        const { modeler, host } = mountClient({ hidden: true });

        await modeler.importText(filingAnInvoice);
        modeler.setViewState(HOST_VIEW);

        expect(viewOf(modeler)).toEqual(HOST_VIEW);
        host.style.display = "";
        await vi.waitFor(() =>
            expect(drawnTransform(host)).toBe(drawnTransform(reference.host)),
        );
        expect(viewOf(modeler)).toEqual(HOST_VIEW);
    });
});
