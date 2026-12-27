import { describe, expect, it } from "vitest";

import { readStoryDocumentText } from "../storyDocumentTextReader";
import { aStory } from "../../../__tests__/builders/aStory";
import { aNestedValue } from "../../../__tests__/builders/largeStories";
import { formatStoryDocumentText } from "../storyDocumentText";
import type { DomainStoryDocument } from "../DomainStoryDocument";

/**
 * The text merge reads its three texts as the collaborative client's import
 * would accept them, and only in the EGN 4.0.0 shape its export writes
 * (ADR DOC-7).
 */

const STORY: DomainStoryDocument = aStory()
    .titled("Filing an invoice")
    .actor("clerk", { label: "Clerk" })
    .workObject("invoice", { label: "Invoice" })
    .activity("clerk", "invoice", { id: "files", label: "files", number: 1 })
    .toDocument({
        name: "Office",
        actors: { Person: "<svg>person</svg>" },
        workObjects: { Document: "<svg>document</svg>" },
    });

function textOf(value: unknown): string {
    return JSON.stringify(value);
}

function withElements(elements: unknown[]): unknown {
    return {
        ...STORY,
        domainStory: { ...STORY.domainStory, businessObjects: elements },
    };
}

const clerk = STORY.domainStory.businessObjects[0] as Record<string, unknown>;

describe("reading a story document text for a merge", () => {
    it("reads the JSON value of a canonical text", () => {
        const canonical = formatStoryDocumentText(STORY);
        expect(readStoryDocumentText(canonical)).toEqual(JSON.parse(canonical));
    });

    it("keeps unknown fields on every level", () => {
        const withUnknownFields = {
            ...STORY,
            origin: { tool: "a" },
            iconSet: { ...STORY.iconSet, origin: 1 },
            domainStory: {
                ...STORY.domainStory,
                origin: 2,
                scope: { granularity: "fine-grained", origin: 3 },
            },
        };
        expect(readStoryDocumentText(textOf(withUnknownFields))).toEqual(
            withUnknownFields,
        );
    });

    it("rejects a text that is not JSON", () => {
        expect(() => readStoryDocumentText('{"iconSet":')).toThrow(
            "The text is not a story document: it is not JSON",
        );
    });

    it.each([
        ["a bare element array", [clerk]],
        [
            "a legacy envelope",
            { domain: STORY.iconSet, dst: STORY.domainStory.businessObjects },
        ],
        ["a story without an icon set", { domainStory: STORY.domainStory }],
        [
            "an icon set written as JSON text",
            { ...STORY, iconSet: JSON.stringify(STORY.iconSet) },
        ],
        [
            "a domain story written as JSON text",
            { ...STORY, domainStory: JSON.stringify(STORY.domainStory) },
        ],
        ["a JSON value that is no object", "story"],
        ["a domain story stated as null", { ...STORY, domainStory: null }],
    ])("rejects %s as no EGN 4.0.0 story document", (_label, value) => {
        expect(() => readStoryDocumentText(textOf(value))).toThrow(
            "The text is not an EGN 4.0.0 story document",
        );
    });

    it.each([
        [
            "an element without an id",
            withElements([{ ...clerk, id: undefined }]),
            "domainStory.businessObjects[0].id: expected a string",
        ],
        [
            "two elements with one id",
            withElements([clerk, clerk]),
            'duplicate element id "clerk"',
        ],
        [
            "an element of an unknown type",
            withElements([{ ...clerk, type: "bpmn:Task" }]),
            'unsupported element type "bpmn:Task"',
        ],
        [
            "an invalid scope",
            {
                ...STORY,
                domainStory: {
                    ...STORY.domainStory,
                    scope: { pointInTime: 1 },
                },
            },
            "domainStory.scope.pointInTime: expected a string",
        ],
        [
            "an element position past the 32-bit float range",
            withElements([{ ...clerk, x: 1e39 }]),
            'domainStory.businessObjects[0] (element "clerk").x: expected a number from -3.4028234663852886e+38 to 3.4028234663852886e+38',
        ],
        [
            "an element id every JavaScript object has",
            withElements([{ ...clerk, id: "toString" }]),
            'reserved element id "toString", a name every JavaScript object already has',
        ],
        [
            "an activity with one waypoint",
            withElements([
                ...STORY.domainStory.businessObjects.slice(0, 2),
                {
                    ...(STORY.domainStory.businessObjects[2] as object),
                    waypoints: [{ x: 1, y: 2 }],
                },
            ]),
            'element "files".waypoints: retained connections require at least two waypoints',
        ],
        [
            // The text is level 1, so 1,000 levels of `origin` reach 1,001.
            "a side nested more than 1,000 levels deep",
            { ...STORY, origin: aNestedValue(1000) },
            "origin.a.a.a: a value nested more than 1000 levels deep",
        ],
        ...[0, -1].map((legacyHeight) => [
            `an annotation without a height whose legacy height is ${legacyHeight}`,
            withElements([
                {
                    id: "note",
                    type: "domainStory:textAnnotation",
                    text: "x",
                    x: 0,
                    y: 0,
                    width: 100,
                    number: legacyHeight,
                },
            ]),
            'element "note".height: expected a positive number',
        ]),
    ])("rejects %s, as the import does", (_label, value, message) => {
        expect(() => readStoryDocumentText(textOf(value))).toThrow(message);
    });

    it("reads a side nested 1,000 levels deep", () => {
        const deep = { ...STORY, origin: aNestedValue(999) };
        expect(readStoryDocumentText(textOf(deep))).toEqual(deep);
    });

    it("reads a scope value the core does not know and a null title as the text holds them, as the import accepts them", () => {
        const fromNewerTool = {
            ...STORY,
            domainStory: {
                ...STORY.domainStory,
                title: null,
                scope: { granularity: "space-level", pointInTime: null },
            },
        };
        expect(readStoryDocumentText(textOf(fromNewerTool))).toEqual(
            fromNewerTool,
        );
    });

    it("returns an accepted text as written, without the repairs the import makes", () => {
        const [, invoice, files] = STORY.domainStory.businessObjects;
        const needsRepair = withElements([
            { ...clerk, $type: "domainStory:actorPerson", di: {} },
            invoice,
            { ...(files as object), number: null },
            {
                id: "note",
                type: "domainStory:textAnnotation",
                text: "x",
                x: 0,
                y: 0,
                width: 100,
                number: 30,
            },
        ]);
        expect(readStoryDocumentText(textOf(needsRepair))).toEqual(needsRepair);
    });

    it("accepts an activity without waypoints whose target is missing, which the import drops", () => {
        const dangling = withElements([
            clerk,
            {
                id: "files",
                type: "domainStory:activity",
                name: "files",
                source: "clerk",
                target: "nowhere",
            },
        ]);
        expect(readStoryDocumentText(textOf(dangling))).toEqual(dangling);
    });
});
