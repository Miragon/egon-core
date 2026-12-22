import { describe, expect, it } from "vitest";
import { aNestedValue } from "../../../__tests__/builders/largeStories";
import {
    NO_UNKNOWN_FIELDS,
    copyImportedElementRecord,
    copyWaypointRecord,
    exportedElementRecord,
    readUnknownFields,
    replacementElementRecord,
    writeUnknownFields,
} from "../unknownFields";

describe("readUnknownFields", () => {
    it("keeps the envelope fields that no EGN version reads", () => {
        expect(
            readUnknownFields("envelope", {
                iconSet: {},
                domainStory: {},
                "x-vendor": "kept",
                revision: 3,
            }),
        ).toEqual({ "x-vendor": "kept", revision: 3 });
    });

    it("treats the legacy envelope keys as known, so a v4 export never writes them back", () => {
        expect(
            readUnknownFields("envelope", {
                domain: "{}",
                dst: "[]",
                config: "{}",
                "x-vendor": "kept",
            }),
        ).toEqual({ "x-vendor": "kept" });
    });

    it("keeps the domain story fields beside its elements and metadata", () => {
        expect(
            readUnknownFields("domainStory", {
                businessObjects: [],
                title: "t",
                description: "d",
                version: "4.0.0",
                scope: {},
                author: { name: "Ada" },
            }),
        ).toEqual({ author: { name: "Ada" } });
    });

    it("keeps the scope fields beside granularity, point in time and domain purity", () => {
        expect(
            readUnknownFields("scope", {
                granularity: "coarse-grained",
                pointInTime: "to-be",
                domainPurity: "pure",
                audience: "board",
            }),
        ).toEqual({ audience: "board" });
    });

    it("keeps the icon set fields beside its name and its two categories", () => {
        expect(
            readUnknownFields("iconSet", {
                name: "set",
                actors: {},
                workObjects: {},
                license: "CC-BY",
            }),
        ).toEqual({ license: "CC-BY" });
    });

    it("keeps the waypoint fields beside its position and its original", () => {
        expect(
            readUnknownFields("waypoint", {
                x: 1,
                y: 2,
                original: { x: 1, y: 2 },
                curve: "smooth",
            }),
        ).toEqual({ curve: "smooth" });
    });

    it("keeps the fields of a waypoint's original beside its position", () => {
        expect(
            readUnknownFields("waypointOriginal", {
                x: 1,
                y: 2,
                original: "not read here",
            }),
        ).toEqual({ original: "not read here" });
    });

    it("finds nothing to keep on a level the story document does not have", () => {
        expect(readUnknownFields("scope", undefined)).toEqual({});
    });

    it("returns a deep copy, so later changes to the input do not reach it", () => {
        const input = {
            title: "",
            nested: { list: [1, { deep: true }], none: null },
        };

        const unknownFields = readUnknownFields("domainStory", input);
        input.nested.list.push(2);
        (input.nested.list[1] as { deep: boolean }).deep = false;

        expect(unknownFields).toEqual({
            nested: { list: [1, { deep: true }], none: null },
        });
    });

    it("keeps a field named __proto__ as data, without changing the prototype", () => {
        const input = JSON.parse('{"__proto__": {"polluted": true}}');

        const unknownFields = readUnknownFields("envelope", input);

        expect(Object.getPrototypeOf(unknownFields)).toBe(Object.prototype);
        expect(Object.keys(unknownFields)).toEqual(["__proto__"]);
        expect(({} as Record<string, unknown>)["polluted"]).toBeUndefined();
    });
});

describe("writeUnknownFields", () => {
    it("writes the known fields first and the unknown fields after them", () => {
        const written = writeUnknownFields(
            "iconSet",
            { name: "set", actors: {}, workObjects: {} },
            { license: "CC-BY", rank: 1 },
        );

        expect(Object.keys(written)).toEqual([
            "name",
            "actors",
            "workObjects",
            "license",
            "rank",
        ]);
        expect(written).toEqual({
            name: "set",
            actors: {},
            workObjects: {},
            license: "CC-BY",
            rank: 1,
        });
    });

    it.each([
        ["envelope", "domainStory"],
        ["envelope", "dst"],
        ["domainStory", "version"],
        ["scope", "granularity"],
        ["iconSet", "name"],
        ["waypoint", "x"],
        ["waypointOriginal", "y"],
    ] as const)(
        "never lets an unknown field of the %s replace or add its known field %s",
        (level, knownName) => {
            const written = writeUnknownFields(level, {}, { [knownName]: 1 });

            expect(written).toEqual({});
        },
    );

    it("never lets an unknown field replace a field the export writes, even one its level does not list", () => {
        const written = writeUnknownFields(
            "scope",
            { granularity: "fine-grained", "x-editor": "current" },
            { "x-editor": "stale" },
        );

        expect(written).toEqual({
            granularity: "fine-grained",
            "x-editor": "current",
        });
    });

    it("leaves the known fields untouched when there is nothing to add", () => {
        const known = { granularity: "fine-grained" };

        expect(writeUnknownFields("scope", known, {})).toEqual(known);
    });

    it("writes a field named __proto__ as data", () => {
        const written = writeUnknownFields(
            "envelope",
            { iconSet: 1 },
            JSON.parse('{"__proto__": {"polluted": true}}'),
        );

        expect(Object.getPrototypeOf(written)).toBe(Object.prototype);
        expect(JSON.stringify(written)).toBe(
            '{"iconSet":1,"__proto__":{"polluted":true}}',
        );
    });
});

describe("NO_UNKNOWN_FIELDS", () => {
    it("has nothing to keep on any level and cannot be changed", () => {
        expect(NO_UNKNOWN_FIELDS).toEqual({
            envelope: {},
            domainStory: {},
            scope: {},
            iconSet: {},
        });
        expect(Object.isFrozen(NO_UNKNOWN_FIELDS)).toBe(true);
        expect(Object.isFrozen(NO_UNKNOWN_FIELDS.envelope)).toBe(true);
        expect(Object.isFrozen(NO_UNKNOWN_FIELDS.domainStory)).toBe(true);
        expect(Object.isFrozen(NO_UNKNOWN_FIELDS.scope)).toBe(true);
        expect(Object.isFrozen(NO_UNKNOWN_FIELDS.iconSet)).toBe(true);
    });
});

const BOOKKEEPING = {
    businessObject: {},
    get: "runtime",
    set: "runtime",
    $instanceOf: "runtime",
    incoming: [],
    outgoing: [],
    attachers: [],
    host: {},
    labels: [],
};

describe("copyImportedElementRecord", () => {
    it("keeps every field of an element record, the unknown ones included", () => {
        expect(
            copyImportedElementRecord({
                id: "shape_1",
                type: "domainStory:actorPerson",
                name: "Alice",
                x: 1,
                y: 2,
                "x-vendor": { ref: "A-17" },
            }),
        ).toEqual({
            id: "shape_1",
            type: "domainStory:actorPerson",
            name: "Alice",
            x: 1,
            y: 2,
            "x-vendor": { ref: "A-17" },
        });
    });

    it("drops the bookkeeping fields diagram-js adds at runtime", () => {
        expect(
            copyImportedElementRecord({ id: "shape_1", ...BOOKKEEPING }),
        ).toEqual({ id: "shape_1" });
    });

    it("returns a deep copy, so later changes to the input do not reach it", () => {
        const input = { id: "shape_1", "x-vendor": { tags: ["a"] } };

        const copy = copyImportedElementRecord(input);
        input["x-vendor"].tags.push("b");

        expect(copy).toEqual({ id: "shape_1", "x-vendor": { tags: ["a"] } });
    });

    // The import bounds the nesting it accepts (ADR DOC-4), but the copy
    // itself holds any depth, so its own stack never decides.
    it("keeps a 20,000-deep unknown field from import to export", () => {
        const notes = aNestedValue(20_000);

        const exported = exportedElementRecord(
            copyImportedElementRecord({ id: "shape_1", notes }),
        );

        let levels = 0;
        let shared = 0;
        let original: Record<string, unknown> | undefined = notes;
        let copied = exported["notes"] as Record<string, unknown> | undefined;
        for (; copied; levels++) {
            if (copied === original) shared++;
            copied = copied["a"] as Record<string, unknown> | undefined;
            original = original?.["a"] as Record<string, unknown> | undefined;
        }
        expect(Object.keys(exported)).toEqual(["id", "notes"]);
        expect(levels).toBe(20_000);
        expect(shared).toBe(0);
    });

    it("keeps a field named __proto__ as data, without changing the prototype", () => {
        const copy = copyImportedElementRecord(
            JSON.parse('{"id": "shape_1", "__proto__": {"polluted": true}}'),
        );

        expect(Object.getPrototypeOf(copy)).toBe(Object.prototype);
        expect(Object.keys(copy)).toEqual(["id", "__proto__"]);
    });
});

describe("copyWaypointRecord", () => {
    it("keeps every field of a waypoint and of its original, in the order the file lists them", () => {
        const copy = copyWaypointRecord({
            y: 2,
            curve: "smooth",
            original: { snapped: true, y: 4, x: 3 },
            x: 1,
            labels: "a waypoint field, not diagram-js bookkeeping",
        });

        expect(copy).toEqual({
            y: 2,
            curve: "smooth",
            original: { snapped: true, y: 4, x: 3 },
            x: 1,
            labels: "a waypoint field, not diagram-js bookkeeping",
        });
        expect(Object.keys(copy)).toEqual([
            "y",
            "curve",
            "original",
            "x",
            "labels",
        ]);
        expect(Object.keys(copy["original"] as object)).toEqual([
            "snapped",
            "y",
            "x",
        ]);
    });

    it("returns a deep copy, so later changes to the input do not reach it", () => {
        const input = { x: 1, y: 2, original: { x: 1, y: 2 } };

        const copy = copyWaypointRecord(input);
        input.original.x = 99;

        expect(copy).toEqual({ x: 1, y: 2, original: { x: 1, y: 2 } });
    });
});

describe("exportedElementRecord", () => {
    it("writes every field of an element record, the unknown ones included", () => {
        const record = {
            id: "connection_1",
            type: "domainStory:activity",
            name: "reads",
            number: 1,
            source: "shape_1",
            target: "shape_2",
            waypoints: [{ x: 1, y: 2, curve: "smooth" }],
            "x-vendor": "kept",
        };

        expect(exportedElementRecord(record)).toEqual(record);
    });

    it("never writes the keys import repair strips", () => {
        expect(
            exportedElementRecord({
                id: "shape_1",
                $type: "bpmn:Task",
                $descriptor: {},
                di: {},
                children: ["shape_2"],
            }),
        ).toEqual({ id: "shape_1" });
    });

    it("never writes the bookkeeping fields diagram-js adds at runtime", () => {
        expect(
            exportedElementRecord({ id: "shape_1", ...BOOKKEEPING }),
        ).toEqual({ id: "shape_1" });
    });

    it("leaves the live record untouched", () => {
        const live = { id: "shape_1", children: ["shape_2"] };

        exportedElementRecord(live);

        expect(live).toEqual({ id: "shape_1", children: ["shape_2"] });
    });
});

describe("replacementElementRecord", () => {
    it("gives the replacement the unknown fields of the element it replaces", () => {
        const record = replacementElementRecord(
            { type: "domainStory:actorSystem", name: "Alice" },
            {
                id: "alice",
                type: "domainStory:actorPerson",
                name: "Alice",
                "x-vendor": { ref: "A-17" },
            },
        );

        expect(record).toEqual({
            type: "domainStory:actorSystem",
            name: "Alice",
            "x-vendor": { ref: "A-17" },
        });
        expect(Object.keys(record)).toEqual(["type", "name", "x-vendor"]);
    });

    it("takes none of the known fields of the element it replaces", () => {
        expect(
            replacementElementRecord(
                { type: "domainStory:workObjectEmail" },
                {
                    id: "invoice",
                    type: "domainStory:workObjectDocument",
                    name: "Invoice",
                    text: "a note",
                    pickedColor: "#123456",
                    parent: "group_1",
                    number: 1,
                    multipleNumberAllowed: true,
                    x: 1,
                    y: 2,
                    width: 3,
                    height: 4,
                    source: "a",
                    target: "b",
                    waypoints: [],
                },
            ),
        ).toEqual({ type: "domainStory:workObjectEmail" });
    });

    it("takes neither the keys import repair strips nor diagram-js bookkeeping", () => {
        expect(
            replacementElementRecord(
                { type: "domainStory:actorSystem" },
                {
                    $type: "bpmn:Task",
                    $descriptor: {},
                    di: {},
                    children: ["shape_2"],
                    ...BOOKKEEPING,
                },
            ),
        ).toEqual({ type: "domainStory:actorSystem" });
    });

    it("copies the unknown fields deeply, so undoing the replacement keeps the original apart", () => {
        const replaced = { id: "alice", "x-vendor": { tags: ["a"] } };

        const record = replacementElementRecord({}, replaced) as Record<
            string,
            { tags: string[] }
        >;
        record["x-vendor"].tags.push("b");

        expect(replaced["x-vendor"].tags).toEqual(["a"]);
    });
});
