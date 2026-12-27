import { describe, expect, it } from "vitest";

import { aRefusal } from "../../../__tests__/helpers/aRefusal";
import { parseEgn } from "../egnParser";
import { validateRetainedGeometry } from "../elementRecordValidation";
import { importFixture } from "../../../__tests__/helpers/importFixture";
import { aStory } from "../../../__tests__/builders/aStory";
import { aNestedValue } from "../../../__tests__/builders/largeStories";
import { PointInTime } from "../scope";

/**
 * `stringPayload` marks the v1.x files whose `domain` and `dst` are JSON
 * strings.
 */
const LEGACY_FIXTURES = [
    {
        file: "dst_export_version_1_0_0.json",
        version: "1.0.0",
        stringPayload: true,
    },
    {
        file: "dst_export_version_1_1_0.json",
        version: "1.1.0",
        stringPayload: true,
    },
    {
        file: "dst_export_version_1_2_0.json",
        version: "1.2.0",
        stringPayload: true,
    },
    {
        file: "dst_export_version_1_3_0.json",
        version: "1.3.0",
        stringPayload: true,
    },
    {
        file: "dst_export_version_1_4_0.json",
        version: "1.4.0",
        stringPayload: true,
    },
    {
        file: "dst_export_version_1_5_0.json",
        version: "1.5.0",
        stringPayload: true,
    },
    {
        file: "dst_export_version_2_2_0.json",
        version: "2.2.0",
        stringPayload: false,
    },
] as const;

/**
 * Reading every historical export shape is a promise to users (ADR DOC-1); a
 * payload that matches no known shape must throw, not yield an empty story.
 */
describe("import compatibility across historical formats", () => {
    it.each(LEGACY_FIXTURES)(
        "normalizes legacy $file into 13 objects, version $version, and a decoded icon set",
        ({ file, version }) => {
            const { domainStory, iconSet } = parseEgn(importFixture(file));

            expect(domainStory.businessObjects).toHaveLength(13);
            expect(domainStory.version).toBe(version);
            expect(domainStory.description).toBe(`version ${version}`);
            expect(domainStory.title).toBe("");
            expect(domainStory.scope).toBeUndefined();
            // the {info}/{version} trailer is stripped: every kept element typed
            expect(
                domainStory.businessObjects.every((bo: any) => "type" in bo),
            ).toBe(true);

            // the icon set is decoded to a real object (not a raw string)
            expect(iconSet).toBeDefined();
            expect(iconSet!.name).toBe("default");
            expect(Object.keys(iconSet!.actors)).toHaveLength(3);
            expect(Object.keys(iconSet!.workObjects)).toHaveLength(6);
        },
    );

    it("parses the v4.0.0 format including title, description, and scope", () => {
        const { domainStory, iconSet } = parseEgn(
            importFixture("egn_export_version_4_0_0.json"),
        );

        expect(domainStory.businessObjects).toHaveLength(13);
        expect(domainStory.version).toBe("4.0.0");
        expect(domainStory.title).toBe("testTitle");
        expect(domainStory.description).toBe(
            "version 4.0.0 (implement new DomainStory model)",
        );
        expect(domainStory.scope).toEqual({
            granularity: "coarse-grained",
            pointInTime: "to-be",
            domainPurity: "digitalized",
        });
        expect(iconSet!.name).toBe("default");
    });

    // Shared harness fixture: if the parser rejected it, the browser smoke test
    // would fail for an unrelated reason.
    it("accepts the hand-authored cinema story fixture", () => {
        const { domainStory, iconSet } = parseEgn(
            importFixture("egn_cinema_story.egn.json"),
        );

        expect(domainStory.businessObjects).toHaveLength(7);
        expect(domainStory.version).toBe("4.0.0");
        expect(domainStory.title).toBe("Cinema");
        expect(domainStory.scope).toEqual({
            granularity: "coarse-grained",
            pointInTime: "to-be",
            domainPurity: "digitalized",
        });
        expect(iconSet!.name).toBe("default");
        expect(Object.keys(iconSet!.actors)).toHaveLength(3);
        expect(Object.keys(iconSet!.workObjects)).toHaveLength(6);
    });

    it("no longer throws on v1.x string payloads (regression for the raw-passthrough crash)", () => {
        for (const { file } of LEGACY_FIXTURES.filter(
            (fixture) => fixture.stringPayload,
        )) {
            expect(() => parseEgn(importFixture(file))).not.toThrow();
        }
    });
});

/** A valid actor record, as `aStory` writes it, for the shapes below. */
function actorRecord(id: string): Record<string, unknown> {
    return { type: "domainStory:actorPerson", id, x: 0, y: 0 };
}

/** The record the parser hands on for {@link actorRecord}. */
function parsedActor(id: string): Record<string, unknown> {
    return { ...actorRecord(id), name: "" };
}

const UNRECOGNIZED_FORMAT =
    "Unrecognized domain story file: expected an EGN v4 { iconSet, domainStory } object, a legacy { domain, dst } object, or a bare element array";

describe("the shapes of a domain story", () => {
    it("prefers the v4 domainStory over a legacy dst when both are present", () => {
        const { domainStory } = parseEgn({
            domainStory: {
                businessObjects: [actorRecord("1")],
                version: "4.0.0",
                title: "T",
                description: "D",
            },
            dst: [actorRecord("9")],
        });

        expect(domainStory).toStrictEqual({
            businessObjects: [parsedActor("1")],
            version: "4.0.0",
            title: "T",
            description: "D",
        });
    });

    it("decodes a stringified dst array (v1.x) and captures its trailer", () => {
        const dst = JSON.stringify([
            actorRecord("1"),
            { info: "desc" },
            { version: "1.2.0" },
        ]);

        const { domainStory } = parseEgn({ dst });

        expect(domainStory).toEqual({
            businessObjects: [parsedActor("1")],
            version: "1.2.0",
            title: "",
            description: "desc",
        });
    });

    it("captures the {info} and {version} trailer from an object dst array", () => {
        const { domainStory } = parseEgn({
            dst: [actorRecord("1"), { info: "hello" }, { version: "2.0.0" }],
        });

        expect(domainStory).toEqual({
            businessObjects: [parsedActor("1")],
            version: "2.0.0",
            title: "",
            description: "hello",
        });
    });

    it("keeps a `__proto__` field of a legacy dst element as a field", () => {
        const [element] = parseEgn(
            JSON.parse(
                '{"dst":[{"type":"domainStory:actorPerson","id":"a","x":0,"y":0,"__proto__":{"name":"inherited"}}]}',
            ),
        ).domainStory.businessObjects;

        expect(Object.getPrototypeOf(element)).toBe(Object.prototype);
        expect(Object.keys(element)).toEqual([
            "type",
            "id",
            "x",
            "y",
            "__proto__",
            "name",
        ]);
        expect(element.name).toBe("");
    });

    it("takes no known field of a legacy dst element from its `__proto__` field", () => {
        const legacy = JSON.parse(
            '{"dst":[{"type":"domainStory:actorPerson","x":1,"y":2,"__proto__":{"id":"ghost"}}]}',
        );

        expect(() => parseEgn(legacy)).toThrow(
            aRefusal("domainStory.businessObjects[0].id: expected a string"),
        );
    });

    it("skips the entries of a legacy dst array that are not objects", () => {
        const { domainStory } = parseEgn({
            dst: [null, 5, "text", actorRecord("1")],
        });

        expect(domainStory.businessObjects).toEqual([parsedActor("1")]);
    });

    it("reads a bare top-level array (oldest legacy format)", () => {
        const { domainStory } = parseEgn([
            actorRecord("1"),
            { version: "0.4.0" },
            { info: "old" },
        ]);

        expect(domainStory).toEqual({
            businessObjects: [parsedActor("1")],
            version: "0.4.0",
            title: "",
            description: "old",
        });
    });

    it("skips the entries of a bare array that carry no type, version or info", () => {
        const { domainStory } = parseEgn([
            null,
            5,
            { note: "kept nowhere" },
            actorRecord("1"),
        ]);

        expect(domainStory).toEqual({
            businessObjects: [parsedActor("1")],
            version: "?",
            title: "",
            description: "",
        });
    });

    it.each([
        ["a legacy dst array", { dst: [] }],
        ["a v4 domainStory", { domainStory: { businessObjects: [] } }],
        ["a bare element array", []],
    ])("yields a well-formed empty story for an empty %s", (_shape, parsed) => {
        expect(parseEgn(parsed).domainStory).toEqual({
            businessObjects: [],
            version: "?",
            title: "",
            description: "",
        });
    });

    // A silent empty story would let the import clear the canvas after a
    // host passes a wrong file.
    it.each([
        ["an empty object", {}],
        ["an object without a story key", { foo: 1 }],
        ["a string", "not a story"],
        ["a number", 42],
        ["null", null],
        [
            "a domainStory without businessObjects",
            { domainStory: { title: "businessObjects missing" } },
        ],
        ["a dst that decodes to an object", { dst: '{"not":"an array"}' }],
    ])("rejects %s instead of yielding an empty story", (_shape, parsed) => {
        expect(() => parseEgn(parsed)).toThrow(aRefusal(UNRECOGNIZED_FORMAT));
    });
});

describe("the icon set of a story document", () => {
    it("reads the v4 iconSet object as-is", () => {
        const { iconSet } = parseEgn({
            iconSet: { name: "n", actors: {}, workObjects: {} },
            domainStory: { businessObjects: [] },
        });

        expect(iconSet).toEqual({ name: "n", actors: {}, workObjects: {} });
    });

    it("decodes a stringified legacy domain instead of passing it through raw", () => {
        const domain = JSON.stringify({
            name: "d",
            actors: { A: "<svg/>" },
            workObjects: {},
        });

        expect(parseEgn({ domain, dst: [] }).iconSet).toEqual({
            name: "d",
            actors: { A: "<svg/>" },
            workObjects: {},
        });
    });

    it("decodes the oldest key, a stringified `config`", () => {
        // `{ config, dst }` is the original export shape; ignoring `config`
        // would import, and re-export, an empty icon set.
        const parsed = {
            config: JSON.stringify({
                name: "c",
                actors: { Person: "<svg/>" },
                workObjects: { Document: "<svg/>" },
            }),
            dst: [actorRecord("a")],
        };

        expect(parseEgn(parsed).iconSet).toEqual({
            name: "c",
            actors: { Person: "<svg/>" },
            workObjects: { Document: "<svg/>" },
        });
    });

    it("reads an object-valued `config` as-is", () => {
        const config = { name: "c", actors: {}, workObjects: {} };

        expect(parseEgn({ config, dst: [] }).iconSet).toEqual(config);
    });

    it("prefers iconSet over domain, and domain over config", () => {
        expect(
            parseEgn({
                iconSet: { name: "new", actors: {}, workObjects: {} },
                domain: '{"name":"old","actors":{},"workObjects":{}}',
                config: '{"name":"oldest","actors":{},"workObjects":{}}',
                dst: [],
            }).iconSet?.name,
        ).toBe("new");

        expect(
            parseEgn({
                domain: '{"name":"old","actors":{},"workObjects":{}}',
                config: '{"name":"oldest","actors":{},"workObjects":{}}',
                dst: [],
            }).iconSet?.name,
        ).toBe("old");
    });

    it("finds no icon set when no icon-set key is present", () => {
        expect(parseEgn([actorRecord("a")]).iconSet).toBeUndefined();
        expect(parseEgn({ dst: [] }).iconSet).toBeUndefined();
    });

    it("passes over an icon-set key that is null", () => {
        expect(
            parseEgn({
                iconSet: null,
                domain: { name: "old", actors: {}, workObjects: {} },
                dst: [],
            }).iconSet?.name,
        ).toBe("old");
        expect(
            parseEgn({ iconSet: null, domain: null, config: null, dst: [] })
                .iconSet,
        ).toBeUndefined();
    });

    it("names an icon set without a name with the empty string", () => {
        expect(
            parseEgn({ config: { actors: {}, workObjects: {} }, dst: [] })
                .iconSet,
        ).toStrictEqual({ name: "", actors: {}, workObjects: {} });
    });

    it("hands on icons that can be replaced and removed like any field", () => {
        const { iconSet } = parseEgn({
            iconSet: {
                name: "n",
                actors: { Person: "<svg/>" },
                workObjects: { Document: "<svg/>" },
            },
            dst: [],
        });

        for (const [icons, name] of [
            [iconSet?.actors, "Person"],
            [iconSet?.workObjects, "Document"],
        ] as const) {
            expect(Object.getOwnPropertyDescriptor(icons, name)).toEqual({
                value: "<svg/>",
                enumerable: true,
                writable: true,
                configurable: true,
            });
        }
    });

    it("keeps an icon named `__proto__` as an icon", () => {
        // Assigning a string to `__proto__` does nothing, so such an icon
        // would vanish from the icon set without an error.
        const { iconSet } = parseEgn(
            JSON.parse(
                '{"iconSet":{"name":"n","actors":{"__proto__":"<svg id=\\"a\\"/>"},' +
                    '"workObjects":{"__proto__":"<svg id=\\"w\\"/>"}},"dst":[]}',
            ),
        );

        expect(Object.keys(iconSet?.actors ?? {})).toEqual(["__proto__"]);
        expect(Object.keys(iconSet?.workObjects ?? {})).toEqual(["__proto__"]);
        expect(
            Object.getOwnPropertyDescriptor(iconSet?.actors, "__proto__")
                ?.value,
        ).toBe('<svg id="a"/>');
        expect(
            Object.getOwnPropertyDescriptor(iconSet?.workObjects, "__proto__")
                ?.value,
        ).toBe('<svg id="w"/>');
    });
});

describe("untrusted import validation", () => {
    /** Mutable on purpose: every row below breaks one field of it. */
    const validDocument = (): any =>
        aStory()
            .titled("title")
            .described("description")
            .actor("alice", { label: "actor" })
            .workObject("invoice", { label: "document" })
            .activity("alice", "invoice", { label: "does" })
            .toDocument({
                name: "test",
                actors: { Person: "<svg/>" },
                workObjects: { Document: "<svg/>" },
            });

    const ALICE = 'domainStory.businessObjects[0] (element "alice")';
    const INVOICE = 'domainStory.businessObjects[1] (element "invoice")';
    const ACTIVITY = 'domainStory.businessObjects[2] (element "activity_1")';

    it("accepts the valid document every row starts from", () => {
        const { domainStory, fieldOfElement } = parseEgn(validDocument());

        expect(() =>
            validateRetainedGeometry(
                domainStory.businessObjects,
                fieldOfElement,
            ),
        ).not.toThrow();
    });

    /** One row per field the parser validates, with the error it reports. */
    it.each<{ field: string; corrupt: (document: any) => void; error: string }>(
        [
            {
                field: "iconSet",
                corrupt: (document) => (document.iconSet = 5),
                error: "iconSet: expected an object",
            },
            {
                field: "iconSet as JSON text",
                corrupt: (document) => (document.iconSet = "{not json"),
                error: "iconSet: invalid JSON",
            },
            {
                field: "iconSet.name",
                corrupt: (document) => (document.iconSet.name = 7),
                error: "iconSet.name: expected a string",
            },
            {
                field: "iconSet.actors",
                corrupt: (document) => (document.iconSet.actors = []),
                error: "iconSet.actors: expected an object",
            },
            {
                field: "iconSet.workObjects",
                corrupt: (document) => (document.iconSet.workObjects = null),
                error: "iconSet.workObjects: expected an object",
            },
            {
                field: "an actor icon source",
                corrupt: (document) => (document.iconSet.actors.Person = 17),
                error: 'iconSet.actors["Person"]: expected an icon source string',
            },
            {
                field: "a work object icon source",
                corrupt: (document) =>
                    (document.iconSet.workObjects.Document = {}),
                error: 'iconSet.workObjects["Document"]: expected an icon source string',
            },
            {
                field: "the legacy story as JSON text",
                corrupt: (document) => {
                    delete document.domainStory;
                    document.dst = "[not json";
                },
                error: "domainStory: invalid JSON",
            },
            {
                field: "domainStory.title",
                corrupt: (document) => (document.domainStory.title = 42),
                error: "domainStory.title: expected a string",
            },
            {
                field: "domainStory.description",
                corrupt: (document) => (document.domainStory.description = []),
                error: "domainStory.description: expected a string",
            },
            {
                field: "domainStory.version",
                corrupt: (document) => (document.domainStory.version = 4),
                error: "domainStory.version: expected a string",
            },
            {
                field: "domainStory.scope",
                corrupt: (document) => (document.domainStory.scope = "wide"),
                error: "domainStory.scope: expected an object",
            },
            {
                field: "domainStory.scope.granularity",
                corrupt: (document) =>
                    (document.domainStory.scope = { granularity: 3 }),
                error: "domainStory.scope.granularity: expected a string",
            },
            {
                field: "domainStory.scope.pointInTime",
                corrupt: (document) =>
                    (document.domainStory.scope = {
                        pointInTime: ["eventually"],
                    }),
                error: "domainStory.scope.pointInTime: expected a string",
            },
            {
                field: "domainStory.scope.domainPurity",
                corrupt: (document) =>
                    (document.domainStory.scope = { domainPurity: true }),
                error: "domainStory.scope.domainPurity: expected a string",
            },
            {
                field: "an element record",
                corrupt: (document) =>
                    (document.domainStory.businessObjects[0] = "alice"),
                error: "domainStory.businessObjects[0]: expected an object",
            },
            {
                field: "a missing element id",
                corrupt: (document) =>
                    delete document.domainStory.businessObjects[0].id,
                error: "domainStory.businessObjects[0].id: expected a string",
            },
            {
                field: "an empty element id",
                corrupt: (document) =>
                    (document.domainStory.businessObjects[0].id = ""),
                error: "domainStory.businessObjects[0].id: expected a non-empty string",
            },
            {
                field: "a duplicate element id",
                corrupt: (document) =>
                    (document.domainStory.businessObjects[1].id = "alice"),
                error: 'domainStory.businessObjects[1] (element "alice").id: duplicate element id "alice"',
            },
            {
                field: "a reserved element id",
                corrupt: (document) =>
                    (document.domainStory.businessObjects[0].id =
                        "__implicitroot_0"),
                error: 'domainStory.businessObjects[0] (element "__implicitroot_0").id: reserved element id "__implicitroot_0"',
            },
            {
                field: "a missing element type",
                corrupt: (document) =>
                    delete document.domainStory.businessObjects[0].type,
                error: "domainStory.businessObjects[0].type: expected a string",
            },
            {
                field: "an element type outside domain stories",
                corrupt: (document) =>
                    (document.domainStory.businessObjects[0].type =
                        "bpmn:Task"),
                error: `${ALICE}.type: unsupported element type "bpmn:Task"`,
            },
            {
                field: "an unknown element type",
                corrupt: (document) =>
                    (document.domainStory.businessObjects[0].type =
                        "domainStory:surprise"),
                error: `${ALICE}.type: unsupported element type "domainStory:surprise"`,
            },
            {
                field: "a label",
                corrupt: (document) =>
                    (document.domainStory.businessObjects[0].name = 3),
                error: `${ALICE}.name: expected a string`,
            },
            {
                field: "an annotation text",
                corrupt: (document) =>
                    (document.domainStory.businessObjects[0].text = false),
                error: `${ALICE}.text: expected a string`,
            },
            {
                field: "a picked color",
                corrupt: (document) =>
                    (document.domainStory.businessObjects[0].pickedColor = 255),
                error: `${ALICE}.pickedColor: expected a string`,
            },
            {
                field: "the group of a member",
                corrupt: (document) =>
                    (document.domainStory.businessObjects[0].parent = {}),
                error: `${ALICE}.parent: expected a string`,
            },
            {
                field: "the members of a group",
                corrupt: (document) =>
                    (document.domainStory.businessObjects[0].children = [1]),
                error: `${ALICE}.children: expected an array of strings`,
            },
            {
                field: "one member of a group",
                corrupt: (document) =>
                    (document.domainStory.businessObjects[0].children = [
                        "invoice",
                        1,
                    ]),
                error: `${ALICE}.children: expected an array of strings`,
            },
            {
                field: "a sequence number",
                corrupt: (document) =>
                    (document.domainStory.businessObjects[2].number = "1"),
                error: `${ACTIVITY}.number: expected a finite number`,
            },
            {
                field: "the parallel-activities allowance",
                corrupt: (document) =>
                    (document.domainStory.businessObjects[2].multipleNumberAllowed =
                        "yes"),
                error: `${ACTIVITY}.multipleNumberAllowed: expected a boolean`,
            },
            {
                field: "a missing activity source",
                corrupt: (document) =>
                    delete document.domainStory.businessObjects[2].source,
                error: `${ACTIVITY}.source: expected a string`,
            },
            {
                field: "an empty activity target",
                corrupt: (document) =>
                    (document.domainStory.businessObjects[2].target = ""),
                error: `${ACTIVITY}.target: expected a non-empty string`,
            },
            {
                field: "a shape x",
                corrupt: (document) =>
                    (document.domainStory.businessObjects[0].x = Number.NaN),
                error: `${ALICE}.x: expected a finite number`,
            },
            {
                field: "a shape y",
                corrupt: (document) =>
                    delete document.domainStory.businessObjects[1].y,
                error: `${INVOICE}.y: expected a finite number`,
            },
            {
                field: "a shape x past the largest 32-bit float",
                corrupt: (document) =>
                    (document.domainStory.businessObjects[0].x = 3.402823466385289e38),
                error: `${ALICE}.x: expected a number from -3.4028234663852886e+38 to 3.4028234663852886e+38`,
            },
            {
                field: "a shape y past the smallest 32-bit float",
                corrupt: (document) =>
                    (document.domainStory.businessObjects[1].y =
                        -3.402823466385289e38),
                error: `${INVOICE}.y: expected a number from -3.4028234663852886e+38 to 3.4028234663852886e+38`,
            },
            {
                field: "a shape width",
                corrupt: (document) =>
                    (document.domainStory.businessObjects[0].width = 0),
                error: `${ALICE}.width: expected a positive number`,
            },
            {
                field: "a shape height",
                corrupt: (document) =>
                    (document.domainStory.businessObjects[1].height = -75),
                error: `${INVOICE}.height: expected a positive number`,
            },
            {
                field: "a shape width that is no number",
                corrupt: (document) =>
                    (document.domainStory.businessObjects[0].width = "75"),
                error: `${ALICE}.width: expected a finite number`,
            },
            {
                field: "an infinite shape height",
                corrupt: (document) =>
                    (document.domainStory.businessObjects[1].height = Infinity),
                error: `${INVOICE}.height: expected a finite number`,
            },
        ],
    )("rejects a malformed $field", ({ corrupt, error }) => {
        const document = validDocument();
        corrupt(document);

        expect(() => parseEgn(document)).toThrow(aRefusal(error));
    });

    /**
     * Drawing hands a position to SVG as 32-bit floats, which throws past
     * them (ADR DOC-2). Drawing a size or a waypoint past them does not.
     */
    it("takes a position at either end of the 32-bit floats, and a size and a waypoint past them", () => {
        const document = validDocument();
        const [alice, invoice, activity] = document.domainStory.businessObjects;
        Object.assign(alice, {
            x: 3.4028234663852886e38,
            y: -3.4028234663852886e38,
        });
        Object.assign(invoice, { width: 1e308, height: 1e308 });
        activity.waypoints[0].x = 1e308;
        activity.waypoints[1].y = -1e308;

        const { domainStory, fieldOfElement } = parseEgn(document);

        expect(() =>
            validateRetainedGeometry(
                domainStory.businessObjects,
                fieldOfElement,
            ),
        ).not.toThrow();
        expect(domainStory.businessObjects[0]).toMatchObject({
            x: 3.4028234663852886e38,
            y: -3.4028234663852886e38,
        });
    });

    /**
     * Connection geometry is checked only after import repair has dropped
     * dangling connections, so these rows parse first.
     */
    it.each<{ field: string; corrupt: (activity: any) => void; error: string }>(
        [
            {
                field: "waypoint list",
                corrupt: (activity) => (activity.waypoints = [{ x: 1, y: 2 }]),
                error: 'element "activity_1".waypoints: retained connections require at least two waypoints',
            },
            {
                field: "missing waypoint list",
                corrupt: (activity) => delete activity.waypoints,
                error: 'element "activity_1".waypoints: retained connections require at least two waypoints',
            },
            {
                field: "waypoint",
                corrupt: (activity) => (activity.waypoints[0] = [175, 137]),
                error: 'element "activity_1".waypoints[0]: expected an object',
            },
            {
                field: "waypoint x",
                corrupt: (activity) => (activity.waypoints[0].x = "175"),
                error: 'element "activity_1".waypoints[0].x: expected a finite number',
            },
            {
                field: "waypoint y",
                corrupt: (activity) => (activity.waypoints[1].y = Infinity),
                error: 'element "activity_1".waypoints[1].y: expected a finite number',
            },
            {
                field: "original waypoint",
                corrupt: (activity) => (activity.waypoints[0].original = 1),
                error: 'element "activity_1".waypoints[0].original: expected an object',
            },
            {
                field: "original waypoint x",
                corrupt: (activity) =>
                    (activity.waypoints[1].original.x = null),
                error: 'element "activity_1".waypoints[1].original.x: expected a finite number',
            },
            {
                field: "original waypoint y",
                corrupt: (activity) => delete activity.waypoints[0].original.y,
                error: 'element "activity_1".waypoints[0].original.y: expected a finite number',
            },
        ],
    )("rejects a malformed retained $field", ({ corrupt, error }) => {
        const document = validDocument();
        corrupt(document.domainStory.businessObjects[2]);
        const { domainStory, fieldOfElement } = parseEgn(document);

        expect(() =>
            validateRetainedGeometry(
                domainStory.businessObjects,
                fieldOfElement,
            ),
        ).toThrow(aRefusal(error));
    });

    /**
     * Import repair may change an element's bounds after parsing, as when a
     * legacy annotation's sequence number becomes its height, so the parsed
     * record is corrupted here.
     */
    it.each<{ field: string; corrupt: (element: any) => void; error: string }>([
        {
            field: "x",
            corrupt: (element) => (element.x = NaN),
            error: 'element "invoice".x: expected a finite number',
        },
        {
            field: "y",
            corrupt: (element) => delete element.y,
            error: 'element "invoice".y: expected a finite number',
        },
        {
            field: "width",
            corrupt: (element) => (element.width = 0),
            error: 'element "invoice".width: expected a positive number',
        },
        {
            field: "height",
            corrupt: (element) => (element.height = -5),
            error: 'element "invoice".height: expected a positive number',
        },
    ])("rejects a malformed retained element $field", ({ corrupt, error }) => {
        const { domainStory, fieldOfElement } = parseEgn(validDocument());
        corrupt(domainStory.businessObjects[1]);

        expect(() =>
            validateRetainedGeometry(
                domainStory.businessObjects,
                fieldOfElement,
            ),
        ).toThrow(aRefusal(error));
    });

    it("permits malformed geometry on a dangling connection that repair drops", () => {
        const document = validDocument();
        document.domainStory.businessObjects[2].waypoints = [{ x: 1, y: 2 }];
        document.domainStory.businessObjects[2].target = "missing";

        expect(parseEgn(document).domainStory.businessObjects).toHaveLength(3);
    });

    it.each([true, false])(
        "accepts the parallel-activities allowance %s and hands it on",
        (allowed) => {
            const document = validDocument();
            document.domainStory.businessObjects[2].multipleNumberAllowed =
                allowed;

            const activity: any =
                parseEgn(document).domainStory.businessObjects[2];

            expect(activity.multipleNumberAllowed).toBe(allowed);
        },
    );

    it("drops imported diagram-js bookkeeping while preserving compatible business data", () => {
        const document = validDocument();
        Object.assign(document.domainStory.businessObjects[0], {
            get: "hostile",
            set: "hostile",
            $instanceOf: "hostile",
            labels: ["hostile"],
            businessData: { owner: "team" },
        });

        const element = parseEgn(document).domainStory
            .businessObjects[0] as any;
        expect(element).not.toHaveProperty("get");
        expect(element).not.toHaveProperty("set");
        expect(element).not.toHaveProperty("$instanceOf");
        expect(element).not.toHaveProperty("labels");
        expect(element.businessData).toEqual({ owner: "team" });
    });
});

const ICON_SET = {
    name: "test",
    actors: { Person: "<svg/>" },
    workObjects: { Document: "<svg/>" },
};

/**
 * The import bounds the nesting of a story document at 1,000 levels, the
 * document itself being level 1 (ADR DOC-4). The preparation checks the
 * document as read; a level written as JSON text is decoded here, so the
 * parser checks what it decodes, at the level the text stands at.
 */
describe("values nested in a level written as JSON text", () => {
    const legacyDocument = (envelope: Record<string, unknown>): unknown => ({
        domain: { name: "", actors: {}, workObjects: {} },
        dst: [],
        ...envelope,
    });
    const iconSetText = (extra: unknown): string =>
        JSON.stringify({ name: "", actors: {}, workObjects: {}, extra });
    const storyText = (notes: unknown): string =>
        JSON.stringify([
            { id: "alice", type: "domainStory:actorPerson", x: 0, y: 0, notes },
        ]);

    it("reads a legacy icon set text with a value nested 1,000 levels deep", () => {
        // The text stands at level 2 and `extra` at level 3, so 998 levels
        // of it reach level 1,000.
        const { unknownFields } = parseEgn(
            legacyDocument({ domain: iconSetText(aNestedValue(998)) }),
        );

        expect(Object.keys(unknownFields.iconSet)).toEqual(["extra"]);
    });

    it("rejects a legacy icon set text with a value nested 1,001 levels deep", () => {
        expect(() =>
            parseEgn(
                legacyDocument({ domain: iconSetText(aNestedValue(999)) }),
            ),
        ).toThrow(
            aRefusal(
                "iconSet.extra.a.a: a value nested more than 1000 levels deep",
            ),
        );
    });

    it("rejects a legacy story text with a value nested 1,001 levels deep", () => {
        expect(() =>
            parseEgn(legacyDocument({ dst: storyText(aNestedValue(998)) })),
        ).toThrow(
            aRefusal(
                "domainStory[0].notes.a: a value nested more than 1000 levels deep",
            ),
        );
    });
});

/**
 * diagram-js keeps its elements in a plain object, so an id that every
 * JavaScript object already has as a property cannot be added there.
 */
describe("element ids that name a property of every object", () => {
    it.each([
        "toString",
        "constructor",
        "__proto__",
        "hasOwnProperty",
        "valueOf",
        "isPrototypeOf",
        "propertyIsEnumerable",
        "toLocaleString",
        "__defineGetter__",
        "__lookupSetter__",
    ])("rejects the element id %s with an error that names it", (id) => {
        const document: any = JSON.parse(
            JSON.stringify(
                aStory()
                    .actor("alice")
                    .workObject("invoice")
                    .activity("alice", "invoice")
                    .toDocument(ICON_SET),
            ).replaceAll('"invoice"', JSON.stringify(id)),
        );

        expect(() => parseEgn(document)).toThrow(
            aRefusal(
                `domainStory.businessObjects[1] (element ${JSON.stringify(id)}).id: reserved element id ${JSON.stringify(id)}, a name every JavaScript object already has`,
            ),
        );
    });

    it("still accepts an id that only resembles one", () => {
        const document = aStory()
            .actor("toString2")
            .actor("Constructor")
            .actor("proto")
            .toDocument(ICON_SET);

        expect(
            parseEgn(document).domainStory.businessObjects.map(
                (element) => element.id,
            ),
        ).toEqual(["toString2", "Constructor", "proto"]);
    });
});

/**
 * The parser repairs nothing (ADR DOC-2): it accepts what import repair
 * makes usable and hands it on as the story document states it.
 */
describe("story metadata that import repair reads", () => {
    const v4Document = (): any =>
        aStory()
            .titled("Invoicing")
            .described("How an invoice is paid")
            .scoped({ pointInTime: PointInTime.TO_BE })
            .actor("alice")
            .toDocument(ICON_SET);

    it.each(["title", "description"])(
        "accepts a null %s and hands it on",
        (field) => {
            const document = v4Document();
            document.domainStory[field] = null;

            expect((parseEgn(document).domainStory as any)[field]).toBeNull();
        },
    );

    it("accepts a null scope and hands it on", () => {
        const document = v4Document();
        document.domainStory.scope = null;

        const { domainStory, unknownFields } = parseEgn(document);

        expect(domainStory.scope).toBeNull();
        expect(unknownFields.scope).toEqual({});
    });

    // JSON holds no undefined, but a document a host built may.
    it("takes a scope of undefined as no scope", () => {
        const document = aStory().toDocument({
            name: "",
            actors: {},
            workObjects: {},
        }) as any;
        document.domainStory.scope = undefined;

        expect(parseEgn(document).domainStory.scope).toBeUndefined();
    });

    it("accepts null scope values and hands them on", () => {
        const document = v4Document();
        document.domainStory.scope = {
            granularity: null,
            pointInTime: null,
            domainPurity: null,
        };

        expect(parseEgn(document).domainStory.scope).toEqual({
            granularity: null,
            pointInTime: null,
            domainPurity: null,
        });
    });

    it("accepts scope values it does not know and hands them on as they stand", () => {
        const document = v4Document();
        document.domainStory.scope = {
            granularity: "space-level",
            pointInTime: "as-was",
            domainPurity: "hybrid",
        };

        expect(parseEgn(document).domainStory.scope).toEqual({
            granularity: "space-level",
            pointInTime: "as-was",
            domainPurity: "hybrid",
        });
    });

    it("still rejects a null version", () => {
        const document = v4Document();
        document.domainStory.version = null;

        expect(() => parseEgn(document)).toThrow(
            aRefusal("domainStory.version: expected a string"),
        );
    });
});

/**
 * Every level a story document has keeps the fields the parser does not read;
 * a level an older format lacks has nothing to keep (ADR DOC-4).
 */
describe("unknown fields", () => {
    const v4Document = (): any => {
        const document: any = aStory()
            .titled("title")
            .scoped({ pointInTime: PointInTime.TO_BE })
            .actor("alice", { label: "Alice" })
            .workObject("invoice", { label: "Invoice" })
            .activity("alice", "invoice", { label: "writes" })
            .toDocument({
                name: "set",
                actors: { Person: "<svg/>" },
                workObjects: { Document: "<svg/>" },
            });
        document["x-vendor-envelope"] = "kept";
        document.iconSet["x-vendor-icons"] = { license: "CC-BY" };
        document.domainStory["x-vendor-story"] = ["kept", 1];
        document.domainStory.scope["x-vendor-scope"] = null;
        return document;
    };

    it("keeps the unknown fields of the envelope, domainStory, scope and iconSet of a v4 file", () => {
        expect(parseEgn(v4Document()).unknownFields).toEqual({
            envelope: { "x-vendor-envelope": "kept" },
            domainStory: { "x-vendor-story": ["kept", 1] },
            scope: { "x-vendor-scope": null },
            iconSet: { "x-vendor-icons": { license: "CC-BY" } },
        });
    });

    it("still reads the known fields beside them", () => {
        const { domainStory, iconSet } = parseEgn(v4Document());

        expect(domainStory.title).toBe("title");
        expect(domainStory.scope).toEqual({ pointInTime: "to-be" });
        expect(iconSet).toEqual({
            name: "set",
            actors: { Person: "<svg/>" },
            workObjects: { Document: "<svg/>" },
        });
    });

    it("finds nothing to keep in a v4 file without unknown fields or scope", () => {
        const document = aStory().actor("alice").toDocument({
            actors: {},
            workObjects: {},
        });

        expect(parseEgn(document).unknownFields).toEqual({
            envelope: {},
            domainStory: {},
            scope: {},
            iconSet: {},
        });
    });

    it("keeps an element's unknown fields on its record", () => {
        const document = v4Document();
        document.domainStory.businessObjects[0]["x-vendor-element"] = {
            ref: "A-17",
        };

        const alice = parseEgn(document).domainStory.businessObjects[0] as any;

        expect(alice["x-vendor-element"]).toEqual({ ref: "A-17" });
    });

    it("keeps the unknown fields of a waypoint and of its original", () => {
        const document = v4Document();
        const activity = document.domainStory.businessObjects[2];
        activity.waypoints = [
            { x: 1, y: 2, curve: "smooth" },
            { x: 3, y: 4, original: { x: 5, y: 6, snapped: true } },
        ];
        const { domainStory, fieldOfElement } = parseEgn(document);

        validateRetainedGeometry(domainStory.businessObjects, fieldOfElement);

        expect((domainStory.businessObjects[2] as any).waypoints).toEqual([
            { x: 1, y: 2, curve: "smooth" },
            { x: 3, y: 4, original: { x: 5, y: 6, snapped: true } },
        ]);
    });

    it("validates a known field beside unknown ones as before", () => {
        const document = v4Document();
        document.domainStory.scope.pointInTime = 1;

        expect(() => parseEgn(document)).toThrow(
            aRefusal("domainStory.scope.pointInTime: expected a string"),
        );
    });

    it("keeps the unknown fields of a legacy { domain, dst } envelope and its icon set", () => {
        const document: any = importFixture("dst_export_version_2_2_0.json");
        document["x-vendor-envelope"] = "kept";
        document.domain["x-vendor-icons"] = "kept";

        expect(parseEgn(document).unknownFields).toEqual({
            envelope: { "x-vendor-envelope": "kept" },
            domainStory: {},
            scope: {},
            iconSet: { "x-vendor-icons": "kept" },
        });
    });

    it("keeps the unknown fields of a v1.x icon set written as JSON text", () => {
        const document: any = importFixture("dst_export_version_1_5_0.json");
        const iconSet = JSON.parse(document.domain);
        iconSet["x-vendor-icons"] = "kept";
        document.domain = JSON.stringify(iconSet);

        expect(parseEgn(document).unknownFields.iconSet).toEqual({
            "x-vendor-icons": "kept",
        });
    });

    it("keeps the unknown fields of the oldest `config` icon set", () => {
        const document = {
            config: { actors: {}, workObjects: {}, "x-vendor-icons": "kept" },
            dst: [],
        };

        expect(parseEgn(document).unknownFields.iconSet).toEqual({
            "x-vendor-icons": "kept",
        });
    });

    it("keeps the unknown fields of a legacy dst that holds a v4 domain story", () => {
        const document = {
            dst: { businessObjects: [], "x-vendor-story": "kept" },
        };

        expect(parseEgn(document).unknownFields.domainStory).toEqual({
            "x-vendor-story": "kept",
        });
    });

    it("finds no envelope, domain story, scope or icon set in a bare element array", () => {
        const document = [
            {
                id: "shape_1",
                type: "domainStory:actorPerson",
                x: 0,
                y: 0,
                "x-vendor-element": "kept",
            },
            { version: "0.4.0" },
        ];

        const { unknownFields, domainStory } = parseEgn(document);

        expect(unknownFields).toEqual({
            envelope: {},
            domainStory: {},
            scope: {},
            iconSet: {},
        });
        expect(
            (domainStory.businessObjects[0] as any)["x-vendor-element"],
        ).toBe("kept");
    });
});
