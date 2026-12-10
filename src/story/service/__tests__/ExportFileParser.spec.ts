import { describe, expect, it } from "vitest";
import {
    extractDomainStory,
    extractIconSetConfiguration,
    parseExportFile,
    validateRetainedGeometry,
} from "../ExportFileParser";
import { importFixture } from "../../../__tests__/helpers/importFixture";
import { aStory } from "../../../__tests__/builders/aStory";
import { PointInTime } from "../../domain/scope";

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
            const { domainStory, iconSetConfiguration } = parseExportFile(
                importFixture(file),
            );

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
            expect(iconSetConfiguration).toBeDefined();
            expect(iconSetConfiguration!.name).toBe("default");
            expect(Object.keys(iconSetConfiguration!.actors)).toHaveLength(3);
            expect(Object.keys(iconSetConfiguration!.workObjects)).toHaveLength(
                6,
            );
        },
    );

    it("parses the v4.0.0 format including title, description, and scope", () => {
        const { domainStory, iconSetConfiguration } = parseExportFile(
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
        expect(iconSetConfiguration!.name).toBe("default");
    });

    // Shared harness fixture: if the parser rejected it, the browser smoke test
    // would fail for an unrelated reason.
    it("accepts the hand-authored cinema story fixture", () => {
        const { domainStory, iconSetConfiguration } = parseExportFile(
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
        expect(iconSetConfiguration!.name).toBe("default");
        expect(Object.keys(iconSetConfiguration!.actors)).toHaveLength(3);
        expect(Object.keys(iconSetConfiguration!.workObjects)).toHaveLength(6);
    });

    it("no longer throws on v1.x string payloads (regression for the raw-passthrough crash)", () => {
        for (const { file } of LEGACY_FIXTURES.filter(
            (fixture) => fixture.stringPayload,
        )) {
            expect(() => parseExportFile(importFixture(file))).not.toThrow();
        }
    });
});

describe("extractDomainStory", () => {
    it("prefers the v4 domainStory over a legacy dst when both are present", () => {
        const story = extractDomainStory({
            domainStory: {
                businessObjects: [{ type: "a", id: "1" }],
                version: "4.0.0",
                title: "T",
                description: "D",
            },
            dst: [{ type: "x", id: "9" }],
        });

        expect(story.version).toBe("4.0.0");
        expect(story.businessObjects).toEqual([{ type: "a", id: "1" }]);
    });

    it("decodes a stringified dst array (v1.x) and captures its trailer", () => {
        const dst = JSON.stringify([
            { type: "actor", id: "1" },
            { info: "desc" },
            { version: "1.2.0" },
        ]);

        const story = extractDomainStory({ dst });

        expect(story.businessObjects).toEqual([{ type: "actor", id: "1" }]);
        expect(story.description).toBe("desc");
        expect(story.version).toBe("1.2.0");
    });

    it("captures the {info} and {version} trailer from an object dst array", () => {
        const story = extractDomainStory({
            dst: [
                { type: "actor", id: "1" },
                { info: "hello" },
                { version: "2.0.0" },
            ],
        });

        expect(story.businessObjects).toHaveLength(1);
        expect(story.description).toBe("hello");
        expect(story.version).toBe("2.0.0");
    });

    it("keeps a `__proto__` field of a legacy dst element as a field", () => {
        const [element] = extractDomainStory(
            JSON.parse(
                '{"dst":[{"type":"domainStory:actorPerson","id":"a","__proto__":{"name":"inherited"}}]}',
            ),
        ).businessObjects;

        expect(Object.getPrototypeOf(element)).toBe(Object.prototype);
        expect(Object.keys(element)).toEqual(["type", "id", "__proto__"]);
        expect((element as any).name).toBeUndefined();
    });

    it("takes no known field of a legacy dst element from its `__proto__` field", () => {
        const legacy = JSON.parse(
            '{"dst":[{"type":"domainStory:actorPerson","x":1,"y":2,"__proto__":{"id":"ghost"}}]}',
        );

        expect(() => parseExportFile(legacy)).toThrow(
            new Error("domainStory.businessObjects[0].id: expected a string"),
        );
    });

    it("reads a bare top-level array (oldest legacy format)", () => {
        const story = extractDomainStory([
            { type: "actor", id: "1" },
            { version: "0.4.0" },
            { info: "old" },
        ]);

        expect(story.businessObjects).toHaveLength(1);
        expect(story.version).toBe("0.4.0");
        expect(story.description).toBe("old");
    });

    it("yields a well-formed empty story for legitimately empty files", () => {
        const emptyShapes = [
            { dst: [] },
            { domainStory: { businessObjects: [] } },
            [],
        ];

        for (const parsed of emptyShapes) {
            const story = extractDomainStory(parsed);

            expect(story.businessObjects).toEqual([]);
            expect(story.version).toBe("?");
            expect(story.title).toBe("");
            expect(story.description).toBe("");
        }
    });

    it("rejects payloads matching no known shape instead of yielding an empty story", () => {
        // a silent empty story would let the importer clear the canvas after
        // a host passes a wrong file
        const unrecognizedPayloads = [
            {},
            { foo: 1 },
            "not a story",
            42,
            null,
            { domainStory: { title: "businessObjects missing" } },
            { dst: '{"not":"an array"}' },
        ];

        for (const parsed of unrecognizedPayloads) {
            expect(() => extractDomainStory(parsed)).toThrow(
                /Unrecognized domain story file/,
            );
        }
    });
});

describe("extractIconSetConfiguration", () => {
    it("reads the v4 iconSet object as-is", () => {
        const config = extractIconSetConfiguration({
            iconSet: { name: "n", actors: {}, workObjects: {} },
        });

        expect(config).toEqual({ name: "n", actors: {}, workObjects: {} });
    });

    it("decodes a stringified legacy domain instead of passing it through raw", () => {
        const domain = JSON.stringify({
            name: "d",
            actors: { A: "<svg/>" },
            workObjects: {},
        });

        expect(extractIconSetConfiguration({ domain })).toEqual({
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
            dst: [{ type: "domainStory:actorPerson" }],
        };

        expect(extractIconSetConfiguration(parsed)).toEqual({
            name: "c",
            actors: { Person: "<svg/>" },
            workObjects: { Document: "<svg/>" },
        });
    });

    it("reads an object-valued `config` as-is", () => {
        const config = { name: "c", actors: {}, workObjects: {} };

        expect(extractIconSetConfiguration({ config })).toEqual(config);
    });

    it("prefers iconSet over domain, and domain over config", () => {
        expect(
            extractIconSetConfiguration({
                iconSet: { name: "new", actors: {}, workObjects: {} },
                domain: '{"name":"old","actors":{},"workObjects":{}}',
                config: '{"name":"oldest","actors":{},"workObjects":{}}',
            })!.name,
        ).toBe("new");

        expect(
            extractIconSetConfiguration({
                domain: '{"name":"old","actors":{},"workObjects":{}}',
                config: '{"name":"oldest","actors":{},"workObjects":{}}',
            })!.name,
        ).toBe("old");
    });

    it("returns undefined when no icon-set key is present", () => {
        expect(extractIconSetConfiguration([{ type: "a" }])).toBeUndefined();
        expect(extractIconSetConfiguration({})).toBeUndefined();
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
        const { domainStory } = parseExportFile(validDocument());

        expect(() =>
            validateRetainedGeometry(domainStory.businessObjects),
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
                field: "a work-object icon source",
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
                error: `${ALICE}.type: unsupported element family "bpmn:Task"`,
            },
            {
                field: "an unknown element type",
                corrupt: (document) =>
                    (document.domainStory.businessObjects[0].type =
                        "domainStory:surprise"),
                error: `${ALICE}.type: unsupported element family "domainStory:surprise"`,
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
                field: "a sequence number",
                corrupt: (document) =>
                    (document.domainStory.businessObjects[2].number = "1"),
                error: `${ACTIVITY}.number: expected a finite number`,
            },
            {
                field: "the multiple-number allowance",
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
        ],
    )("rejects a malformed $field", ({ corrupt, error }) => {
        const document = validDocument();
        corrupt(document);

        expect(() => parseExportFile(document)).toThrow(new Error(error));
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
        const { domainStory } = parseExportFile(document);

        expect(() =>
            validateRetainedGeometry(domainStory.businessObjects),
        ).toThrow(new Error(error));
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
        const { domainStory } = parseExportFile(validDocument());
        corrupt(domainStory.businessObjects[1]);

        expect(() =>
            validateRetainedGeometry(domainStory.businessObjects),
        ).toThrow(new Error(error));
    });

    it("permits malformed geometry on a dangling connection that repair drops", () => {
        const document = validDocument();
        document.domainStory.businessObjects[2].waypoints = [{ x: 1, y: 2 }];
        document.domainStory.businessObjects[2].target = "missing";

        expect(
            parseExportFile(document).domainStory.businessObjects,
        ).toHaveLength(3);
    });

    it("drops imported diagram-js bookkeeping while preserving compatible business data", () => {
        const document = validDocument();
        Object.assign(document.domainStory.businessObjects[0], {
            get: "hostile",
            set: "hostile",
            $instanceOf: "hostile",
            labels: ["hostile"],
            businessData: { owner: "team" },
        });

        const element = parseExportFile(document).domainStory
            .businessObjects[0] as any;
        expect(element).not.toHaveProperty("get");
        expect(element).not.toHaveProperty("set");
        expect(element).not.toHaveProperty("$instanceOf");
        expect(element).not.toHaveProperty("labels");
        expect(element.businessData).toEqual({ owner: "team" });
    });
});

/**
 * Every level a story document has keeps the fields the parser does not read;
 * a level an older format lacks has nothing to keep (ADR DOC-4).
 */
/**
 * diagram-js keeps its elements in a plain object, so an id that every
 * JavaScript object already has as a property cannot be added there.
 */
const ICON_SET = {
    name: "test",
    actors: { Person: "<svg/>" },
    workObjects: { Document: "<svg/>" },
};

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

        expect(() => parseExportFile(document)).toThrow(
            new Error(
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
            parseExportFile(document).domainStory.businessObjects.map(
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

            expect(
                (parseExportFile(document).domainStory as any)[field],
            ).toBeNull();
        },
    );

    it("accepts a null scope and hands it on", () => {
        const document = v4Document();
        document.domainStory.scope = null;

        const { domainStory, unknownFields } = parseExportFile(document);

        expect(domainStory.scope).toBeNull();
        expect(unknownFields.scope).toEqual({});
    });

    it("accepts null scope values and hands them on", () => {
        const document = v4Document();
        document.domainStory.scope = {
            granularity: null,
            pointInTime: null,
            domainPurity: null,
        };

        expect(parseExportFile(document).domainStory.scope).toEqual({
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

        expect(parseExportFile(document).domainStory.scope).toEqual({
            granularity: "space-level",
            pointInTime: "as-was",
            domainPurity: "hybrid",
        });
    });

    it("still rejects a null version", () => {
        const document = v4Document();
        document.domainStory.version = null;

        expect(() => parseExportFile(document)).toThrow(
            new Error("domainStory.version: expected a string"),
        );
    });
});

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
        expect(parseExportFile(v4Document()).unknownFields).toEqual({
            envelope: { "x-vendor-envelope": "kept" },
            domainStory: { "x-vendor-story": ["kept", 1] },
            scope: { "x-vendor-scope": null },
            iconSet: { "x-vendor-icons": { license: "CC-BY" } },
        });
    });

    it("still reads the known fields beside them", () => {
        const { domainStory, iconSetConfiguration } =
            parseExportFile(v4Document());

        expect(domainStory.title).toBe("title");
        expect(domainStory.scope).toEqual({ pointInTime: "to-be" });
        expect(iconSetConfiguration).toEqual({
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

        expect(parseExportFile(document).unknownFields).toEqual({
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

        const alice = parseExportFile(document).domainStory
            .businessObjects[0] as any;

        expect(alice["x-vendor-element"]).toEqual({ ref: "A-17" });
    });

    it("keeps the unknown fields of a waypoint and of its original", () => {
        const document = v4Document();
        const activity = document.domainStory.businessObjects[2];
        activity.waypoints = [
            { x: 1, y: 2, curve: "smooth" },
            { x: 3, y: 4, original: { x: 5, y: 6, snapped: true } },
        ];
        const { domainStory } = parseExportFile(document);

        validateRetainedGeometry(domainStory.businessObjects);

        expect((domainStory.businessObjects[2] as any).waypoints).toEqual([
            { x: 1, y: 2, curve: "smooth" },
            { x: 3, y: 4, original: { x: 5, y: 6, snapped: true } },
        ]);
    });

    it("validates a known field beside unknown ones as before", () => {
        const document = v4Document();
        document.domainStory.scope.pointInTime = 1;

        expect(() => parseExportFile(document)).toThrow(
            new Error("domainStory.scope.pointInTime: expected a string"),
        );
    });

    it("keeps the unknown fields of a legacy { domain, dst } envelope and its icon set", () => {
        const document: any = importFixture("dst_export_version_2_2_0.json");
        document["x-vendor-envelope"] = "kept";
        document.domain["x-vendor-icons"] = "kept";

        expect(parseExportFile(document).unknownFields).toEqual({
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

        expect(parseExportFile(document).unknownFields.iconSet).toEqual({
            "x-vendor-icons": "kept",
        });
    });

    it("keeps the unknown fields of the oldest `config` icon set", () => {
        const document = {
            config: { actors: {}, workObjects: {}, "x-vendor-icons": "kept" },
            dst: [],
        };

        expect(parseExportFile(document).unknownFields.iconSet).toEqual({
            "x-vendor-icons": "kept",
        });
    });

    it("keeps the unknown fields of a legacy dst that holds a v4 domain story", () => {
        const document = {
            dst: { businessObjects: [], "x-vendor-story": "kept" },
        };

        expect(parseExportFile(document).unknownFields.domainStory).toEqual({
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

        const { unknownFields, domainStory } = parseExportFile(document);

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
