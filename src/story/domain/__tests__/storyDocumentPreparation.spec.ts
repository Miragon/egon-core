import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { aRefusal } from "../../../__tests__/helpers/aRefusal";
import { refusalOf } from "../storyDocumentRefusal";
import {
    assertImportable,
    prepareStoryDocument,
    type PreparedStoryDocument,
    type ResolvableIconNames,
} from "../storyDocumentPreparation";
import type { IconSetExportConfiguration } from "../iconSet";
import { createStoryDocument } from "../storyDocument";
import {
    type FixtureName,
    importFixture,
} from "../../../__tests__/helpers/importFixture";
import {
    aGroupChain,
    aNestedValue,
} from "../../../__tests__/builders/largeStories";

// Vitest injects __dirname even though this file is ESM.
const FIXTURE_FOLDER = resolve(__dirname, "../../../__tests__/fixtures");

const NO_ICON_NAMES: ResolvableIconNames = () => new Set<string>();

type JsonRecord = Record<string, unknown>;

const ACTOR = "domainStory:actorPerson";
const WORK_OBJECT = "domainStory:workObjectDocument";
const ACTIVITY = "domainStory:activity";
const ANNOTATION_LINK = "domainStory:connection";
const GROUP = "domainStory:group";
const ANNOTATION = "domainStory:textAnnotation";

const TWO_POINTS = [
    { x: 75, y: 37 },
    { x: 200, y: 37 },
];

function actor(id: string, fields: JsonRecord = {}): JsonRecord {
    return { id, type: ACTOR, name: "", x: 0, y: 0, ...fields };
}

function workObject(id: string, fields: JsonRecord = {}): JsonRecord {
    return { id, type: WORK_OBJECT, name: "", x: 200, y: 0, ...fields };
}

function group(id: string, fields: JsonRecord = {}): JsonRecord {
    return { id, type: GROUP, name: "", x: -50, y: -50, ...fields };
}

function annotation(id: string, fields: JsonRecord = {}): JsonRecord {
    return {
        id,
        type: ANNOTATION,
        name: "",
        text: "",
        x: 0,
        y: 200,
        ...fields,
    };
}

function activity(
    id: string,
    source: string,
    target: string,
    fields: JsonRecord = {},
): JsonRecord {
    return {
        id,
        type: ACTIVITY,
        name: "",
        source,
        target,
        waypoints: structuredClone(TWO_POINTS),
        ...fields,
    };
}

/** An EGN v4.0.0 story document around `businessObjects`. */
function storyDocument(
    businessObjects: readonly JsonRecord[],
    domainStory: JsonRecord = {},
    envelope: JsonRecord = {},
): JsonRecord {
    return {
        iconSet: { name: "test", actors: {}, workObjects: {} },
        domainStory: {
            businessObjects,
            title: "Title",
            description: "Description",
            version: "4.0.0",
            ...domainStory,
        },
        ...envelope,
    };
}

/**
 * `depth` groups, `g0` outermost and each `g<n>` lying in `g<n-1>`, with
 * `outermost` fields on `g0`.
 */
function groupChain(depth: number, outermost: JsonRecord = {}): JsonRecord[] {
    const [first, ...rest] = aGroupChain(
        depth,
        "outermost-first",
    ) as unknown as JsonRecord[];
    return [{ ...first, ...outermost }, ...rest];
}

function prepare(document: unknown): PreparedStoryDocument {
    return prepareStoryDocument(document, NO_ICON_NAMES);
}

function fieldsOf(record: unknown): JsonRecord {
    return record as JsonRecord;
}

function recordById(
    prepared: PreparedStoryDocument,
    id: string,
): JsonRecord | undefined {
    const record = [...prepared.elements, ...prepared.connections].find(
        (entry) => entry.id === id,
    )?.record;
    return record && fieldsOf(record);
}

function idsOf(records: readonly { readonly id: string }[]): string[] {
    return records.map((record) => record.id);
}

function deepFreeze<T>(value: T): T {
    if (value !== null && typeof value === "object") {
        Object.values(value).forEach(deepFreeze);
        Object.freeze(value);
    }
    return value;
}

/** The glossary's element type of a record type. */
function elementTypeOf(type: string): string {
    const elementTypes: readonly [string, string][] = [
        ["domainStory:actor", "actor"],
        ["domainStory:workObject", "work object"],
        ["domainStory:activity", "activity"],
        ["domainStory:connection", "annotation link"],
        ["domainStory:group", "group"],
        ["domainStory:textAnnotation", "annotation"],
    ];
    return elementTypes.find(([prefix]) => type.startsWith(prefix))![1];
}

function elementTypeCounts(
    prepared: PreparedStoryDocument,
): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const { type } of [...prepared.elements, ...prepared.connections]) {
        const elementType = elementTypeOf(type);
        counts[elementType] = (counts[elementType] ?? 0) + 1;
    }
    return counts;
}

function groupIds(prepared: PreparedStoryDocument): Record<string, string> {
    return Object.fromEntries(
        prepared.elements
            .filter((element) => element.groupId !== undefined)
            .map((element) => [element.id, element.groupId!]),
    );
}

interface FixtureExpectation {
    readonly version: string;
    readonly elementTypes: Record<string, number>;
    readonly removedConnectionIds: readonly string[];
    readonly groupIds: Record<string, string>;
}

const LEGACY_STORY = {
    actor: 3,
    "work object": 3,
    activity: 6,
    group: 1,
};

/** The members of the one group of the v1.x fixtures. */
const LEGACY_GROUP_MEMBERS = {
    shape_8939: "shape_1683",
    shape_0469: "shape_1683",
    shape_2543: "shape_1683",
};

/** Every story document in the fixture folder; the listing below guards it. */
const FIXTURES: Record<FixtureName, FixtureExpectation> = {
    "dst_export_version_1_0_0.json": {
        version: "1.0.0",
        elementTypes: LEGACY_STORY,
        removedConnectionIds: [],
        groupIds: LEGACY_GROUP_MEMBERS,
    },
    "dst_export_version_1_1_0.json": {
        version: "1.1.0",
        elementTypes: LEGACY_STORY,
        removedConnectionIds: [],
        groupIds: LEGACY_GROUP_MEMBERS,
    },
    "dst_export_version_1_2_0.json": {
        version: "1.2.0",
        elementTypes: LEGACY_STORY,
        removedConnectionIds: [],
        groupIds: LEGACY_GROUP_MEMBERS,
    },
    "dst_export_version_1_3_0.json": {
        version: "1.3.0",
        elementTypes: LEGACY_STORY,
        removedConnectionIds: [],
        groupIds: LEGACY_GROUP_MEMBERS,
    },
    "dst_export_version_1_4_0.json": {
        version: "1.4.0",
        elementTypes: LEGACY_STORY,
        removedConnectionIds: [],
        groupIds: LEGACY_GROUP_MEMBERS,
    },
    "dst_export_version_1_5_0.json": {
        version: "1.5.0",
        elementTypes: LEGACY_STORY,
        removedConnectionIds: [],
        groupIds: LEGACY_GROUP_MEMBERS,
    },
    "dst_export_version_2_2_0.json": {
        version: "2.2.0",
        elementTypes: LEGACY_STORY,
        removedConnectionIds: [],
        groupIds: {},
    },
    "egn_export_version_4_0_0.json": {
        version: "4.0.0",
        elementTypes: LEGACY_STORY,
        removedConnectionIds: [],
        groupIds: {},
    },
    "egn_cinema_story.egn.json": {
        version: "4.0.0",
        elementTypes: { actor: 2, "work object": 2, activity: 3 },
        removedConnectionIds: [],
        groupIds: {},
    },
    "egonio_annotations_and_nested_groups.egn": {
        version: "4.0.0-dev",
        elementTypes: {
            actor: 2,
            "work object": 1,
            activity: 2,
            annotation: 2,
            "annotation link": 2,
            group: 2,
        },
        removedConnectionIds: [],
        groupIds: {
            shape_0854: "shape_8057",
            shape_2890: "shape_8057",
            shape_4604: "shape_8057",
            shape_5719: "shape_0854",
        },
    },
    "egonio_parallel_activities_without_scope.egn": {
        version: "4.0.0-dev",
        elementTypes: { actor: 2, "work object": 2, activity: 3 },
        removedConnectionIds: [],
        groupIds: {},
    },
    "egonio_uploaded_icons.egn": {
        version: "4.0.0-dev",
        elementTypes: { actor: 1, "work object": 1, activity: 1 },
        removedConnectionIds: [],
        groupIds: {},
    },
};

const FIXTURE_NAMES = Object.keys(FIXTURES) as FixtureName[];

describe("prepareStoryDocument over every fixture (ADR DOC-1)", () => {
    // The .egn.svg fixture embeds the same story document as
    // egonio_uploaded_icons.egn, which the table covers already.
    it("covers every story document in the fixture folder", () => {
        const storyDocuments = readdirSync(FIXTURE_FOLDER).filter((file) =>
            /\.(json|egn)$/.test(file),
        );

        expect([...FIXTURE_NAMES].sort()).toEqual(storyDocuments.sort());
    });

    it.each(FIXTURE_NAMES)("prepares %s", (name) => {
        const expected = FIXTURES[name];

        const prepared = prepare(importFixture(name));

        expect(prepared.metadata.version).toBe(expected.version);
        expect(elementTypeCounts(prepared)).toEqual(expected.elementTypes);
        expect(idsOf(prepared.removedConnections)).toEqual(
            expected.removedConnectionIds,
        );
        expect(groupIds(prepared)).toEqual(expected.groupIds);
    });

    it.each(FIXTURE_NAMES)(
        "prepares %s into a story that can be drawn",
        (name) => {
            const prepared = prepare(importFixture(name));
            const elementIds = idsOf(prepared.elements);
            const allIds = [...elementIds, ...idsOf(prepared.connections)];

            expect(new Set(allIds).size).toBe(allIds.length);
            for (const connection of prepared.connections) {
                expect(elementIds).toContain(connection.sourceId);
                expect(elementIds).toContain(connection.targetId);
                expect(connection.waypoints.length).toBeGreaterThanOrEqual(2);
                for (const point of connection.waypoints) {
                    expect(Number.isFinite(point.x)).toBe(true);
                    expect(Number.isFinite(point.y)).toBe(true);
                }
            }
            prepared.elements.forEach((element, index) => {
                if (element.groupId === undefined) return;
                const groupIndex = elementIds.indexOf(element.groupId);
                expect(groupIndex).toBeGreaterThanOrEqual(0);
                expect(groupIndex).toBeLessThan(index);
                expect(prepared.elements[groupIndex].type).toBe(GROUP);
            });
        },
    );

    it.each(FIXTURE_NAMES)(
        "prepares %s without changing the deep-frozen story document",
        (name) => {
            const document = deepFreeze(importFixture(name));
            const before = importFixture(name);

            prepare(document);

            expect(document).toEqual(before);
        },
    );
});

describe("prepareStoryDocument input", () => {
    it("reads a story document given as JSON text", () => {
        const prepared = prepare(
            JSON.stringify(
                storyDocument([actor("alice")], { title: "From text" }),
            ),
        );

        expect(prepared.metadata.title).toBe("From text");
        expect(idsOf(prepared.elements)).toEqual(["alice"]);
    });

    it("passes over a hole a host left in its list of elements", () => {
        const elements = [actor("first"), actor("removed"), actor("last")];
        delete elements[1];

        expect(idsOf(prepare(storyDocument(elements)).elements)).toEqual([
            "first",
            "last",
        ]);
    });

    it("never changes a deep-frozen story document", () => {
        const document = deepFreeze(
            storyDocument([
                actor("alice", { $type: "Element", children: [] }),
                group("office", { parent: "ghost" }),
                annotation("note", { number: 57 }),
                activity("lost", "alice", "ghost"),
                activity("kept", "alice", "note"),
            ]),
        );
        const before = structuredClone(document);

        prepare(document);

        expect(document).toEqual(before);
    });

    it("returns fresh records that two preparations never share", () => {
        const given = [
            actor("alice"),
            workObject("invoice"),
            activity("sends", "alice", "invoice"),
            activity("lost", "alice", "ghost"),
        ];
        const document = storyDocument(given);

        const first = prepare(document);
        const second = prepare(document);

        const recordsOf = (prepared: PreparedStoryDocument) => [
            ...prepared.elements.map((element) => element.record),
            ...prepared.connections.map((connection) => connection.record),
            ...prepared.removedConnections,
        ];
        const pointsOf = (prepared: PreparedStoryDocument) =>
            prepared.connections.flatMap((connection) => connection.waypoints);
        for (const record of recordsOf(first)) {
            expect(recordsOf(second)).not.toContain(record);
            expect(given).not.toContain(record);
        }
        const givenPoints = given.flatMap(
            (record) => (record["waypoints"] as unknown[] | undefined) ?? [],
        );
        for (const point of pointsOf(first)) {
            expect(pointsOf(second)).not.toContain(point);
            expect(givenPoints).not.toContain(point);
        }
    });
});

/** Story documents the import rejects, with the message it throws. */
const REJECTED_DOCUMENTS: readonly {
    readonly what: string;
    readonly document: JsonRecord;
    readonly message: string;
}[] = [
    {
        what: "a value that is no story document",
        document: { stories: [] },
        message:
            "Unrecognized domain story file: expected an EGN v4 { iconSet, domainStory } object, a legacy { domain, dst } object, or a bare element array",
    },
    {
        what: "two elements with one id",
        document: storyDocument([actor("alice"), workObject("alice")]),
        message:
            'domainStory.businessObjects[1] (element "alice").id: duplicate element id "alice"',
    },
    {
        what: "a retained activity without waypoints",
        document: storyDocument([
            actor("alice"),
            workObject("invoice"),
            activity("sends", "alice", "invoice", { waypoints: [] }),
        ]),
        message:
            'element "sends".waypoints: retained connections require at least two waypoints',
    },
    {
        what: "a waypoint off the plane",
        document: storyDocument([
            actor("alice"),
            workObject("invoice"),
            activity("sends", "alice", "invoice", {
                waypoints: [{ x: Number.NaN, y: 0 }, TWO_POINTS[1]],
            }),
        ]),
        message: 'element "sends".waypoints[0].x: expected a finite number',
    },
    {
        // The document, domainStory, businessObjects and the element record
        // are levels 1 to 4, so 997 levels of notes reach level 1,001.
        what: "a story document with a value nested 1,001 levels deep",
        document: storyDocument([actor("alice", { notes: aNestedValue(997) })]),
        message:
            "domainStory.businessObjects[0].notes: a value nested more than 1000 levels deep",
    },
    {
        what: "a value nested 1,001 levels deep before what the parser rejects",
        document: { stories: [aNestedValue(999)] },
        message: "stories[0].a.a: a value nested more than 1000 levels deep",
    },
    {
        what: "a chain of 1,001 groups",
        document: storyDocument(groupChain(1001)),
        message:
            'element "g1000".parent: the group lies in "g999" at nesting depth 1001, deeper than 1000',
    },
    ...[0, -1].map((legacyHeight) => ({
        what: `an annotation without a height whose legacy height is ${legacyHeight}`,
        document: storyDocument([
            annotation("note", { width: 100, number: legacyHeight }),
        ]),
        message: 'element "note".height: expected a positive number',
    })),
];

describe("prepareStoryDocument rejections", () => {
    it("refuses JSON text that does not parse, with the message of the engine", () => {
        const text = "{ not json";
        let engineMessage = "";
        try {
            JSON.parse(text);
        } catch (error) {
            engineMessage = (error as SyntaxError).message;
        }

        const refusal = refusalOf(() => prepare(text));

        expect(refusal).toMatchObject({ reason: "invalid-json", path: [] });
        expect(refusal?.message).toBe(engineMessage);
        expect(engineMessage).not.toBe("");
    });

    it("prepares a story document with a value nested 1,000 levels deep", () => {
        const prepared = prepare(
            storyDocument([actor("alice", { notes: aNestedValue(996) })]),
        );

        expect(Object.keys(prepared.elements[0].record)).toContain("notes");
    });

    it("checks the nesting of a story document given as JSON text", () => {
        expect(() =>
            prepare(JSON.stringify({ stories: [aNestedValue(999)] })),
        ).toThrow(
            aRefusal(
                "stories[0].a.a: a value nested more than 1000 levels deep",
            ),
        );
    });

    // diagram-js removes a group by recursing once per level of nesting
    // (ADR EDT-9), so a deeper story could be drawn but not edited.
    it("imports a chain of 1,000 groups", () => {
        const prepared = prepare(
            storyDocument([
                ...groupChain(1000),
                actor("clerk", { parent: "g999" }),
            ]),
        );

        expect(prepared.elements).toHaveLength(1001);
        expect(groupIds(prepared)["g999"]).toBe("g998");
        expect(groupIds(prepared)["clerk"]).toBe("g999");
    });

    it("a group whose group reference does not resolve does not count: it lies on the background", () => {
        const prepared = prepare(
            storyDocument(groupChain(1000, { parent: "ghost" })),
        );

        expect(groupIds(prepared)["g0"]).toBeUndefined();
        expect(groupIds(prepared)["g999"]).toBe("g998");
    });

    it("a group on a cycle lies on the background, so the cycle counts once", () => {
        const prepared = prepare(
            storyDocument([
                ...groupChain(1000, { parent: "loop" }),
                group("loop", { parent: "g0" }),
            ]),
        );

        expect(groupIds(prepared)["g0"]).toBeUndefined();
        expect(groupIds(prepared)["g999"]).toBe("g998");
    });

    it("rejects a group past the limit under a group whose own group reference does not resolve", () => {
        expect(() =>
            prepare(storyDocument(groupChain(1001, { parent: "ghost" }))),
        ).toThrow(
            aRefusal(
                'element "g1000".parent: the group lies in "g999" at nesting depth 1001, deeper than 1000',
            ),
        );
    });

    it.each(REJECTED_DOCUMENTS)("rejects $what", ({ document, message }) => {
        expect(() => prepare(document)).toThrow(aRefusal(message));
    });
});

/**
 * An export writes EGN 4, where an element record lies at level 4, so its
 * field reaches level 1,000 with 996 levels of nesting in every format. The
 * legacy formats hold the record at level 2 or 3 (ADR DOC-4).
 */
describe("the nesting bound counts the levels of the EGN 4 text an export writes", () => {
    const LEGACY_FORMATS: readonly (readonly [
        string,
        (records: readonly JsonRecord[]) => unknown,
    ])[] = [
        ["a bare element array", (records) => records],
        ["a legacy dst array", (records) => ({ dst: records })],
        [
            "a legacy dst array written as JSON text",
            (records) => ({ dst: JSON.stringify(records) }),
        ],
        ["a domainStory array", (records) => ({ domainStory: records })],
    ];
    const tooDeep = (field: string) =>
        aRefusal(
            `element ${field}: a value nested more than 1000 levels deep once written as EGN 4`,
        );

    describe.each(LEGACY_FORMATS)("in %s", (_format, write) => {
        it("prepares an element with a field that reaches level 1,000 there", () => {
            const prepared = prepare(
                write([actor("alice", { notes: aNestedValue(996) })]),
            );

            expect(Object.keys(recordById(prepared, "alice")!)).toContain(
                "notes",
            );
        });

        it("rejects an element with a field that reaches level 1,001 there, though the document as read is within the bound", () => {
            expect(() =>
                prepare(
                    write([
                        actor("alice"),
                        actor("bob", { notes: aNestedValue(997) }),
                    ]),
                ),
            ).toThrow(tooDeep('"bob".notes'));
        });

        it("rejects an activity with a waypoint field that reaches level 1,001 there", () => {
            // The waypoints lie at level 5, a waypoint at 6, its field at 7.
            const withCurve = (levels: number) =>
                write([
                    actor("alice"),
                    workObject("invoice"),
                    activity("sends", "alice", "invoice", {
                        waypoints: [
                            TWO_POINTS[0],
                            { ...TWO_POINTS[1], curve: aNestedValue(levels) },
                        ],
                    }),
                ]);

            expect(prepare(withCurve(994)).connections).toHaveLength(1);
            expect(() => prepare(withCurve(995))).toThrow(
                tooDeep('"sends".waypoints'),
            );
        });

        it("does not count what the export never writes: a stripped field and a removed activity", () => {
            const prepared = prepare(
                write([
                    actor("alice", { di: aNestedValue(997) }),
                    activity("lost", "alice", "ghost", {
                        notes: aNestedValue(997),
                    }),
                ]),
            );

            expect(idsOf(prepared.elements)).toEqual(["alice"]);
            expect(idsOf(prepared.removedConnections)).toEqual(["lost"]);
        });
    });

    it("counts the levels outside the element records as read, because they stay where they are", () => {
        const withOrigin = (levels: number) => ({
            dst: [],
            origin: aNestedValue(levels),
        });
        const withIconSetField = (levels: number) => ({
            domain: {
                actors: {},
                workObjects: {},
                extra: aNestedValue(levels),
            },
            dst: [],
        });

        const { unknownFields } = prepare(withOrigin(999)).metadata;
        expect(Object.keys(unknownFields.envelope)).toEqual(["origin"]);
        expect(() => prepare(withOrigin(1000))).toThrow(
            aRefusal("origin.a.a.a: a value nested more than 1000 levels deep"),
        );
        const { unknownFields: kept } = prepare(withIconSetField(998)).metadata;
        expect(Object.keys(kept.iconSet)).toEqual(["extra"]);
        expect(() => prepare(withIconSetField(999))).toThrow(
            aRefusal(
                "domain.extra.a.a: a value nested more than 1000 levels deep",
            ),
        );
    });
});

describe("assertImportable", () => {
    it.each(REJECTED_DOCUMENTS)(
        "throws for $what, as prepareStoryDocument does",
        ({ document, message }) => {
            expect(() => assertImportable(document)).toThrow(aRefusal(message));
        },
    );

    it("accepts a story document the import accepts, with a dangling activity it would drop", () => {
        expect(
            assertImportable(
                storyDocument([
                    actor("alice"),
                    activity("lost", "alice", "ghost", { waypoints: [] }),
                ]),
            ),
        ).toBeUndefined();
    });

    it("accepts an icon name with whitespace that no icon set holds, as icon names never decide acceptance", () => {
        expect(
            assertImportable(
                storyDocument([
                    actor("alice", { type: "domainStory:actor Nowhere " }),
                ]),
            ),
        ).toBeUndefined();
    });

    it("never changes a deep-frozen story document", () => {
        const document = deepFreeze(
            storyDocument([
                actor("alice", { $type: "Element", children: [] }),
                annotation("note", { number: 57 }),
                activity("lost", "alice", "ghost"),
            ]),
        );
        const before = structuredClone(document);

        assertImportable(document);

        expect(document).toEqual(before);
    });
});

describe("prepareStoryDocument repair order", () => {
    it("prunes before it repairs sequence numbers, so a dropped activity reserves none", () => {
        const prepared = prepare(
            storyDocument([
                actor("alice"),
                workObject("invoice"),
                activity("lost", "alice", "ghost", { number: 1 }),
                activity("sends", "alice", "invoice"),
            ]),
        );

        expect(recordById(prepared, "sends")?.["number"]).toBe(1);
        expect(idsOf(prepared.removedConnections)).toEqual(["lost"]);
    });

    it("prunes before it checks geometry, so a dangling activity without waypoints is dropped", () => {
        const prepared = prepare(
            storyDocument([
                actor("alice"),
                activity("lost", "alice", "ghost", { waypoints: undefined }),
            ]),
        );

        expect(idsOf(prepared.removedConnections)).toEqual(["lost"]);
        expect(idsOf(prepared.connections)).toEqual([]);
    });

    it("strips BPMN leftovers before it prunes, so a dropped activity carries none", () => {
        const prepared = prepare(
            storyDocument([
                actor("alice"),
                activity("lost", "alice", "ghost", {
                    $type: "Element",
                    $descriptor: {},
                    di: {},
                }),
            ]),
        );

        expect(prepared.removedConnections).toEqual([
            activity("lost", "alice", "ghost"),
        ]);
    });

    it("takes a legacy annotation height before it checks geometry", () => {
        expect(() =>
            prepare(storyDocument([annotation("note", { number: -1 })])),
        ).toThrow(
            aRefusal('element "note".height: expected a positive number'),
        );
    });

    it("takes a legacy annotation height before the default size", () => {
        const prepared = prepare(
            storyDocument([annotation("note", { number: 57 })]),
        );

        expect(prepared.elements[0].height).toBe(57);
        expect(prepared.elements[0].record).toEqual(
            annotation("note", { height: 57 }),
        );
    });

    it("hands the icon set of the story document to the icon names, once", () => {
        const received: (IconSetExportConfiguration | undefined)[] = [];
        const document = storyDocument(
            [actor("alice")],
            {},
            {
                iconSet: {
                    name: "office",
                    actors: { Person: "<svg/>" },
                    workObjects: { Document: "<svg/>" },
                },
            },
        );

        prepareStoryDocument(document, (documentIconSet) => {
            received.push(documentIconSet);
            return new Set();
        });

        expect(received).toEqual([
            {
                name: "office",
                actors: { Person: "<svg/>" },
                workObjects: { Document: "<svg/>" },
            },
        ]);
    });

    it("hands no icon set to the icon names for a story document that states none", () => {
        const received: (IconSetExportConfiguration | undefined)[] = [];

        prepareStoryDocument([actor("alice")], (documentIconSet) => {
            received.push(documentIconSet);
            return new Set();
        });

        expect(received).toEqual([undefined]);
    });

    it.each([
        { names: ["Bank-Clerk"], type: "domainStory:actorBank-Clerk" },
        { names: [], type: "domainStory:actorBank Clerk" },
    ])(
        "hyphenates a spaced icon name only when the icon names hold it: $names",
        ({ names, type }) => {
            const prepared = prepareStoryDocument(
                storyDocument([
                    actor("clerk", { type: "domainStory:actorBank Clerk" }),
                ]),
                () => new Set(names),
            );

            expect(prepared.elements[0].type).toBe(type);
            expect(prepared.elements[0].record.type).toBe(type);
        },
    );

    it.each([
        { version: "0.5.0", type: "domainStory:workObjectDocument" },
        { version: "0.6.0", type: "domainStory:workObject" },
    ])(
        "renames a pre-0.5 work object type in a story document of version $version to $type",
        ({ version, type }) => {
            const prepared = prepare(
                storyDocument(
                    [workObject("letter", { type: "domainStory:workObject" })],
                    { version },
                ),
            );

            expect(prepared.elements[0].type).toBe(type);
        },
    );
});

describe("prepareStoryDocument reports only the repair that loses data (ADR DOC-2)", () => {
    const damaged = (domainStory: JsonRecord) =>
        storyDocument(
            [
                actor("clerk", {
                    type: "domainStory:actorBank Clerk",
                    $type: "Element",
                    $descriptor: {},
                    di: {},
                }),
                actor("visitor", { parent: "ghost" }),
                workObject("letter", { type: "domainStory:workObject" }),
                workObject("chat", { type: "domainStory:workObjectBubble" }),
                annotation("note", { number: 57 }),
                group("a", { parent: "b" }),
                group("b", { parent: "a" }),
                activity("missing", "clerk", "letter"),
                activity("zero", "clerk", "chat", { number: 0 }),
                activity("fraction", "clerk", "letter", { number: 1.5 }),
                activity("huge", "clerk", "chat", { number: 1e9 }),
                activity("reply", "letter", "chat", { number: 4 }),
            ],
            { version: "0.4.0", ...domainStory },
        );

    it.each([
        { scope: null, expected: undefined },
        {
            scope: { granularity: null, pointInTime: "someday" },
            expected: { pointInTime: "someday" },
        },
    ])(
        "repairs every other damage silently, scope $scope",
        ({ scope, expected }) => {
            const prepared = prepareStoryDocument(
                damaged({ title: null, description: null, scope }),
                () => new Set(["Bank-Clerk"]),
            );

            expect(prepared.removedConnections).toEqual([]);
            expect(
                prepared.elements.map(({ id, type, groupId }) => ({
                    id,
                    type,
                    groupId,
                })),
            ).toEqual([
                { id: "a", type: GROUP, groupId: undefined },
                { id: "b", type: GROUP, groupId: undefined },
                {
                    id: "clerk",
                    type: "domainStory:actorBank-Clerk",
                    groupId: undefined,
                },
                { id: "visitor", type: ACTOR, groupId: undefined },
                { id: "letter", type: WORK_OBJECT, groupId: undefined },
                {
                    id: "chat",
                    type: "domainStory:workObjectConversation",
                    groupId: undefined,
                },
                { id: "note", type: ANNOTATION, groupId: undefined },
            ]);
            expect(recordById(prepared, "clerk")).not.toHaveProperty("$type");
            expect(recordById(prepared, "visitor")).not.toHaveProperty(
                "parent",
            );
            expect(recordById(prepared, "note")).toEqual(
                annotation("note", { height: 57 }),
            );
            expect(
                prepared.connections.map(({ id, record }) => [
                    id,
                    fieldsOf(record)["number"],
                ]),
            ).toEqual([
                ["missing", 1],
                ["zero", 2],
                ["fraction", 3],
                ["huge", 4],
                ["reply", null],
            ]);
            expect(prepared.metadata).toEqual({
                title: "",
                description: "",
                version: "0.4.0",
                ...(expected ? { scope: expected } : {}),
                unknownFields: {
                    envelope: {},
                    domainStory: {},
                    scope: {},
                    iconSet: {},
                },
            });
        },
    );

    it("reports every dangling connection with its unknown fields, in document order", () => {
        const prepared = prepare(
            storyDocument([
                actor("alice"),
                workObject("invoice"),
                activity("toNowhere", "alice", "ghost", {
                    number: 3,
                    legacyNote: { kept: true },
                }),
                activity("sends", "alice", "invoice"),
                {
                    id: "link",
                    type: ANNOTATION_LINK,
                    name: "",
                    source: "lostNote",
                    target: "invoice",
                    reviewer: "Ada",
                },
            ]),
        );

        expect(prepared.removedConnections).toEqual([
            activity("toNowhere", "alice", "ghost", {
                number: 3,
                legacyNote: { kept: true },
            }),
            {
                id: "link",
                type: ANNOTATION_LINK,
                name: "",
                source: "lostNote",
                target: "invoice",
                reviewer: "Ada",
            },
        ]);
        expect(idsOf(prepared.connections)).toEqual(["sends"]);
    });
});

describe("prepareStoryDocument unknown fields (ADR DOC-4)", () => {
    it("keeps the unknown fields of every level", () => {
        const prepared = prepare(
            storyDocument(
                [
                    actor("alice", { reviewer: "Ada" }),
                    workObject("invoice"),
                    activity("sends", "alice", "invoice", {
                        waypoints: [
                            {
                                x: 75,
                                y: 37,
                                bend: "soft",
                                original: { x: 70, y: 37, docked: true },
                            },
                            { x: 200, y: 37 },
                        ],
                    }),
                ],
                {
                    scope: { granularity: "kite-level", reviewedBy: "Ada" },
                    board: { column: 2 },
                },
                {
                    iconSet: {
                        name: "office",
                        actors: {},
                        workObjects: {},
                        origin: "upload",
                    },
                    exportedBy: "egon.io",
                },
            ),
        );

        expect(prepared.metadata.unknownFields).toEqual({
            envelope: { exportedBy: "egon.io" },
            domainStory: { board: { column: 2 } },
            scope: { reviewedBy: "Ada" },
            iconSet: { origin: "upload" },
        });
        expect(recordById(prepared, "alice")?.["reviewer"]).toBe("Ada");
        expect(prepared.connections[0].waypoints).toEqual([
            {
                x: 75,
                y: 37,
                bend: "soft",
                original: { x: 70, y: 37, docked: true },
            },
            { x: 200, y: 37 },
        ]);
    });

    it("lets egn_export_version_4_0_0.json be written again as it was, without the BPMN leftovers", () => {
        const fixture = importFixture<{
            iconSet: IconSetExportConfiguration;
            domainStory: { businessObjects: JsonRecord[] } & JsonRecord;
        }>("egn_export_version_4_0_0.json");
        const prepared = prepare(fixture);
        const documentOrder = fixture.domainStory.businessObjects.map(
            (record) => recordById(prepared, record["id"] as string),
        );

        const written = createStoryDocument(
            {
                iconSet: prepared.iconSet!,
                businessObjects: documentOrder as never,
                title: prepared.metadata.title,
                description: prepared.metadata.description,
                scope: prepared.metadata.scope,
            },
            prepared.metadata.unknownFields,
        );

        const expected = importFixture<typeof fixture>(
            "egn_export_version_4_0_0.json",
        );
        for (const record of expected.domainStory.businessObjects) {
            delete record["$type"];
            delete record["$descriptor"];
            delete record["di"];
        }
        expect(written).toEqual(expected);
    });
});

describe("prepareStoryDocument metadata", () => {
    it("carries the icon set, title, description, version and scope as stated", () => {
        const prepared = prepare(
            storyDocument([], {
                title: "Cinema",
                description: "Buying a ticket",
                version: "4.0.0",
                scope: { granularity: "kite-level", pointInTime: "to-be" },
            }),
        );

        expect(prepared.iconSet).toEqual({
            name: "test",
            actors: {},
            workObjects: {},
        });
        expect(prepared.metadata).toEqual({
            title: "Cinema",
            description: "Buying a ticket",
            version: "4.0.0",
            scope: { granularity: "kite-level", pointInTime: "to-be" },
            unknownFields: {
                envelope: {},
                domainStory: {},
                scope: {},
                iconSet: {},
            },
        });
    });

    it("reads a bare element array, which states no icon set and no version", () => {
        const prepared = prepare([
            workObject("letter", { type: "domainStory:workObject" }),
            { info: "An old story" },
        ]);

        expect(prepared.iconSet).toBeUndefined();
        expect(prepared.metadata.version).toBe("?");
        expect(prepared.metadata.description).toBe("An old story");
        expect(prepared.elements[0].type).toBe(WORK_OBJECT);
    });
});

describe("prepareStoryDocument elements and connections", () => {
    it.each([
        { record: actor("alice"), width: 75, height: 75 },
        { record: workObject("invoice"), width: 75, height: 75 },
        { record: group("office"), width: 300, height: 200 },
        { record: annotation("note"), width: 100, height: 30 },
        {
            record: annotation("wide", {
                type: "domainStory:textAnnotationWide",
            }),
            width: 100,
            height: 30,
        },
        {
            record: actor("tall", { width: 40, height: 120 }),
            width: 40,
            height: 120,
        },
        { record: group("narrow", { width: 90 }), width: 90, height: 200 },
        { record: annotation("high", { height: 60 }), width: 100, height: 60 },
    ])("draws $record.id at $width x $height", ({ record, width, height }) => {
        const [element] = prepare(storyDocument([record])).elements;

        expect({ width: element.width, height: element.height }).toEqual({
            width,
            height,
        });
    });

    it("places each element where the story document puts it", () => {
        const prepared = prepare(
            storyDocument([actor("alice", { x: 12.5, y: -40 })]),
        );

        expect(prepared.elements).toEqual([
            {
                record: actor("alice", { x: 12.5, y: -40 }),
                id: "alice",
                type: ACTOR,
                x: 12.5,
                y: -40,
                width: 75,
                height: 75,
            },
        ]);
    });

    it("splits activities and annotation links from the elements, in document order", () => {
        const prepared = prepare(
            storyDocument([
                {
                    id: "link",
                    type: ANNOTATION_LINK,
                    name: "",
                    source: "note",
                    target: "invoice",
                    waypoints: TWO_POINTS,
                },
                actor("alice"),
                activity("sends", "alice", "invoice", { number: 1 }),
                workObject("invoice"),
                annotation("note", { height: 30 }),
            ]),
        );

        expect(idsOf(prepared.elements)).toEqual(["alice", "invoice", "note"]);
        expect(prepared.connections).toEqual([
            {
                record: {
                    id: "link",
                    type: ANNOTATION_LINK,
                    name: "",
                    source: "note",
                    target: "invoice",
                    waypoints: TWO_POINTS,
                },
                id: "link",
                type: ANNOTATION_LINK,
                sourceId: "note",
                targetId: "invoice",
                waypoints: TWO_POINTS,
            },
            {
                record: activity("sends", "alice", "invoice", { number: 1 }),
                id: "sends",
                type: ACTIVITY,
                sourceId: "alice",
                targetId: "invoice",
                waypoints: TWO_POINTS,
            },
        ]);
    });

    it("hands each connection the waypoints of its record", () => {
        const [connection] = prepare(
            storyDocument([
                actor("alice"),
                workObject("invoice"),
                activity("sends", "alice", "invoice"),
            ]),
        ).connections;

        expect(connection.waypoints).toBe(
            fieldsOf(connection.record)["waypoints"],
        );
    });

    it("keeps the members of a group whose own parent names a missing element", () => {
        const prepared = prepare(
            storyDocument([
                group("shape_head", { parent: "shape_deleted" }),
                group("shape_acct", { parent: "shape_head" }),
                actor("shape_clerk", { parent: "shape_head" }),
            ]),
        );

        expect(
            prepared.elements.map(({ id, groupId, record }) => ({
                id,
                groupId,
                record,
            })),
        ).toEqual([
            {
                id: "shape_head",
                groupId: undefined,
                record: group("shape_head"),
            },
            {
                id: "shape_acct",
                groupId: "shape_head",
                record: group("shape_acct", { parent: "shape_head" }),
            },
            {
                id: "shape_clerk",
                groupId: "shape_head",
                record: actor("shape_clerk", { parent: "shape_head" }),
            },
        ]);
        expect(prepared.removedConnections).toEqual([]);
    });

    it("nests a member listed before its group and strips children", () => {
        const prepared = prepare(
            storyDocument([
                actor("alice", { parent: "office" }),
                group("office", { children: ["alice"] }),
            ]),
        );

        expect(
            prepared.elements.map(({ id, groupId, record }) => ({
                id,
                groupId,
                record,
            })),
        ).toEqual([
            { id: "office", groupId: undefined, record: group("office") },
            {
                id: "alice",
                groupId: "office",
                record: actor("alice", { parent: "office" }),
            },
        ]);
    });
});
