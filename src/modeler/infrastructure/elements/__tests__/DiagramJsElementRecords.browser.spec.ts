import type { Connection } from "diagram-js/lib/model/Types";
import { afterEach, describe, expect, it } from "vitest";

import {
    createTestModeler,
    type TestModeler,
} from "../../../../__tests__/helpers/createTestModeler";
import { savedRecord } from "../../../../__tests__/helpers/savedRecord";
import {
    addActor,
    addAnnotation,
    addGroup,
    addWorkObject,
    connect,
} from "../../../../__tests__/helpers/storyBuilder";
import { TEST_ICON_NAMES } from "../../../../__tests__/helpers/testIconSet";
import { ElementTypes } from "../../../../story/domain/elementTypes";
import type {
    ConnectionRecord,
    ElementRecord,
} from "../../../../story/domain/elementRecord";
import type { ElementRecordsPort } from "../../../../story/domain/ports/ElementRecordsPort";

/**
 * The element records infrastructure hands the export: which elements it
 * reads and how it copies their records (ADR ARC-4, ADR ARC-7).
 *
 * Browser tier (ADR TST-2): every case draws real diagram-js elements, and
 * `canvas.addShape` reaches `SVGSVGElement.createSVGTransform`, which jsdom
 * does not implement.
 */
describe("element records (browser)", () => {
    let modeler: TestModeler | undefined;

    afterEach(() => {
        modeler?.cleanup();
        modeler = undefined;
    });

    function elementRecordsOf(current: TestModeler): ElementRecord[] {
        return current
            .get<ElementRecordsPort>("domainStoryElementRecords")
            .elementRecords();
    }

    function recordOf(current: TestModeler, id: string): ElementRecord {
        const record = elementRecordsOf(current).find(
            (candidate) => candidate.id === id,
        );
        expect(record).toBeDefined();
        return record as ElementRecord;
    }

    it("holds the record of every element type, and none for the background", () => {
        modeler = createTestModeler();
        const group = addGroup(modeler, { point: { x: 700, y: 500 } });
        const actor = addActor(modeler, { point: { x: 100, y: 100 } });
        const workObject = addWorkObject(modeler, {
            point: { x: 300, y: 100 },
        });
        const activity = connect(modeler, actor, workObject) as Connection;
        const annotation = addAnnotation(modeler, {
            point: { x: 300, y: 300 },
        });
        const link = connect(
            modeler,
            annotation,
            workObject,
            ElementTypes.CONNECTION,
        ) as Connection;

        const records = elementRecordsOf(modeler);

        expect(records.map(({ id }) => id).sort()).toEqual(
            [
                group.id,
                actor.id,
                workObject.id,
                activity.id,
                annotation.id,
                link.id,
            ].sort(),
        );
        expect(records.map(({ type }) => type).sort()).toEqual(
            [
                ElementTypes.GROUP,
                ElementTypes.ACTOR + TEST_ICON_NAMES.person,
                ElementTypes.WORKOBJECT + TEST_ICON_NAMES.document,
                ElementTypes.ACTIVITY,
                ElementTypes.TEXTANNOTATION,
                ElementTypes.CONNECTION,
            ].sort(),
        );
        expect(records.map(({ id }) => id)).not.toContain(modeler.root.id);
    });

    it("copies each record with every field it holds, unknown fields included", () => {
        modeler = createTestModeler();
        const actor = addActor(modeler, {
            point: { x: 200, y: 200 },
            name: "Alice",
        });
        Object.assign(actor.businessObject, { "x-vendor-element": "kept" });

        const record = recordOf(modeler, actor.id);

        expect(record).not.toBe(actor.businessObject);
        expect(record).toMatchObject({
            id: actor.id,
            type: ElementTypes.ACTOR + TEST_ICON_NAMES.person,
            name: "Alice",
            "x-vendor-element": "kept",
        });
    });

    it("hands out copies: writing one leaves the live record as it was", () => {
        modeler = createTestModeler();
        const actor = addActor(modeler, { name: "Alice" });

        recordOf(modeler, actor.id).name = "changed";

        expect(actor.businessObject.name).toBe("Alice");
        expect(recordOf(modeler, actor.id).name).toBe("Alice");
    });

    it("saves an annotation with the size of its shape and leaves the live record's size alone", () => {
        modeler = createTestModeler();
        const annotation = addAnnotation(modeler, {
            point: { x: 300, y: 300 },
        });
        const recordedWidth = annotation.businessObject.width;
        const recordedHeight = annotation.businessObject.height;

        modeler.modeling.resizeShape(annotation, {
            x: annotation.x,
            y: annotation.y,
            width: 240,
            height: 80,
        });

        expect(recordOf(modeler, annotation.id)).toMatchObject({
            width: 240,
            height: 80,
        });
        expect(annotation.businessObject.width).toBe(recordedWidth);
        expect(annotation.businessObject.height).toBe(recordedHeight);
    });

    it("saves any other element with its record's fields, not with its shape's size", () => {
        modeler = createTestModeler();
        const actor = addActor(modeler, { point: { x: 200, y: 200 } });
        delete (actor.businessObject as { width?: number }).width;
        delete (actor.businessObject as { height?: number }).height;

        const record = recordOf(modeler, actor.id);

        expect(actor.width).toBeGreaterThan(0);
        expect(record).not.toHaveProperty("width");
        expect(record).not.toHaveProperty("height");
    });

    it("saves where an element lies, a group's size and the group it lies in as the canvas holds them", () => {
        modeler = createTestModeler();
        const group = addGroup(modeler, { point: { x: 500, y: 400 } });
        const actor = addActor(modeler, {
            point: { x: 480, y: 380 },
            parent: group,
        });
        // Stale on purpose: the canvas, not the live record, decides.
        Object.assign(actor.businessObject, { x: -1, y: -1 });
        delete (actor.businessObject as { parent?: string }).parent;
        Object.assign(group.businessObject, { width: 1, height: 1 });

        expect(recordOf(modeler, actor.id)).toMatchObject({
            x: actor.x,
            y: actor.y,
            parent: group.id,
        });
        expect(recordOf(modeler, group.id)).toMatchObject({
            width: group.width,
            height: group.height,
        });
    });

    it("saves a new group's position and size after the fields of its live record, in the order of a story document", () => {
        modeler = createTestModeler();
        const group = addGroup(modeler, { point: { x: 500, y: 400 } });
        modeler.modeling.resizeShape(group, {
            x: group.x,
            y: group.y,
            width: 320,
            height: 240,
        });

        expect(Object.keys(savedRecord(modeler, group.id))).toEqual([
            "type",
            "name",
            "id",
            "x",
            "y",
            "width",
            "height",
        ]);
    });

    it("names no group for an element on the background, whatever its live record says", () => {
        modeler = createTestModeler();
        const actor = addActor(modeler, { point: { x: 100, y: 100 } });
        Object.assign(actor.businessObject, { parent: "shape_gone" });

        expect(recordOf(modeler, actor.id)).not.toHaveProperty("parent");
    });

    it("saves the ends and the points of a connection as the canvas holds them, as copies", () => {
        modeler = createTestModeler();
        const actor = addActor(modeler, { point: { x: 100, y: 100 } });
        const workObject = addWorkObject(modeler, {
            point: { x: 300, y: 100 },
        });
        const activity = connect(modeler, actor, workObject) as Connection;
        Object.assign(activity.businessObject, {
            source: "shape_gone",
            target: "shape_gone",
            waypoints: [],
        });

        const record = recordOf(modeler, activity.id) as ConnectionRecord;

        expect(record).toMatchObject({
            source: actor.id,
            target: workObject.id,
        });
        expect(record.waypoints).toEqual(activity.waypoints);
        expect(record.waypoints[0]).not.toBe(activity.waypoints[0]);
    });

    it("reads the canvas afresh on every call", () => {
        modeler = createTestModeler();
        const actor = addActor(modeler, { name: "Alice" });
        expect(recordOf(modeler, actor.id).name).toBe("Alice");

        actor.businessObject.name = "Bob";
        const workObject = addWorkObject(modeler, {
            point: { x: 300, y: 100 },
        });

        expect(recordOf(modeler, actor.id).name).toBe("Bob");
        expect(recordOf(modeler, workObject.id).id).toBe(workObject.id);
    });
});
