import { afterEach, describe, expect, it } from "vitest";
import type { Shape } from "diagram-js/lib/model/Types";

import {
    createTestModeler,
    type TestModeler,
} from "../../../../__tests__/helpers/createTestModeler";
import { addActor, addGroup } from "../../../../__tests__/helpers/storyBuilder";

/**
 * A group that another group takes in is moved by the editor, not by the
 * user, so that move is no user action of its own: the group taken in takes
 * in nothing itself (ADR EDT-6).
 *
 * Browser tier (ADR TST-2): every case reshapes groups through diagram-js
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

describe("a group taken in by a resized group", () => {
    it("takes in no member of its new group; undo puts it back", () => {
        modeler = createTestModeler();
        // Outline (100, 100) to (500, 500).
        const billing = addGroup(modeler, {
            point: { x: 300, y: 300 },
            width: 400,
            height: 400,
        });
        const alice = addActor(modeler, {
            point: { x: 400, y: 400 },
            parent: billing,
        });
        // Outline (300, 50) to (700, 600): it covers alice, but its top-left
        // lies above billing, so it starts on the background.
        const drafts = addGroup(modeler, {
            point: { x: 500, y: 325 },
            width: 400,
            height: 550,
        });
        expect(drafts.parent).toBe(backgroundOf(modeler));
        expect(alice.parent).toBe(billing);

        modeler.modeling.resizeShape(billing, {
            x: 100,
            y: 40,
            width: 400,
            height: 460,
        });

        expect(drafts.parent).toBe(billing);
        expect(alice.parent).toBe(billing);
        expect(drafts.children).toEqual([]);

        modeler.commandStack.undo();

        expect(drafts.parent).toBe(backgroundOf(modeler));
        expect(alice.parent).toBe(billing);
    });
});
