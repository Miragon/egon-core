import { afterEach, describe, expect, it } from "vitest";

import {
    createTestModeler,
    type TestModeler,
} from "../../../../__tests__/helpers/createTestModeler";
import {
    addActor,
    addGroup,
    addWorkObject,
    connect,
} from "../../../../__tests__/helpers/storyBuilder";

/**
 * How a member that a removed group keeps is moved out of it (ADR EDT-6). An
 * activity is a connection to diagram-js; moved like a shape, it would gain
 * a position of its own, which its element record would then carry.
 *
 * Browser tier (ADR TST-2): `canvas.addShape` reaches
 * `SVGSVGElement.createSVGTransform`, which jsdom does not implement.
 */
describe("a member lifted out of a removed group (browser)", () => {
    let modeler: TestModeler | undefined;

    afterEach(() => {
        modeler?.cleanup();
        modeler = undefined;
    });

    it("an activity keeps its element record as it was, through undo and redo", () => {
        modeler = createTestModeler();
        const billing = addGroup(modeler, { point: { x: 400, y: 300 } });
        const alice = addActor(modeler, { point: { x: 400, y: 300 } });
        const invoice = addWorkObject(modeler, { point: { x: 900, y: 300 } });
        modeler.modeling.moveElements([alice], { x: 0, y: 0 }, billing);
        const writes = connect(modeler, alice, invoice)!;
        expect(writes.parent).toBe(billing);
        const record = (): unknown =>
            JSON.parse(JSON.stringify(writes.businessObject));
        const recordBefore = record();

        modeler.modeling.removeElements([billing]);

        expect(writes.parent).toBe(modeler.root);
        expect(record()).toEqual(recordBefore);

        modeler.commandStack.undo();

        expect(writes.parent).toBe(billing);
        expect(record()).toEqual(recordBefore);

        modeler.commandStack.redo();

        expect(writes.parent).toBe(modeler.root);
        expect(record()).toEqual(recordBefore);
    });
});
