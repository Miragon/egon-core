import { isMergeConflict, MergeConflictError } from "@miragon/modeler-api";
import { registerMergeConformance } from "@miragon/modeler-api/conformance";
import { describe, expect, it } from "vitest";

import { aNestedValue } from "../../../../__tests__/builders/largeStories";
import { mergeDomainStoryText } from "../../../../document";
import { readStoryDocumentText } from "../../../../story/domain/storyDocumentTextReader";
import {
    CONFLICTING_MERGES,
    DISJOINT_MERGES,
    INVALID_TEXTS,
    MERGE_BASE,
    MERGE_FIXTURES,
} from "./fixtures/mergeFixtures";

/**
 * Unit tier: the text merge reads and writes text and never draws a story
 * (ADR TST-2). The contract's merge cases (laws M1–M5) are its acceptance
 * test (ADR API-4), run against the export of the entry a host without a
 * canvas imports; the notation's rules are specified on the domain merge
 * (ADR DOC-7).
 */

function conflictOf(attempt: () => string): MergeConflictError {
    try {
        attempt();
    } catch (error) {
        if (error instanceof MergeConflictError) return error;
        throw error;
    }
    throw new Error("the merge returned a text instead of a conflict");
}

/** The same JSON value without the canonical layout. */
function compact(text: string): string {
    return JSON.stringify(JSON.parse(text));
}

describe("mergeDomainStoryText", () => {
    registerMergeConformance(mergeDomainStoryText, MERGE_FIXTURES, it);

    it.each(INVALID_TEXTS.map((text, index) => [index, text]))(
        "law M4 is checked with texts the import rejects: invalid text %i",
        (_index, text) => {
            expect(() => readStoryDocumentText(text)).toThrow();
        },
    );

    it.each(CONFLICTING_MERGES.map((fixture) => [fixture.name, fixture]))(
        "names what conflicts, whichever side is the draft: %s",
        (_name, fixture) => {
            const base = fixture.base ?? MERGE_BASE;
            expect(
                conflictOf(() =>
                    mergeDomainStoryText(base, fixture.external, fixture.draft),
                ).conflictingIds,
            ).toEqual(fixture.conflictingIds);
            expect(
                conflictOf(() =>
                    mergeDomainStoryText(base, fixture.draft, fixture.external),
                ).conflictingIds,
            ).toEqual(fixture.conflictingIds);
        },
    );

    it.each([
        ["the base", (invalid: string) => [invalid, MERGE_BASE, MERGE_BASE]],
        [
            "the outside text",
            (invalid: string) => [MERGE_BASE, invalid, MERGE_BASE],
        ],
        ["the draft", (invalid: string) => [MERGE_BASE, MERGE_BASE, invalid]],
    ])(
        "throws a conflict without ids when %s does not parse",
        (_which, texts) => {
            const [base, external, draft] = texts('{"iconSet":') as [
                string,
                string,
                string,
            ];
            const conflict = conflictOf(() =>
                mergeDomainStoryText(base, external, draft),
            );
            expect(isMergeConflict(conflict)).toBe(true);
            expect(conflict.conflictingIds).toEqual([]);
            expect(conflict.message).toBe(
                "The text is not a story document: it is not JSON",
            );
        },
    );

    it.each([
        ["the base", (invalid: string) => [invalid, MERGE_BASE, MERGE_BASE]],
        [
            "the outside text",
            (invalid: string) => [MERGE_BASE, invalid, MERGE_BASE],
        ],
        ["the draft", (invalid: string) => [MERGE_BASE, MERGE_BASE, invalid]],
    ])(
        "throws a conflict without ids when %s holds an annotation whose legacy height the import rejects",
        (_which, texts) => {
            const story = JSON.parse(MERGE_BASE) as {
                domainStory: { businessObjects: unknown[] };
            };
            story.domainStory.businessObjects.push({
                id: "note",
                type: "domainStory:textAnnotation",
                text: "x",
                x: 0,
                y: 0,
                width: 100,
                number: 0,
            });
            const [base, external, draft] = texts(JSON.stringify(story)) as [
                string,
                string,
                string,
            ];
            const conflict = conflictOf(() =>
                mergeDomainStoryText(base, external, draft),
            );
            expect(conflict.conflictingIds).toEqual([]);
            expect(conflict.message).toBe(
                'element "note".height: expected a positive number',
            );
        },
    );

    // Read as a story without elements, a file that a writer truncates before
    // it writes would remove every element the draft did not change.
    it.each(["", "\n"])(
        "throws a conflict without ids for the blank outside text %j",
        (blank) => {
            const conflict = conflictOf(() =>
                mergeDomainStoryText(MERGE_BASE, blank, MERGE_BASE),
            );
            expect(conflict.conflictingIds).toEqual([]);
            expect(conflict.message).toBe(
                "The text is not a story document: it is not JSON",
            );
        },
    );

    it("throws a conflict for a text in an older EGN shape, which a merge would rewrite", () => {
        const bareElementArray = JSON.stringify(
            (
                JSON.parse(MERGE_BASE) as {
                    domainStory: { businessObjects: unknown };
                }
            ).domainStory.businessObjects,
        );
        expect(
            conflictOf(() =>
                mergeDomainStoryText(MERGE_BASE, bareElementArray, MERGE_BASE),
            ).message,
        ).toBe("The text is not an EGN 4.0.0 story document");
    });

    it("merges a side whose element field reaches level 1,000, and refuses it one level deeper as the import does", () => {
        // An element record lies at level 4 of the text, its field at 5.
        const withNotes = (levels: number): string => {
            const story = JSON.parse(MERGE_BASE) as {
                domainStory: { businessObjects: Record<string, unknown>[] };
            };
            story.domainStory.businessObjects[0]!["notes"] =
                aNestedValue(levels);
            return JSON.stringify(story);
        };

        const merged = mergeDomainStoryText(
            MERGE_BASE,
            MERGE_BASE,
            withNotes(996),
        );
        expect(JSON.parse(merged)).toEqual(JSON.parse(withNotes(996)));
        expect(() => readStoryDocumentText(merged)).not.toThrow();

        const conflict = conflictOf(() =>
            mergeDomainStoryText(MERGE_BASE, withNotes(997), MERGE_BASE),
        );
        expect(conflict.conflictingIds).toEqual([]);
        expect(conflict.message).toBe(
            "domainStory.businessObjects[0].notes: a value nested more than 1000 levels deep",
        );
    });

    it("M1: keeps a draft that states its scope as null when the outside is unchanged", () => {
        const story = JSON.parse(MERGE_BASE) as {
            domainStory: { scope?: unknown };
        };
        story.domainStory.scope = null;
        const draft = JSON.stringify(story, null, 4);
        expect(
            compact(mergeDomainStoryText(MERGE_BASE, MERGE_BASE, draft)),
        ).toBe(compact(draft));
        expect(compact(mergeDomainStoryText(draft, draft, draft))).toBe(
            compact(draft),
        );
    });

    it("M1: keeps a draft's record as written when the outside is unchanged, even where the import would repair it", () => {
        const legacyNote = {
            id: "legacyNote",
            type: "domainStory:textAnnotation",
            text: "x",
            x: 0,
            y: 0,
            width: 100,
            number: 30,
            $type: "domainStory:textAnnotation",
        };
        const story = JSON.parse(MERGE_BASE) as {
            domainStory: { businessObjects: unknown[] };
        };
        story.domainStory.businessObjects.push(legacyNote);
        const draft = JSON.stringify(story, null, 4);
        const recordIn = (text: string): unknown =>
            (
                JSON.parse(text) as {
                    domainStory: { businessObjects: { id: string }[] };
                }
            ).domainStory.businessObjects.find(
                (record) => record.id === legacyNote.id,
            );
        expect(
            recordIn(mergeDomainStoryText(MERGE_BASE, MERGE_BASE, draft)),
        ).toEqual(legacyNote);
        expect(recordIn(mergeDomainStoryText(draft, draft, draft))).toEqual(
            legacyNote,
        );
    });

    describe("a reference a side's own text leaves unresolved", () => {
        interface EditableText {
            domainStory: {
                title: string;
                businessObjects: Record<string, unknown>[];
            };
        }

        function editedBase(edit: (story: EditableText) => void): string {
            const story = JSON.parse(MERGE_BASE) as EditableText;
            edit(story);
            return JSON.stringify(story, null, 4);
        }

        it("M1: keeps a text whose activity names a missing group in parent, which the import keeps as it stands", () => {
            const withStrayParent = (story: EditableText) => {
                story.domainStory.businessObjects.find(
                    (record) => record["id"] === "connection_buys",
                )!["parent"] = "shape_gone";
            };
            const base = editedBase(withStrayParent);
            const draft = editedBase((story) => {
                withStrayParent(story);
                story.domainStory.title = "After";
            });

            expect(compact(mergeDomainStoryText(base, base, draft))).toBe(
                compact(draft),
            );
            expect(compact(mergeDomainStoryText(draft, draft, draft))).toBe(
                compact(draft),
            );
        });

        it("throws a conflict, not a text the import rejects, when the outside adds the missing end of a connection the draft holds without waypoints", () => {
            const external = editedBase((story) => {
                story.domainStory.businessObjects.push({
                    id: "shape_popcorn",
                    type: "domainStory:workObjectDocument",
                    name: "Popcorn",
                    x: 500,
                    y: 300,
                });
            });
            const draft = editedBase((story) => {
                story.domainStory.businessObjects.push({
                    id: "connection_pays",
                    type: "domainStory:activity",
                    name: "pays",
                    number: 3,
                    source: "shape_customer",
                    target: "shape_popcorn",
                    waypoints: [],
                });
            });
            expect(() => readStoryDocumentText(draft)).not.toThrow();

            for (const [outside, own] of [
                [external, draft],
                [draft, external],
            ] as const) {
                expect(
                    conflictOf(() =>
                        mergeDomainStoryText(MERGE_BASE, outside, own),
                    ).conflictingIds,
                ).toEqual(["connection_pays", "shape_popcorn"]);
            }
        });
    });

    it("writes the canonical text also for texts in another layout", () => {
        const [fixture] = DISJOINT_MERGES;
        expect(
            mergeDomainStoryText(
                compact(MERGE_BASE),
                compact(fixture!.external),
                compact(fixture!.draft),
            ),
        ).toBe(fixture!.merged);
    });
});
