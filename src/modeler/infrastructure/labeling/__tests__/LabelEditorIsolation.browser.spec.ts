import "diagram-js/assets/diagram-js.css";
import "../../../../styles.scss";

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Element } from "diagram-js/lib/model/Types";
import type DirectEditing from "diagram-js-direct-editing/lib/DirectEditing";

import {
    createTestModeler,
    type TestModeler,
} from "../../../../__tests__/helpers/createTestModeler";
import { addWorkObject } from "../../../../__tests__/helpers/storyBuilder";

/**
 * Two clients on one page (ADR ARC-5): a label editor finds its editing box
 * and its suggestion list under its own canvas container, never in the other
 * client (ADR ARC-9).
 *
 * While the page has the focus, a label editor that opens takes it from an
 * open one, which closes. While the page has none, for example while the
 * user works in another window and a host reopens a label editor around a
 * view change, the label editors of both clients stay open, and a lookup on
 * the global document finds the other client's as readily as its own. So
 * each spec starts with the focus outside the page, and opens the editors
 * and types into them without a user event, which would focus the page.
 *
 * Browser tier (ADR TST-2): the label editor opens on elements drawn with
 * `canvas.addShape`, and its suggestions come from labels set through the
 * label command.
 */

/** Puts the focus into the runner's frame around this page. */
function moveFocusOutOfThePage() {
    const outer = window.parent.document;
    const elsewhere = outer.createElement("button");
    outer.body.appendChild(elsewhere);
    elsewhere.focus();
    elsewhere.remove();
}

function editingBox(modeler: TestModeler): HTMLElement | null {
    return modeler.container.querySelector<HTMLElement>(
        ".djs-direct-editing-content",
    );
}

function suggestions(modeler: TestModeler): (string | null)[] {
    return Array.from(
        modeler.container.querySelectorAll(".autocomplete-items > div"),
    ).map((item) => item.textContent);
}

function typeInto(box: HTMLElement, text: string) {
    box.textContent = text;
    box.dispatchEvent(new InputEvent("input", { bubbles: true }));
}

/** A work object labelled `label`, and an unlabelled one to edit. */
function storyWithLabel(modeler: TestModeler, label: string): Element {
    const labelled = addWorkObject(modeler, { point: { x: 160, y: 100 } });
    modeler.modeling.updateLabel(labelled, label);
    return addWorkObject(modeler, { point: { x: 400, y: 100 } });
}

function openLabelEditor(modeler: TestModeler, element: Element) {
    modeler.get<DirectEditing>("directEditing").activate(element);
}

describe("the label editors of two clients on one page", () => {
    let clientA: TestModeler | undefined;
    let clientB: TestModeler | undefined;

    beforeEach(() => {
        moveFocusOutOfThePage();
        expect(document.hasFocus()).toBe(false);
    });

    afterEach(() => {
        clientA?.cleanup();
        clientB?.cleanup();
        clientA = undefined;
        clientB = undefined;
    });

    function twoClients() {
        clientA = createTestModeler();
        clientB = createTestModeler();
        return {
            a: clientA,
            b: clientB,
            targetA: storyWithLabel(clientA, "Alpha"),
            targetB: storyWithLabel(clientB, "Bravo"),
        };
    }

    it("a label editor opening in one client leaves the suggestions open in the other", () => {
        const { a, b, targetA, targetB } = twoClients();
        openLabelEditor(a, targetA);
        typeInto(editingBox(a)!, "Al");
        expect(suggestions(a)).toEqual(["Alpha"]);

        openLabelEditor(b, targetB);

        expect(editingBox(a)).not.toBeNull();
        expect(suggestions(a)).toEqual(["Alpha"]);
    });

    it("each client's label editor suggests the labels of its own domain story", () => {
        const { a, b, targetA, targetB } = twoClients();
        openLabelEditor(a, targetA);
        openLabelEditor(b, targetB);

        typeInto(editingBox(b)!, "Br");
        typeInto(editingBox(a)!, "Al");

        expect(suggestions(b)).toEqual(["Bravo"]);
        expect(suggestions(a)).toEqual(["Alpha"]);
    });

    it("a label editor takes the focus into its own client's editing box", async () => {
        const { a, b, targetA, targetB } = twoClients();
        openLabelEditor(a, targetA);
        openLabelEditor(b, targetB);

        await expect.poll(() => document.activeElement).toBe(editingBox(b));
    });
});
