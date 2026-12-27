import type {
    StoryDocumentPath,
    StoryDocumentRefusalReason,
} from "../../story/domain/storyDocumentRefusal";
import { aGroupChain, aNestedValue } from "../builders/largeStories";

/**
 * Texts the import refuses, with the refusal each gets: every reason, and
 * the path in every EGN version that puts the value somewhere else. The
 * domain specs check each against `checkStoryDocumentText`, and a browser
 * spec checks that the import on a canvas rejects with the same.
 */
export interface RefusedText {
    readonly what: string;
    readonly text: string;
    readonly reason: StoryDocumentRefusalReason;
    readonly path: StoryDocumentPath;
    readonly message: string;
}

type Fields = Record<string, unknown>;

const JSON_TEXT = { jsonText: true } as const;

const ALICE = { id: "alice", type: "domainStory:actorPerson", x: 0, y: 0 };
const INVOICE = {
    id: "invoice",
    type: "domainStory:workObjectDocument",
    x: 200,
    y: 0,
};
const SENDS = {
    id: "sends",
    type: "domainStory:activity",
    source: "alice",
    target: "invoice",
    waypoints: [
        { x: 0, y: 0 },
        { x: 9, y: 9 },
    ],
};
const NOTE = { id: "note", type: "domainStory:textAnnotation", x: 0, y: 200 };

const ELEMENTS = ["domainStory", "businessObjects"] as const;

function story(businessObjects: unknown, domainStory: Fields = {}): string {
    return JSON.stringify({
        iconSet: { name: "", actors: {}, workObjects: {} },
        domainStory: { businessObjects, version: "4.0.0", ...domainStory },
    });
}

function withIconSet(iconSet: unknown): string {
    return JSON.stringify({ iconSet, domainStory: { businessObjects: [] } });
}

/** One actor with `fields`, refused at `field` of it. */
function refusedField(
    fields: Fields,
    field: string,
    reason: StoryDocumentRefusalReason,
    expectation: string,
): RefusedText {
    return {
        what: `an element whose ${field} is ${JSON.stringify(fields[field])}`,
        text: story([ALICE, { ...ALICE, id: "bob", ...fields }]),
        reason,
        path: [...ELEMENTS, 1, field],
        message: `domainStory.businessObjects[1] (element "bob").${field}: ${expectation}`,
    };
}

const NOT_JSON = "The text is not a story document: it is not JSON";
const UNRECOGNIZED =
    "Unrecognized domain story file: expected an EGN v4 { iconSet, domainStory } object, a legacy { domain, dst } object, or a bare element array";

export const REFUSED_STORY_DOCUMENT_TEXTS: readonly RefusedText[] = [
    ...[
        ["an empty text", ""],
        ["a text of white space", " \n"],
        ["a cut-off text", '{"domainStory":'],
    ].map(([what, text]) => ({
        what,
        text,
        reason: "invalid-json" as const,
        path: [],
        message: NOT_JSON,
    })),
    {
        what: "a legacy icon set whose JSON text is cut off",
        text: JSON.stringify({ domain: '{"name":', dst: "[]" }),
        reason: "invalid-json",
        path: ["domain"],
        message: "iconSet: invalid JSON",
    },
    {
        what: "a legacy story whose JSON text is cut off",
        text: JSON.stringify({ domain: "{}", dst: "[{" }).replace(
            '"{}"',
            JSON.stringify('{"actors":{},"workObjects":{}}'),
        ),
        reason: "invalid-json",
        path: ["dst"],
        message: "domainStory: invalid JSON",
    },
    ...["null", "42", "{}", '{"stories":[]}'].map((text) => ({
        what: `the JSON text ${text}`,
        text,
        reason: "unrecognized-format" as const,
        path: [],
        message: UNRECOGNIZED,
    })),
    {
        what: "a JSON text that holds the JSON text of a number",
        text: '"42"',
        reason: "unrecognized-format",
        path: [JSON_TEXT],
        message: UNRECOGNIZED,
    },
    {
        what: "a domain story without elements",
        text: '{"domainStory":{"title":""},"dst":[]}',
        reason: "unrecognized-format",
        path: ["domainStory"],
        message: UNRECOGNIZED,
    },
    {
        what: "a legacy story whose JSON text holds an object",
        text: '{"domainStory":null,"dst":"{}"}',
        reason: "unrecognized-format",
        path: ["dst", JSON_TEXT],
        message: UNRECOGNIZED,
    },
    {
        what: "an icon set that is a list",
        text: withIconSet([]),
        reason: "not-an-object",
        path: ["iconSet"],
        message: "iconSet: expected an object",
    },
    {
        what: "an icon set without work objects",
        text: withIconSet({ actors: {} }),
        reason: "not-an-object",
        path: ["iconSet", "workObjects"],
        message: "iconSet.workObjects: expected an object",
    },
    {
        what: "an icon set whose name is a number",
        text: withIconSet({ name: 4, actors: {}, workObjects: {} }),
        reason: "not-a-string",
        path: ["iconSet", "name"],
        message: "iconSet.name: expected a string",
    },
    {
        what: "the oldest icon set with artwork that is no text",
        text: JSON.stringify({
            config: { actors: { "Per.son": 1 }, workObjects: {} },
            dst: [],
        }),
        reason: "not-a-string",
        path: ["config", "actors", "Per.son"],
        message: 'iconSet.actors["Per.son"]: expected an icon source string',
    },
    {
        what: "a legacy icon set as JSON text with artwork that is no text",
        text: JSON.stringify({
            domain: JSON.stringify({ actors: {}, workObjects: { Form: null } }),
            dst: "[]",
        }),
        reason: "not-a-string",
        path: ["domain", JSON_TEXT, "workObjects", "Form"],
        message: 'iconSet.workObjects["Form"]: expected an icon source string',
    },
    ...["title", "description", "version"].map((field) => ({
        what: `a ${field} that is a number`,
        text: story([], { [field]: 4 }),
        reason: "not-a-string" as const,
        path: ["domainStory", field],
        message: `domainStory.${field}: expected a string`,
    })),
    {
        what: "a scope that is a text",
        text: story([], { scope: "fine-grained" }),
        reason: "not-an-object",
        path: ["domainStory", "scope"],
        message: "domainStory.scope: expected an object",
    },
    {
        what: "a point in time that is a number",
        text: story([], { scope: { pointInTime: 2026 } }),
        reason: "not-a-string",
        path: ["domainStory", "scope", "pointInTime"],
        message: "domainStory.scope.pointInTime: expected a string",
    },
    {
        what: "a legacy description that is a number",
        text: JSON.stringify({ dst: [ALICE, { info: "old" }, { info: 4 }] }),
        reason: "not-a-string",
        path: ["dst", 2, "info"],
        message: "domainStory.description: expected a string",
    },
    {
        what: "a legacy version that is a number, as JSON text",
        text: JSON.stringify({ dst: JSON.stringify([{ version: 1 }]) }),
        reason: "not-a-string",
        path: ["dst", JSON_TEXT, 0, "version"],
        message: "domainStory.version: expected a string",
    },
    {
        what: "a bare element array whose version is a number",
        text: JSON.stringify([ALICE, { version: 1 }]),
        reason: "not-a-string",
        path: [1, "version"],
        message: "domainStory.version: expected a string",
    },
    {
        what: "a bare element array whose description is a number",
        text: JSON.stringify([{ info: 1 }]),
        reason: "not-a-string",
        path: [0, "info"],
        message: "domainStory.description: expected a string",
    },
    {
        what: "an element that is a list",
        text: story([ALICE, []]),
        reason: "not-an-object",
        path: [...ELEMENTS, 1],
        message: "domainStory.businessObjects[1]: expected an object",
    },
    {
        what: "an element without an id",
        text: story([{ ...ALICE, id: undefined }]),
        reason: "not-a-string",
        path: [...ELEMENTS, 0, "id"],
        message: "domainStory.businessObjects[0].id: expected a string",
    },
    {
        what: "an element with an empty type",
        text: story([{ ...ALICE, type: "" }]),
        reason: "empty-string",
        path: [...ELEMENTS, 0, "type"],
        message:
            "domainStory.businessObjects[0].type: expected a non-empty string",
    },
    {
        // The message counts the elements, the path every entry before them.
        what: "a legacy element after an entry that is none",
        text: JSON.stringify({ dst: [{ info: "" }, ALICE, null, { type: 1 }] }),
        reason: "not-a-string",
        path: ["dst", 3, "id"],
        message: "domainStory.businessObjects[1].id: expected a string",
    },
    {
        what: "an element of a bare array after an entry that is none",
        text: JSON.stringify([{ version: "0.5" }, { ...ALICE, y: null }]),
        reason: "not-a-finite-number",
        path: [1, "y"],
        message:
            'domainStory.businessObjects[0] (element "alice").y: expected a finite number',
    },
    {
        what: "two elements with one id",
        text: story([ALICE, { ...INVOICE, id: "alice" }]),
        reason: "duplicate-element-id",
        path: [...ELEMENTS, 1, "id"],
        message:
            'domainStory.businessObjects[1] (element "alice").id: duplicate element id "alice"',
    },
    {
        what: "an element id of the canvas's own root",
        text: story([{ ...ALICE, id: "__implicitroot_1" }]),
        reason: "reserved-element-id",
        path: [...ELEMENTS, 0, "id"],
        message:
            'domainStory.businessObjects[0] (element "__implicitroot_1").id: reserved element id "__implicitroot_1"',
    },
    {
        what: "an element id that every object has as a property",
        text: story([{ ...ALICE, id: "toString" }]),
        reason: "reserved-element-id",
        path: [...ELEMENTS, 0, "id"],
        message:
            'domainStory.businessObjects[0] (element "toString").id: reserved element id "toString", a name every JavaScript object already has',
    },
    refusedField(
        { type: "bpmn:Task" },
        "type",
        "unsupported-element-type",
        'unsupported element type "bpmn:Task"',
    ),
    refusedField({ name: 1 }, "name", "not-a-string", "expected a string"),
    refusedField({ text: 1 }, "text", "not-a-string", "expected a string"),
    refusedField(
        { pickedColor: 1 },
        "pickedColor",
        "not-a-string",
        "expected a string",
    ),
    refusedField({ parent: 1 }, "parent", "not-a-string", "expected a string"),
    refusedField(
        { children: ["a", 1] },
        "children",
        "not-an-array-of-strings",
        "expected an array of strings",
    ),
    refusedField(
        { children: "a" },
        "children",
        "not-an-array-of-strings",
        "expected an array of strings",
    ),
    refusedField(
        { number: "1" },
        "number",
        "not-a-finite-number",
        "expected a finite number",
    ),
    refusedField(
        { multipleNumberAllowed: 1 },
        "multipleNumberAllowed",
        "not-a-boolean",
        "expected a boolean",
    ),
    refusedField(
        { x: "0" },
        "x",
        "not-a-finite-number",
        "expected a finite number",
    ),
    refusedField(
        { x: -1e39 },
        "x",
        "position-out-of-range",
        "expected a number from -3.4028234663852886e+38 to 3.4028234663852886e+38",
    ),
    refusedField(
        { y: 1e39 },
        "y",
        "position-out-of-range",
        "expected a number from -3.4028234663852886e+38 to 3.4028234663852886e+38",
    ),
    refusedField(
        { width: 0 },
        "width",
        "not-positive",
        "expected a positive number",
    ),
    refusedField(
        { height: "75" },
        "height",
        "not-a-finite-number",
        "expected a finite number",
    ),
    refusedField(
        { type: SENDS.type, target: "alice" },
        "source",
        "not-a-string",
        "expected a string",
    ),
    refusedField(
        { type: SENDS.type, source: "alice", target: "" },
        "target",
        "empty-string",
        "expected a non-empty string",
    ),
    {
        // JSON has no infinity, but reads a number too large as one.
        what: "a size too large for a number",
        text: story([{ ...ALICE, width: 7 }]).replace('"width":7', '"width":1e999'),
        reason: "not-a-finite-number",
        path: [...ELEMENTS, 0, "width"],
        message:
            'domainStory.businessObjects[0] (element "alice").width: expected a finite number',
    },
    {
        what: "an activity with one waypoint",
        text: story([ALICE, { ...SENDS, waypoints: [{ x: 0, y: 0 }] }, INVOICE]),
        reason: "too-few-waypoints",
        path: [...ELEMENTS, 1, "waypoints"],
        message:
            'element "sends".waypoints: retained connections require at least two waypoints',
    },
    {
        // Import repair drops the dangling activity before the check.
        what: "a legacy activity without waypoints after a dangling one",
        text: JSON.stringify({
            dst: [
                ALICE,
                { ...SENDS, id: "gone", target: "nobody" },
                { ...SENDS, waypoints: undefined },
                INVOICE,
            ],
        }),
        reason: "too-few-waypoints",
        path: ["dst", 2, "waypoints"],
        message:
            'element "sends".waypoints: retained connections require at least two waypoints',
    },
    {
        what: "a waypoint that is no object",
        text: story([
            ALICE,
            INVOICE,
            { ...SENDS, waypoints: [SENDS.waypoints[0], 1] },
        ]),
        reason: "not-an-object",
        path: [...ELEMENTS, 2, "waypoints", 1],
        message: 'element "sends".waypoints[1]: expected an object',
    },
    {
        what: "a waypoint without y",
        text: story([
            ALICE,
            INVOICE,
            { ...SENDS, waypoints: [{ x: 1 }, SENDS.waypoints[1]] },
        ]),
        reason: "not-a-finite-number",
        path: [...ELEMENTS, 2, "waypoints", 0, "y"],
        message: 'element "sends".waypoints[0].y: expected a finite number',
    },
    {
        what: "an original waypoint without x",
        text: story([
            ALICE,
            INVOICE,
            {
                ...SENDS,
                waypoints: [
                    SENDS.waypoints[0],
                    { x: 1, y: 1, original: { y: 1 } },
                ],
            },
        ]),
        reason: "not-a-finite-number",
        path: [...ELEMENTS, 2, "waypoints", 1, "original", "x"],
        message:
            'element "sends".waypoints[1].original.x: expected a finite number',
    },
    {
        what: "an original waypoint that is null",
        text: story([
            ALICE,
            INVOICE,
            {
                ...SENDS,
                waypoints: [
                    { x: 1, y: 1, original: null },
                    SENDS.waypoints[1],
                ],
            },
        ]),
        reason: "not-an-object",
        path: [...ELEMENTS, 2, "waypoints", 0, "original"],
        message:
            'element "sends".waypoints[0].original: expected an object',
    },
    {
        // Older files stored the height of an annotation as its number.
        what: "a legacy annotation whose height, stored as number, is 0",
        text: JSON.stringify({ dst: [ALICE, { ...NOTE, number: 0 }] }),
        reason: "not-positive",
        path: ["dst", 1, "number"],
        message: 'element "note".height: expected a positive number',
    },
    {
        what: "a field nested too deep",
        text: story([{ ...ALICE, notes: aNestedValue(997) }]),
        reason: "nested-too-deep",
        path: [...ELEMENTS, 0, "notes", ...new Array<string>(996).fill("a")],
        message:
            "domainStory.businessObjects[0].notes: a value nested more than 1000 levels deep",
    },
    {
        what: "a field nested too deep in a legacy story as JSON text",
        text: JSON.stringify({
            dst: JSON.stringify([{ ...ALICE, notes: aNestedValue(998) }]),
        }),
        reason: "nested-too-deep",
        path: [
            "dst",
            JSON_TEXT,
            0,
            "notes",
            ...new Array<string>(997).fill("a"),
        ],
        message:
            "domainStory[0].notes.a: a value nested more than 1000 levels deep",
    },
    {
        what: "a field nested too deep once written as EGN 4",
        text: JSON.stringify([
            { version: "1.5.0" },
            { ...ALICE, notes: aNestedValue(997) },
        ]),
        reason: "nested-too-deep",
        path: [1, "notes", ...new Array<string>(996).fill("a")],
        message:
            'element "alice".notes: a value nested more than 1000 levels deep once written as EGN 4',
    },
    {
        what: "groups nested too deep, listed innermost first",
        text: story(aGroupChain(1001, "innermost-first")),
        reason: "groups-nested-too-deep",
        path: [...ELEMENTS, 0, "parent"],
        message:
            'element "g1000".parent: the group lies in "g999" at nesting depth 1001, deeper than 1000',
    },
    {
        what: "a JSON text that holds the JSON text of a refused story document",
        text: JSON.stringify(story([[]])),
        reason: "not-an-object",
        path: [JSON_TEXT, ...ELEMENTS, 0],
        message: "domainStory.businessObjects[0]: expected an object",
    },
    {
        what: "a JSON text that holds the JSON text of a value nested too deep",
        text: JSON.stringify(JSON.stringify(aNestedValue(1001))),
        reason: "nested-too-deep",
        path: [JSON_TEXT, ...new Array<string>(1000).fill("a")],
        message: "a.a.a.a: a value nested more than 1000 levels deep",
    },
];
