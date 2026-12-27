import "diagram-js/assets/diagram-js.css";
import "../../../../styles.scss";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ModuleDeclaration } from "didi";
import type CommandStack from "diagram-js/lib/command/CommandStack";
import type Clipboard from "diagram-js/lib/features/clipboard/Clipboard";
import type ContextPad from "diagram-js/lib/features/context-pad/ContextPad";
import type Palette from "diagram-js/lib/features/palette/Palette";

import {
    centreOf,
    clickOn,
    pressOn,
    primaryModifier,
} from "../../../../__tests__/helpers/pointer";
import { createCollaborativeViewer } from "../createCollaborativeModeler";
import buyingACinemaTicket from "./fixtures/buying-a-cinema-ticket.egn?raw";
import filingAnInvoice from "./fixtures/filing-an-invoice.egn?raw";
import { MountedClient } from "./mountedClient";

/**
 * The read-only viewer of the collaborative entry, beyond what the
 * conformance kit asks of one (ADR API-4): what of the editor it does not
 * show, and what its user can still do. Browser tier (ADR TST-2): both are
 * read from a real canvas that each import draws.
 */

const CLERK = "shape_3001";

let on: MountedClient;

async function open(additionalModules: ModuleDeclaration[] = []) {
    on?.unmount();
    on = new MountedClient(
        { additionalModules },
        createCollaborativeViewer,
    ).mount();
    await on.client.importText(filingAnInvoice);
}

beforeEach(() => open());

afterEach(() => on.unmount());

function editingChrome(): Element[] {
    return [
        ...document.querySelectorAll(
            ".djs-palette, .djs-context-pad-parent, .djs-context-pad," +
                " .djs-resizer, .djs-bendpoints, .djs-direct-editing-parent," +
                " [data-numbering-popup], .djs-popup",
        ),
    ];
}

describe("the viewer has none of the editor's chrome in the page", () => {
    it("after an import, with an element selected and double-clicked", () => {
        clickOn(on.hitOf(CLERK));
        on.hitOf(CLERK).dispatchEvent(
            new MouseEvent("dblclick", { bubbles: true, cancelable: true }),
        );

        expect(on.selectedIds()).toEqual([CLERK]);
        expect(editingChrome()).toEqual([]);
        expect(
            on.canvas.getContainer().classList.contains("djs-palette-shown"),
        ).toBe(false);
    });

    it("also when a host's module adds palette and context pad entries", async () => {
        const entries = { "host-stamp": { action: { click: vi.fn() } } };
        const addEntries = Object.assign(
            (palette: Palette, contextPad: ContextPad) => {
                palette.registerProvider({
                    getPaletteEntries: () => entries,
                } as never);
                contextPad.registerProvider({
                    getContextPadEntries: () => entries,
                } as never);
            },
            { $inject: ["palette", "contextPad"] },
        );
        await open([{ __init__: [addEntries] }]);

        on.select(CLERK);

        expect(editingChrome()).toEqual([]);
        expect(document.querySelector('[data-action="host-stamp"]')).toBeNull();
    });

    it("in the session an import swaps in", async () => {
        const live = on.get("eventBus");
        // Only a running command makes an import swap, and the lock refuses
        // every one, so the spec marks one as running itself.
        const { _currentExecution } = on.get<CommandStack>(
            "commandStack",
        ) as never as { _currentExecution: { actions: unknown[] } };
        _currentExecution.actions.push({});

        await on.client.importText(buyingACinemaTicket);
        on.select("shape_1001");

        expect(on.get("eventBus")).not.toBe(live);
        expect(editingChrome()).toEqual([]);
    });
});

describe("what the user can do in the viewer", () => {
    it("selects all, copies, zooms, pans and arms the lasso by key", () => {
        on.pressKey({ key: "a", code: "KeyA", ...primaryModifier() });
        expect(on.selectedIds()).toHaveLength(3);
        on.pressKey({ key: "c", code: "KeyC", ...primaryModifier() });
        expect(on.get<Clipboard>("clipboard").isEmpty()).toBe(false);

        const fitted = JSON.stringify(on.client.getViewState());
        on.pressKey({ key: "-", code: "Minus", ...primaryModifier() });
        const zoomed = JSON.stringify(on.client.getViewState());
        expect(zoomed).not.toBe(fitted);
        on.pressKey({
            key: "ArrowLeft",
            code: "ArrowLeft",
            ...primaryModifier(),
        });
        expect(JSON.stringify(on.client.getViewState())).not.toBe(zoomed);

        on.pressKey({ key: "l", code: "KeyL" });
        const canvas = on.canvas.getContainer().getBoundingClientRect();
        const from = { clientX: canvas.left + 2, clientY: canvas.top + 2 };
        const pointer = pressOn(on.emptyCanvas(), from);
        const { right, bottom } = on.hitOf(CLERK).getBoundingClientRect();
        pointer.moveTo({ clientX: right, clientY: bottom });
        pointer.moveTo({ clientX: right + 5, clientY: bottom + 5 });
        pointer.release();
        expect(on.selectedIds()).toEqual([CLERK]);
    });

    it("pans by dragging anywhere, and changes and reports nothing", () => {
        const reports: unknown[] = [];
        on.client.interaction.onChange((active) => reports.push(active));
        on.client.onContentChanged(() => reports.push("content"));
        const before = JSON.stringify(on.client.getViewState());

        const at = centreOf(on.hitOf(CLERK));
        const pointer = pressOn(on.hitOf(CLERK));
        pointer.moveTo({ clientX: at.clientX + 60, clientY: at.clientY });
        pointer.release();
        on.select(CLERK);
        on.pressKey({ key: "Delete", code: "Delete" });

        expect(JSON.stringify(on.client.getViewState())).not.toBe(before);
        expect(on.client.exportText()).toBe(filingAnInvoice);
        expect(reports).toEqual([]);
    });
});
