import type { Connection } from "diagram-js/lib/model/Types";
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
import { ElementTypes } from "../../../../story/domain/elementTypes";
import type { BusinessObject } from "../../../../story/domain/businessObject";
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

    function elementRecordsOf(current: TestModeler): BusinessObject[] {
        return current
            .get<ElementRecordsPort>("domainStoryElementRecords")
            .elementRecords();
    }

    function recordOf(current: TestModeler, id: string): BusinessObject {
        const record = elementRecordsOf(current).find(
            (candidate) => candidate.id === id,
        );
        expect(record).toBeDefined();
        return record as BusinessObject;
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
