import { afterEach, describe, expect, it } from "vitest";
import type { Connection, Shape } from "diagram-js/lib/model/Types";

import {
    createTestModeler,
    type TestModeler,
} from "../../../../__tests__/helpers/createTestModeler";
import {
    addActor,
    addWorkObject,
    connect,
} from "../../../../__tests__/helpers/storyBuilder";
import type { LabelChange } from "../../../../labelDictionary/domain/labeledElement";

/**
 * `labels.renameBatch` applies the label changes a rename resolved, naming
 * each element by its id, as one undo step (ADR EDT-3).
 *
 * Browser tier (ADR TST-2): the command and the label updates nested in it run
 * through the real commandStack, and `canvas.addShape` reaches
 * `SVGSVGElement.createSVGTransform`, which jsdom does not implement.
 */
describe("labels.renameBatch (browser)", () => {
    let modeler: TestModeler | undefined;

    afterEach(() => {
        modeler?.cleanup();
        modeler = undefined;
    });

    /** An actor sending an invoice, with an empty undo history. */
    function story(): {
        invoice: Shape;
        receipt: Shape;
        send: Connection;
    } {
        modeler = createTestModeler();
        const actor = addActor(modeler, {
            name: "Alice",
            point: { x: 100, y: 100 },
        });
        const invoice = addWorkObject(modeler, {
            name: "invoice",
            point: { x: 300, y: 100 },
        });
        const receipt = addWorkObject(modeler, {
            name: "receipt",
            point: { x: 300, y: 300 },
        });
        const send = connect(modeler, actor, invoice)!;
        modeler.modeling.updateLabel(send, "send");
        modeler.commandStack.clear();
        return { invoice, receipt, send };
    }

    function renameBatch(changes: readonly LabelChange[]): void {
        modeler!.commandStack.execute("labels.renameBatch", { changes });
    }

    function labelsOf(...elements: (Shape | Connection)[]): unknown[] {
        return elements.map((element) => element.businessObject.name);
    }

    it("relabels exactly the elements its changes name", () => {
        const { invoice, receipt, send } = story();

        renameBatch([
            { elementId: invoice.id, label: "bill" },
            { elementId: send.id, label: "hand over" },
        ]);

        expect(labelsOf(invoice, receipt, send)).toEqual([
            "bill",
            "receipt",
            "hand over",
        ]);
    });

    it("is undone as one step and redone as one step", () => {
        const { invoice, receipt, send } = story();

        renameBatch([
            { elementId: invoice.id, label: "bill" },
            { elementId: send.id, label: "hand over" },
            { elementId: receipt.id, label: "" },
        ]);
        modeler!.commandStack.undo();

        expect(labelsOf(invoice, receipt, send)).toEqual([
            "invoice",
            "receipt",
            "send",
        ]);
        expect(modeler!.commandStack.canUndo()).toBe(false);

        modeler!.commandStack.redo();

        expect(labelsOf(invoice, receipt, send)).toEqual([
            "bill",
            "",
            "hand over",
        ]);
        expect(modeler!.commandStack.canRedo()).toBe(false);
    });

    it("swaps the labels of two elements", () => {
        const { invoice, receipt } = story();

        renameBatch([
            { elementId: invoice.id, label: "receipt" },
            { elementId: receipt.id, label: "invoice" },
        ]);

        expect(labelsOf(invoice, receipt)).toEqual(["receipt", "invoice"]);
    });

    it("rejects an unknown element id before any label changes", () => {
        const { invoice, receipt, send } = story();

        expect(() =>
            renameBatch([
                { elementId: invoice.id, label: "bill" },
                { elementId: "missing", label: "x" },
                { elementId: receipt.id, label: "proof" },
            ]),
        ).toThrow(new Error("No element missing to rename"));

        expect(labelsOf(invoice, receipt, send)).toEqual([
            "invoice",
            "receipt",
            "send",
        ]);
        expect(modeler!.commandStack.canUndo()).toBe(false);
    });
});
