import type { Connection, Shape } from "diagram-js/lib/model/Types";
import { afterEach, describe, expect, it } from "vitest";

import {
    createTestModeler,
    type TestModeler,
} from "../../../../__tests__/helpers/createTestModeler";
import {
    addActor,
    addAnnotation,
    addGroup,
    addWorkObject,
    connect,
} from "../../../../__tests__/helpers/storyBuilder";
import { TEST_ICON_NAMES } from "../../../../__tests__/helpers/testIconSet";
import { ElementType } from "../../../../story/domain/elementTypes";
import type { StoryGraphPort } from "../../../../story/domain/ports/StoryGraphPort";
import type { StoryGraphElement } from "../../../../story/domain/storyGraph";

/**
 * The story graph as infrastructure builds it from the canvas: which elements
 * it lists, in which order, and how it maps each one (ADR ARC-7).
 *
 * Browser tier (ADR TST-2): every case draws real diagram-js elements, and
 * `canvas.addShape` reaches `SVGSVGElement.createSVGTransform`, which jsdom
 * does not implement.
 */
describe("story graph (browser)", () => {
    let modeler: TestModeler | undefined;

    afterEach(() => {
        modeler?.cleanup();
        modeler = undefined;
    });

    function storyGraphOf(current: TestModeler) {
        return current.get<StoryGraphPort>("domainStoryGraph").storyGraph();
    }

    function elementOf(current: TestModeler, id: string): StoryGraphElement {
        const element = storyGraphOf(current).elements.find(
            (candidate) => candidate.id === id,
        );
        expect(element).toBeDefined();
        return element as StoryGraphElement;
    }

    function moveIntoGroup(current: TestModeler, shape: Shape, group: Shape) {
        const shapeCentre = {
            x: shape.x + shape.width / 2,
            y: shape.y + shape.height / 2,
        };
        const groupCentre = {
            x: group.x + group.width / 2,
            y: group.y + group.height / 2,
        };
        current.modeling.moveElements(
            [shape],
            {
                x: groupCentre.x - shapeCentre.x,
                y: groupCentre.y - shapeCentre.y,
            },
            group,
        );
    }

    it("lists every element but the background, in the order the canvas received them", () => {
        modeler = createTestModeler();
        const group = addGroup(modeler, { point: { x: 700, y: 500 } });
        const actor = addActor(modeler, { point: { x: 100, y: 100 } });
        const workObject = addWorkObject(modeler, {
            point: { x: 300, y: 100 },
        });
        const activity = connect(modeler, actor, workObject) as Connection;

        const graph = storyGraphOf(modeler);

        expect(graph.backgroundId).toBe(modeler.root.id);
        expect(graph.elements.map(({ id }) => id)).toEqual([
            group.id,
            actor.id,
            workObject.id,
            activity.id,
        ]);
    });

    it("lists an element an undo brings back last", () => {
        modeler = createTestModeler();
        const first = addActor(modeler, { point: { x: 100, y: 100 } });
        const second = addActor(modeler, { point: { x: 300, y: 100 } });
        modeler.modeling.removeElements([first]);
        modeler.commandStack.undo();

        expect(storyGraphOf(modeler).elements.map(({ id }) => id)).toEqual([
            second.id,
            first.id,
        ]);
    });

    it("maps a shape to its type, label, container, place in the drawing order and outline", () => {
        modeler = createTestModeler();
        const actor = addActor(modeler, {
            point: { x: 200, y: 200 },
            name: "Alice",
        });

        expect(elementOf(modeler, actor.id)).toEqual({
            id: actor.id,
            type: ElementType.ACTOR + TEST_ICON_NAMES.person,
            label: "Alice",
            containerId: modeler.root.id,
            stackIndex: 0,
            bounds: {
                x: actor.x,
                y: actor.y,
                width: actor.width,
                height: actor.height,
            },
        });
    });

    it("copies the outline, so a later move leaves an earlier snapshot as it was", () => {
        modeler = createTestModeler();
        const actor = addActor(modeler, { point: { x: 200, y: 200 } });
        const before = elementOf(modeler, actor.id);
        const { x, y } = actor;

        modeler.modeling.moveShape(actor, { x: 30, y: 40 });

        expect(before.bounds).toMatchObject({ x, y });
        expect(elementOf(modeler, actor.id).bounds).toMatchObject({
            x: x + 30,
            y: y + 40,
        });
    });

    it("keeps a missing label missing", () => {
        modeler = createTestModeler();
        const actor = addActor(modeler);
        delete (actor.businessObject as { name?: string }).name;

        const element = elementOf(modeler, actor.id);

        expect(element.label).toBeUndefined();
    });

    it("maps an activity to its ends, its label and its sequence fields, without an outline", () => {
        modeler = createTestModeler();
        const actor = addActor(modeler, { point: { x: 100, y: 100 } });
        const workObject = addWorkObject(modeler, {
            point: { x: 300, y: 100 },
        });
        const activity = connect(modeler, actor, workObject) as Connection;
        activity.businessObject.name = "fills in";
        activity.businessObject.number = 7;
        activity.businessObject.multipleNumberAllowed = true;

        const element = elementOf(modeler, activity.id);

        expect(element).toEqual({
            id: activity.id,
            type: ElementType.ACTIVITY,
            label: "fills in",
            containerId: modeler.root.id,
            stackIndex: 2,
            sourceId: actor.id,
            targetId: workObject.id,
            sequenceNumber: 7,
            allowsParallelActivities: true,
        });
        expect(element).not.toHaveProperty("bounds");
    });

    it("copies an activity's sequence fields verbatim: missing stays undefined, none stays null", () => {
        modeler = createTestModeler();
        const actor = addActor(modeler, { point: { x: 100, y: 100 } });
        const workObject = addWorkObject(modeler, {
            point: { x: 300, y: 100 },
        });
        const missing = connect(modeler, actor, workObject) as Connection;
        const none = connect(modeler, actor, workObject) as Connection;
        delete missing.businessObject.number;
        delete missing.businessObject.multipleNumberAllowed;
        none.businessObject.number = null;
        none.businessObject.multipleNumberAllowed = null;

        expect(elementOf(modeler, missing.id)).toMatchObject({
            sequenceNumber: undefined,
            allowsParallelActivities: undefined,
        });
        expect(elementOf(modeler, none.id)).toMatchObject({
            sequenceNumber: null,
            allowsParallelActivities: null,
        });
    });

    it("maps an annotation link to its ends", () => {
        modeler = createTestModeler();
        const annotation = addAnnotation(modeler, {
            point: { x: 100, y: 100 },
        });
        const actor = addActor(modeler, { point: { x: 300, y: 100 } });
        const link = connect(
            modeler,
            annotation,
            actor,
            ElementType.ANNOTATION_LINK,
        ) as Connection;

        expect(elementOf(modeler, link.id)).toMatchObject({
            type: ElementType.ANNOTATION_LINK,
            sourceId: annotation.id,
            targetId: actor.id,
        });
    });

    it("places members in their group, in the order the group draws them", () => {
        modeler = createTestModeler();
        const first = addActor(modeler, { point: { x: 100, y: 100 } });
        const second = addActor(modeler, { point: { x: 100, y: 450 } });
        const group = addGroup(modeler, { point: { x: 600, y: 300 } });

        // Created first, moved in last: the group draws it on top.
        moveIntoGroup(modeler, second, group);
        moveIntoGroup(modeler, first, group);

        expect(elementOf(modeler, first.id)).toMatchObject({
            containerId: group.id,
            stackIndex: 1,
        });
        expect(elementOf(modeler, second.id)).toMatchObject({
            containerId: group.id,
            stackIndex: 0,
        });
        expect(elementOf(modeler, group.id)).toMatchObject({
            containerId: modeler.root.id,
            stackIndex: 0,
        });
    });

    it("places a nested group's members in the nested group", () => {
        modeler = createTestModeler();
        const outer = addGroup(modeler, {
            point: { x: 600, y: 400 },
            width: 700,
            height: 500,
        });
        const inner = addGroup(modeler, {
            point: { x: 600, y: 450 },
            width: 300,
            height: 250,
            parent: outer,
        });
        const member = addActor(modeler, {
            point: { x: 600, y: 450 },
            parent: inner,
        });

        expect(elementOf(modeler, inner.id)).toMatchObject({
            containerId: outer.id,
            stackIndex: 0,
        });
        expect(elementOf(modeler, member.id)).toMatchObject({
            containerId: inner.id,
            stackIndex: 0,
        });
    });

    it("follows a restacking: a member moved within its group is drawn on top", () => {
        modeler = createTestModeler();
        const group = addGroup(modeler, {
            point: { x: 600, y: 400 },
            width: 600,
            height: 400,
        });
        const bottom = addActor(modeler, {
            point: { x: 450, y: 400 },
            parent: group,
        });
        const top = addActor(modeler, {
            point: { x: 750, y: 400 },
            parent: group,
        });
        expect(elementOf(modeler, bottom.id).stackIndex).toBe(0);

        modeler.modeling.moveElements([bottom], { x: 0, y: 20 }, group);

        expect(group.children).toEqual([top, bottom]);
        expect(elementOf(modeler, top.id).stackIndex).toBe(0);
        expect(elementOf(modeler, bottom.id).stackIndex).toBe(1);
    });
});
