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
import type { LabelRenamePort } from "../../../../labelDictionary/domain/ports/LabelRenamePort";

/**
 * The label dictionary service has a resolved rename applied through
 * `LabelRenamePort`; on the canvas that is one `labels.renameBatch` command,
 * so the rename is one undo step (ADR EDT-3, ARC-7).
 *
 * Browser tier (ADR TST-2): the rename runs through the real commandStack,
 * and `canvas.addShape` reaches `SVGSVGElement.createSVGTransform`, which
 * jsdom does not implement.
 */
describe("LabelRenamePort on the canvas (browser)", () => {
    let modeler: TestModeler | undefined;

    afterEach(() => {
        modeler?.cleanup();
        modeler = undefined;
    });

    it("applies every change of a rename as one undo step", () => {
        modeler = createTestModeler();
        const actor = addActor(modeler, { point: { x: 100, y: 100 } });
        const invoice = addWorkObject(modeler, {
            name: "invoice",
            point: { x: 300, y: 100 },
        });
        const send = connect(modeler, actor, invoice)!;
        modeler.modeling.updateLabel(send, "send");
        modeler.commandStack.clear();
        const labelsOf = (...elements: (Shape | Connection)[]) =>
            elements.map((element) => element.businessObject.name);

        modeler.get<LabelRenamePort>("domainStoryLabelRenamer").rename([
            { elementId: invoice.id, label: "bill" },
            { elementId: send.id, label: "hand over" },
        ]);

        expect(labelsOf(invoice, send)).toEqual(["bill", "hand over"]);

        modeler.commandStack.undo();

        expect(labelsOf(invoice, send)).toEqual(["invoice", "send"]);
        expect(modeler.commandStack.canUndo()).toBe(false);
    });
});
