import { afterEach, describe, expect, it } from "vitest";
import type { Shape } from "diagram-js/lib/model/Types";

import {
    createTestModeler,
    type TestModeler,
} from "../../../../__tests__/helpers/createTestModeler";
import {
    addActor,
    addGroup,
    addWorkObject,
} from "../../../../__tests__/helpers/storyBuilder";

/**
 * Where a group lands when it is moved alone onto a target through a single
 * `shape.move`, without an `elements.move` around it: a group never lies
 * inside an actor, a work object or itself.
 *
 * Browser tier (ADR TST-2): every case moves elements through diagram-js
 * commands on a real canvas.
 */

let modeler: TestModeler | undefined;

afterEach(() => {
    modeler?.cleanup();
    modeler = undefined;
});

function backgroundOf(current: TestModeler): Shape {
    return current.root as unknown as Shape;
}

describe("a group moved alone onto an actor", () => {
    it("lands in the group the actor lies in; undo puts it back", () => {
        modeler = createTestModeler();
        const billing = addGroup(modeler, {
            point: { x: 400, y: 300 },
            width: 600,
            height: 400,
        });
        const alice = addActor(modeler, {
            point: { x: 250, y: 200 },
            parent: billing,
        });
        // Far from billing, so it starts on the background.
        const drafts = addGroup(modeler, {
            point: { x: 1100, y: 600 },
            width: 200,
            height: 150,
        });
        expect(drafts.parent).toBe(backgroundOf(modeler));

        modeler.modeling.moveShape(drafts, { x: -600, y: -250 }, alice);

        expect(drafts.parent).toBe(billing);
        expect(alice.parent).toBe(billing);
        expect(alice.children).toEqual([]);

        modeler.commandStack.undo();

        expect(drafts.parent).toBe(backgroundOf(modeler));
        expect(billing.children).toEqual([alice]);
    });
});

describe("a group moved alone onto its own member", () => {
    it("stays in the group it lies in; undo restores its position", () => {
        modeler = createTestModeler();
        const billing = addGroup(modeler, {
            point: { x: 400, y: 300 },
            width: 700,
            height: 500,
        });
        const drafts = addGroup(modeler, {
            point: { x: 300, y: 300 },
            width: 300,
            height: 200,
            parent: billing,
        });
        const draft = addWorkObject(modeler, {
            point: { x: 300, y: 300 },
            parent: drafts,
        });
        const before = { x: drafts.x, y: drafts.y };

        modeler.modeling.moveShape(drafts, { x: 10, y: 10 }, draft);

        expect(drafts.parent).toBe(billing);
        expect(billing.children).toEqual([drafts]);
        expect(draft.parent).toBe(drafts);
        expect(draft.children).toEqual([]);

        modeler.commandStack.undo();

        expect({ x: drafts.x, y: drafts.y }).toEqual(before);
        expect(drafts.parent).toBe(billing);
        expect(draft.parent).toBe(drafts);
    });
});
