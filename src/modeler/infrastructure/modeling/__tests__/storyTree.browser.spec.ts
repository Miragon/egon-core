import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type { Shape } from "diagram-js/lib/model/Types";
import { afterEach, describe, expect, it } from "vitest";

import {
    createTestModeler,
    type TestModeler,
} from "../../../../__tests__/helpers/createTestModeler";
import { addActor, addGroup } from "../../../../__tests__/helpers/storyBuilder";
import { storyTreeOf } from "../storyTree";

/**
 * The story tree as a removal reads it, and the stacking a removal keeps:
 * members are lifted onto the background in the order their group drew them,
 * not in the order they were created.
 *
 * Browser tier (ADR TST-2): `canvas.addShape` reaches
 * `SVGSVGElement.createSVGTransform`, which jsdom does not implement.
 */
describe("story tree (browser)", () => {
    let modeler: TestModeler | undefined;

    afterEach(() => {
        modeler?.cleanup();
        modeler = undefined;
    });

    const GROUP_CENTRE = { x: 600, y: 300 };

    function moveIntoGroup(current: TestModeler, shape: Shape, group: Shape) {
        const centre = {
            x: shape.x + shape.width / 2,
            y: shape.y + shape.height / 2,
        };
        current.modeling.moveElements(
            [shape],
            { x: GROUP_CENTRE.x - centre.x, y: GROUP_CENTRE.y - centre.y },
            group,
        );
    }

    /**
     * Actor A is created before actor B, but B is moved into the group first,
     * so the group draws A on top of B.
     */
    function membersOutOfCreationOrder(current: TestModeler) {
        const first = addActor(current, { point: { x: 100, y: 100 } });
        const second = addActor(current, { point: { x: 100, y: 450 } });
        const group = addGroup(current, { point: GROUP_CENTRE });
        expect(group.children).toEqual([]);

        moveIntoGroup(current, second, group);
        moveIntoGroup(current, first, group);
        expect(group.children).toEqual([second, first]);

        return { first, second, group };
    }

    it("removing a group lifts its members onto the background in the order the group drew them", () => {
        modeler = createTestModeler();
        const { first, second, group } = membersOutOfCreationOrder(modeler);

        modeler.modeling.removeElements([group]);

        const background = modeler.root as unknown as Shape;
        const stacking = background.children.filter(
            (element) => element === first || element === second,
        );
        // The actor drawn on top inside the group stays on top.
        expect(stacking).toEqual([second, first]);

        modeler.commandStack.undo();

        expect(group.children).toEqual([second, first]);
    });

    it("lists the members of a group in the order the group draws them", () => {
        modeler = createTestModeler();
        const { first, second, group } = membersOutOfCreationOrder(modeler);

        const memberIds = storyTreeOf(
            modeler.get<ElementRegistry>("elementRegistry"),
        )
            .filter((node) => node.containerId === group.id)
            .map((node) => node.id);

        expect(memberIds).toEqual([second.id, first.id]);
    });
});
