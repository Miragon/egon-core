import { describe, expect, it } from "vitest";

import type { BusinessObject } from "../businessObject";
import { savedElementRecord } from "../savedElementRecord";

function recordOf(fields: Record<string, unknown>): BusinessObject {
    return fields as unknown as BusinessObject;
}

describe("savedElementRecord", () => {
    it("saves an annotation with the size of its shape", () => {
        const record = recordOf({
            id: "shape_note",
            type: "domainStory:textAnnotation",
            text: "a note",
            x: 10,
            y: 20,
            width: 100,
            height: 30,
        });

        expect(
            savedElementRecord("domainStory:textAnnotation", record, {
                width: 240,
                height: 80,
            }),
        ).toEqual({
            id: "shape_note",
            type: "domainStory:textAnnotation",
            text: "a note",
            x: 10,
            y: 20,
            width: 240,
            height: 80,
        });
    });

    it("gives an annotation whose record has no size the size of its shape", () => {
        const record = recordOf({
            id: "shape_note",
            type: "domainStory:textAnnotation",
        });

        expect(
            savedElementRecord("domainStory:textAnnotation", record, {
                width: 100,
                height: 30,
            }),
        ).toEqual({
            id: "shape_note",
            type: "domainStory:textAnnotation",
            width: 100,
            height: 30,
        });
    });

    it.each([
        ["an actor", "domainStory:actorPerson"],
        ["a work object", "domainStory:workObjectDocument"],
        ["a group", "domainStory:group"],
    ])("saves %s with the record's own size", (_, type) => {
        const record = recordOf({ id: "shape_1", type, width: 75 });

        expect(
            savedElementRecord(type, record, { width: 300, height: 200 }),
        ).toStrictEqual({ id: "shape_1", type, width: 75 });
    });

    it("leaves the record it was given as it was", () => {
        const record = recordOf({
            id: "shape_note",
            type: "domainStory:textAnnotation",
            width: 100,
            height: 30,
        });

        const saved = savedElementRecord("domainStory:textAnnotation", record, {
            width: 240,
            height: 80,
        });
        saved.name = "changed";

        expect(saved).not.toBe(record);
        expect(record).toStrictEqual({
            id: "shape_note",
            type: "domainStory:textAnnotation",
            width: 100,
            height: 30,
        });
    });
});
