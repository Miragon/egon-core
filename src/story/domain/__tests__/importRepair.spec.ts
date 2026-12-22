import { describe, expect, it } from "vitest";
import {
    needsPreV050Repair,
    normalizeIconNameWhitespace,
    repairSequenceNumbers,
    pruneUnreferencedConnections,
    renameLegacyWorkObjectTypes,
    repairStoryMetadata,
    stripBpmnProperties,
    useLegacyAnnotationNumberAsHeight,
} from "../importRepair";
import { ElementType } from "../elementTypes";
import type { AnnotationRecord, ElementRecord } from "../elementRecord";
import { aStory } from "../../../__tests__/builders/aStory";

const shape = (id: string, type = ElementType.ACTOR + "Person") =>
    ({ id, type }) as unknown as ElementRecord;

/**
 * A story that lost some elements: the connections that pointed at them now
 * dangle, as they do in a damaged file.
 */
const withoutElements = (
    records: readonly ElementRecord[],
    ...removedIds: string[]
): ElementRecord[] =>
    records.filter((record) => !removedIds.includes(record.id));

const ids = (records: readonly ElementRecord[]) =>
    records.map((record) => record.id);

describe("pruneUnreferencedConnections", () => {
    it("keeps a complete story intact and reports nothing removed", () => {
        const elements = aStory()
            .actor("alice")
            .workObject("invoice")
            .activity("alice", "invoice")
            .annotation("note", { annotates: "invoice" })
            .build();

        const result = pruneUnreferencedConnections(elements);

        expect(result.elements).toEqual(elements);
        expect(result.removedConnections).toEqual([]);
    });

    it("drops a single dangling activity", () => {
        const elements = withoutElements(
            aStory()
                .actor("alice")
                .workObject("gone")
                .activity("alice", "gone")
                .build(),
            "gone",
        );

        const result = pruneUnreferencedConnections(elements);

        expect(ids(result.elements)).toEqual(["alice"]);
        expect(ids(result.removedConnections)).toEqual(["activity_1"]);
    });

    it("drops every dangling connection, not just the first", () => {
        const elements = withoutElements(
            aStory()
                .actor("alice")
                .workObject("gone1")
                .workObject("gone2")
                .activity("alice", "gone1")
                .activity("alice", "gone2")
                .annotation("gone3", { annotates: "alice" })
                .build(),
            "gone1",
            "gone2",
            "gone3",
        );

        const result = pruneUnreferencedConnections(elements);

        expect(ids(result.elements)).toEqual(["alice"]);
        expect(ids(result.removedConnections)).toEqual([
            "activity_1",
            "activity_2",
            "annotation_link_1",
        ]);
    });

    it.each([
        {
            position: "at index 0",
            order: (story: ElementRecord[]) => [story[1], story[0]],
        },
        {
            position: "at the tail",
            order: (story: ElementRecord[]) => story,
        },
    ])("prunes a dangling activity $position", ({ order }) => {
        const story = withoutElements(
            aStory()
                .actor("alice")
                .workObject("gone")
                .activity("alice", "gone")
                .build(),
            "gone",
        );

        const result = pruneUnreferencedConnections(order(story));

        expect(ids(result.elements)).toEqual(["alice"]);
        expect(result.removedConnections).toHaveLength(1);
    });

    it.each([
        { broken: "source", removed: ["alice"] },
        { broken: "target", removed: ["invoice"] },
        { broken: "both ends", removed: ["alice", "invoice"] },
    ])("prunes an activity with an unresolvable $broken", ({ removed }) => {
        const elements = withoutElements(
            aStory()
                .actor("alice")
                .workObject("invoice")
                .actor("bob")
                .activity("alice", "invoice")
                .build(),
            ...removed,
        );

        const result = pruneUnreferencedConnections(elements);

        expect(ids(result.removedConnections)).toEqual(["activity_1"]);
    });

    // An activity chained onto another activity would give diagram-js a
    // connection to a connection.
    it("does not accept another connection as a valid endpoint", () => {
        const story = aStory()
            .actor("alice")
            .actor("bob")
            .activity("alice", "bob")
            .build();
        const chained = {
            ...story[2],
            id: "chained",
            source: "activity_1",
        } as unknown as ElementRecord;

        const result = pruneUnreferencedConnections([...story, chained]);

        expect(result.removedConnections).toEqual([chained]);
    });

    it("leaves the input array untouched", () => {
        const elements = withoutElements(
            aStory()
                .actor("alice")
                .workObject("gone")
                .activity("alice", "gone")
                .build(),
            "gone",
        );
        const snapshot = [...elements];

        pruneUnreferencedConnections(elements);

        expect(elements).toEqual(snapshot);
        expect(elements).toHaveLength(2);
    });
});

describe("renameLegacyWorkObjectTypes", () => {
    it.each([
        {
            from: ElementType.WORK_OBJECT,
            to: `${ElementType.WORK_OBJECT}Document`,
            why: "the unnamed default meant Document",
        },
        {
            from: `${ElementType.WORK_OBJECT}Bubble`,
            to: `${ElementType.WORK_OBJECT}Conversation`,
            why: "Bubble was renamed to Conversation",
        },
        {
            from: `${ElementType.WORK_OBJECT}Document`,
            to: `${ElementType.WORK_OBJECT}Document`,
            why: "already-current types must not be renamed twice",
        },
        {
            from: `${ElementType.ACTOR}Person`,
            to: `${ElementType.ACTOR}Person`,
            why: "actors are unaffected",
        },
        {
            from: ElementType.ACTIVITY,
            to: ElementType.ACTIVITY,
            why: "activities are unaffected",
        },
        {
            from: ElementType.GROUP,
            to: ElementType.GROUP,
            why: "groups are unaffected",
        },
    ])("maps $from to $to ($why)", ({ from, to }) => {
        const element = shape("a", from as ElementType);

        renameLegacyWorkObjectTypes([element]);

        expect(element.type).toBe(to);
    });

    it("a work object of the bare prefix becomes Document", () => {
        const element = shape("a", ElementType.WORK_OBJECT);

        renameLegacyWorkObjectTypes([element]);

        expect(element.type).toBe("domainStory:workObjectDocument");
    });

    it("Bubble becomes Conversation", () => {
        const element = shape(
            "a",
            "domainStory:workObjectBubble" as ElementType,
        );

        renameLegacyWorkObjectTypes([element]);

        expect(element.type).toBe("domainStory:workObjectConversation");
    });

    it("an actor with the icon Bubble keeps its element type", () => {
        const element = shape("a", "domainStory:actorBubble" as ElementType);

        renameLegacyWorkObjectTypes([element]);

        expect(element.type).toBe("domainStory:actorBubble");
    });

    it("a work object with the icon BubbleTea keeps its element type", () => {
        const element = shape(
            "a",
            "domainStory:workObjectBubbleTea" as ElementType,
        );

        renameLegacyWorkObjectTypes([element]);

        expect(element.type).toBe("domainStory:workObjectBubbleTea");
    });

    it("returns the same array so call sites can pipeline", () => {
        const elements = [shape("a")];

        expect(renameLegacyWorkObjectTypes(elements)).toBe(elements);
    });
});

describe("normalizeIconNameWhitespace", () => {
    it.each([
        {
            label: "an exact spaced actor name",
            from: `${ElementType.ACTOR}My Icon`,
            available: ["My Icon"],
            to: `${ElementType.ACTOR}My Icon`,
        },
        {
            label: "the exact name when its hyphenated competitor also exists",
            from: `${ElementType.ACTOR}My Icon`,
            available: ["My Icon", "My-Icon"],
            to: `${ElementType.ACTOR}My Icon`,
        },
        {
            label: "a legacy actor reference with a matching fallback",
            from: `${ElementType.ACTOR}My Icon`,
            available: ["My-Icon"],
            to: `${ElementType.ACTOR}My-Icon`,
        },
        {
            label: "a legacy work-object reference with a matching fallback",
            from: `${ElementType.WORK_OBJECT}My Icon`,
            available: ["My-Icon"],
            to: `${ElementType.WORK_OBJECT}My-Icon`,
        },
        {
            label: "an unresolved spaced name",
            from: `${ElementType.ACTOR}Missing Icon`,
            available: [],
            to: `${ElementType.ACTOR}Missing Icon`,
        },
        {
            label: "leading spaces when the literal replacement exists",
            from: `${ElementType.ACTOR} Leading Icon`,
            available: ["-Leading-Icon"],
            to: `${ElementType.ACTOR}-Leading-Icon`,
        },
        {
            label: "repeated spaces when the literal replacement exists",
            from: `${ElementType.ACTOR}A  B`,
            available: ["A--B"],
            to: `${ElementType.ACTOR}A--B`,
        },
        {
            label: "dots in a successfully repaired name",
            from: `${ElementType.WORK_OBJECT}Case File.v2`,
            available: ["Case-File.v2"],
            to: `${ElementType.WORK_OBJECT}Case-File.v2`,
        },
        {
            label: "non-space whitespace",
            from: `${ElementType.ACTOR}A\tB`,
            available: ["A-B"],
            to: `${ElementType.ACTOR}A\tB`,
        },
        {
            label: "an already-current name",
            from: `${ElementType.ACTOR}Person`,
            available: ["Person"],
            to: `${ElementType.ACTOR}Person`,
        },
    ])("preserves or repairs $label", ({ from, available, to }) => {
        const element = shape("a", from as ElementType);

        normalizeIconNameWhitespace([element], new Set(available));

        expect(element.type).toBe(to);
    });

    it.each([
        `${ElementType.ACTIVITY} with spaces`,
        `${ElementType.GROUP} with spaces`,
        `${ElementType.ANNOTATION} with spaces`,
    ])("does not rewrite a non-icon element type %s", (type) => {
        const element = shape("a", type as ElementType);

        normalizeIconNameWhitespace([element], new Set(["with-spaces"]));

        expect(element.type).toBe(type);
    });

    it("does not throw on an element without a type", () => {
        const untyped = { id: "a" } as unknown as ElementRecord;

        expect(() =>
            normalizeIconNameWhitespace([untyped], new Set()),
        ).not.toThrow();
    });

    it("returns the same array and preserves element identity", () => {
        const element = shape(
            "a",
            `${ElementType.ACTOR}My Icon` as ElementType,
        );
        const elements = [element];

        const result = normalizeIconNameWhitespace(
            elements,
            new Set(["My-Icon"]),
        );

        expect(result).toBe(elements);
        expect(result[0]).toBe(element);
    });
});

describe("stripBpmnProperties", () => {
    it("removes $type, $descriptor and di from the serialized object", () => {
        const element = {
            ...shape("a"),
            $type: "domainStory:actor",
            $descriptor: { name: "x" },
            di: { id: "di_a" },
        } as unknown as ElementRecord;

        stripBpmnProperties([element]);

        expect(JSON.parse(JSON.stringify(element))).toEqual({
            id: "a",
            type: `${ElementType.ACTOR}Person`,
        });
        // The key must be gone, or the spread into diagram-js attrs shadows
        // with `undefined`.
        expect("$type" in element).toBe(false);
    });

    it("leaves objects that never had them untouched", () => {
        const element = shape("a");

        stripBpmnProperties([element]);

        expect(element).toEqual({
            id: "a",
            type: `${ElementType.ACTOR}Person`,
        });
    });
});

describe("needsPreV050Repair", () => {
    it.each([
        { version: "0.4.0", expected: true, why: "clearly pre-v0.5.0" },
        { version: "0.5.0", expected: true, why: "the boundary is inclusive" },
        { version: "0.5.1", expected: true, why: "0.5.x still needs repair" },
        {
            version: "1.0.0",
            expected: false,
            why: "1.x already uses new names",
        },
        {
            version: "2.2.0",
            expected: false,
            why: "1.x already uses new names",
        },
        { version: "4.0.0", expected: false, why: "current format" },
        {
            version: "?",
            expected: true,
            why: "no declared version coerces to 0 — treat as ancient",
        },
        {
            version: "v1.0.0",
            expected: false,
            why: "a non-numeric prefix yields NaN, and NaN <= 0.5 is false",
        },
    ])("$version → $expected ($why)", ({ version, expected }) => {
        expect(needsPreV050Repair(version)).toBe(expected);
    });
});

const annotation = (id: string, extra: Record<string, unknown> = {}) =>
    ({
        id,
        type: ElementType.ANNOTATION,
        ...extra,
    }) as unknown as AnnotationRecord;

describe("useLegacyAnnotationNumberAsHeight", () => {
    it("moves a legacy `number` into `height` and retires the field", () => {
        const element = annotation("t1", { number: 80 });

        useLegacyAnnotationNumberAsHeight([element]);

        expect(element).toEqual({
            id: "t1",
            type: ElementType.ANNOTATION,
            height: 80,
        });
    });

    it("prefers an existing `height` but still drops `number`", () => {
        // Some versions wrote both. `height` is the field export owns, and the
        // leftover must not round-trip back out.
        const element = annotation("t1", { height: 120, number: 80 });

        useLegacyAnnotationNumberAsHeight([element]);

        expect(element.height).toBe(120);
        expect("number" in element).toBe(false);
    });

    it("leaves an unusable `height` of 0 to be replaced", () => {
        // A height of zero is no height at all, so the legacy value is better.
        const element = annotation("t1", { height: 0, number: 45 });

        useLegacyAnnotationNumberAsHeight([element]);

        expect(element.height).toBe(45);
    });

    it("ignores a non-numeric `number` rather than writing nonsense height", () => {
        const element = annotation("t1", { number: "80" });

        useLegacyAnnotationNumberAsHeight([element]);

        expect(element.height).toBeUndefined();
        expect("number" in element).toBe(false);
    });

    it("touches nothing that is not an annotation", () => {
        // An *activity's* number is its sequence number and must survive.
        const elements = aStory()
            .actor("alice")
            .workObject("invoice")
            .activity("alice", "invoice", { number: 3 })
            .build();

        useLegacyAnnotationNumberAsHeight(elements);

        expect(elements[2]).toMatchObject({ number: 3 });
    });
});

const numbers = (records: readonly ElementRecord[]) =>
    records.map((record) => (record as { number?: number | null }).number);

describe("repairSequenceNumbers", () => {
    it("fills the gaps without renumbering the sequence already in the file", () => {
        const elements = aStory()
            .actor("alice")
            .workObject("invoice")
            .activity("alice", "invoice", { number: 1 })
            .activity("alice", "invoice")
            .activity("alice", "invoice", { number: 3 })
            .activity("alice", "invoice", { number: null })
            .build();

        repairSequenceNumbers(elements);

        // 1 and 3 are reserved first, so the unnumbered activities take 2,
        // then 4.
        expect(numbers(elements)).toEqual([undefined, undefined, 1, 2, 3, 4]);
    });

    it("leaves an unnumbered activity unnumbered", () => {
        const elements = aStory()
            .actor("alice")
            .workObject("invoice")
            .activity("invoice", "alice")
            .build();

        repairSequenceNumbers(elements);

        expect(elements[2]).not.toHaveProperty("number");
    });

    it("takes the number off an activity that does not start at an actor", () => {
        // Earlier versions saved one when a direction change made a work
        // object the source; it is never drawn or replayed, but a later
        // reconnect onto an actor would keep it, as a second numbered
        // activity with sequence number 1.
        const elements = aStory()
            .actor("alice")
            .workObject("invoice")
            .workObject("receipt")
            .activity("alice", "invoice", { number: 1 })
            .activity("receipt", "invoice", { number: 1 })
            .activity("invoice", "alice", { number: 2 })
            .build();

        repairSequenceNumbers(elements);

        expect(numbers(elements)).toEqual([
            undefined,
            undefined,
            undefined,
            1,
            null,
            null,
        ]);
    });

    it("leaves an activity whose source is not in the story unnumbered", () => {
        // Pruning normally drops these; numbering one inflates the sequence.
        const elements = withoutElements(
            aStory()
                .actor("gone")
                .workObject("invoice")
                .activity("gone", "invoice")
                .build(),
            "gone",
        );

        repairSequenceNumbers(elements);

        expect(elements[1]).not.toHaveProperty("number");
    });

    it("ignores a sequence number an annotation link from an actor records", () => {
        // Only activities take part in the sequence, so the link reserves
        // nothing and keeps what it records.
        const elements = aStory()
            .actor("alice")
            .workObject("invoice")
            .annotation("note", { annotates: "alice" })
            .activity("alice", "invoice")
            .build();
        const annotationLink = elements.find(
            (element) => element.type === ElementType.ANNOTATION_LINK,
        )!;
        Object.assign(annotationLink, { number: 1 });

        repairSequenceNumbers(elements);

        expect(numbers(elements)).toEqual([
            undefined,
            undefined,
            undefined,
            1,
            1,
        ]);
    });

    it.each([
        { invalid: 0, why: "zero" },
        { invalid: -1, why: "negative" },
        { invalid: 2.5, why: "fractional" },
        { invalid: 10000, why: "too large" },
        { invalid: 4294967294, why: "huge" },
    ])(
        "gives a numbered activity with a $why sequence number the lowest free one",
        ({ invalid }) => {
            const elements = aStory()
                .actor("alice")
                .workObject("invoice")
                .activity("alice", "invoice", { number: 1 })
                .activity("alice", "invoice", { number: invalid })
                .activity("alice", "invoice", { number: 3 })
                .build();

            repairSequenceNumbers(elements);

            expect(numbers(elements)).toEqual([undefined, undefined, 1, 2, 3]);
        },
    );

    it("does not reserve an invalid sequence number for the activities it numbers", () => {
        const elements = aStory()
            .actor("alice")
            .workObject("invoice")
            .activity("alice", "invoice", { number: 2.5 })
            .activity("alice", "invoice")
            .build();

        repairSequenceNumbers(elements);

        expect(numbers(elements)).toEqual([undefined, undefined, 1, 2]);
    });

    it("takes an invalid number off an activity that does not start at an actor too", () => {
        const elements = aStory()
            .actor("alice")
            .workObject("invoice")
            .activity("invoice", "alice", { number: -1 })
            .build();

        repairSequenceNumbers(elements);

        expect(numbers(elements)).toEqual([undefined, undefined, null]);
    });

    it("numbers a story that carries no numbers at all from 1", () => {
        const elements = aStory()
            .actor("alice")
            .workObject("invoice")
            .activity("alice", "invoice")
            .activity("alice", "invoice")
            .build();

        repairSequenceNumbers(elements);

        expect(numbers(elements)).toEqual([undefined, undefined, 1, 2]);
    });
});

describe("repairStoryMetadata", () => {
    const stated = {
        title: "Invoicing",
        description: "How an invoice is paid",
        version: "4.0.0",
    };

    it("keeps the metadata a story document states", () => {
        expect(
            repairStoryMetadata({
                ...stated,
                scope: {
                    granularity: "coarse-grained",
                    pointInTime: "to-be",
                    domainPurity: "pure",
                },
            }),
        ).toEqual({
            ...stated,
            scope: {
                granularity: "coarse-grained",
                pointInTime: "to-be",
                domainPurity: "pure",
            },
        });
    });

    it("reads a null title as an empty one", () => {
        expect(repairStoryMetadata({ ...stated, title: null })).toEqual({
            ...stated,
            title: "",
        });
    });

    it("reads a null description as an empty one", () => {
        expect(repairStoryMetadata({ ...stated, description: null })).toEqual({
            ...stated,
            description: "",
        });
    });

    it("reads a null scope as no scope", () => {
        const repaired = repairStoryMetadata({ ...stated, scope: null });

        expect(repaired).toEqual(stated);
        expect("scope" in repaired).toBe(false);
    });

    it("leaves a story document without a scope without one", () => {
        expect("scope" in repairStoryMetadata(stated)).toBe(false);
    });

    it("reads a null scope value as no value, and keeps the scope", () => {
        const repaired = repairStoryMetadata({
            ...stated,
            scope: { granularity: null, pointInTime: null, domainPurity: null },
        });

        expect(repaired.scope).toEqual({});
        expect(Object.keys(repaired.scope ?? { missing: true })).toEqual([]);
    });

    it("keeps a scope value it does not know as it stands", () => {
        expect(
            repairStoryMetadata({
                ...stated,
                scope: {
                    granularity: "space-level",
                    pointInTime: "as-was",
                    domainPurity: "hybrid",
                },
            }).scope,
        ).toEqual({
            granularity: "space-level",
            pointInTime: "as-was",
            domainPurity: "hybrid",
        });
    });

    it("leaves the story document it repairs untouched", () => {
        const metadata = {
            title: null,
            description: null,
            version: "4.0.0",
            scope: { granularity: null },
        };

        repairStoryMetadata(metadata);

        expect(metadata).toEqual({
            title: null,
            description: null,
            version: "4.0.0",
            scope: { granularity: null },
        });
    });
});
