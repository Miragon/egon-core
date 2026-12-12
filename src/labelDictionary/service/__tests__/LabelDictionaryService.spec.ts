import { describe, expect, it } from "vitest";
import { LabelDictionaryService } from "../LabelDictionaryService";
import { IconDictionaryService } from "../../../iconSet/service";
import { IconStyleSheetPort } from "../../../iconSet/domain/ports/IconStyleSheetPort";
import { ElementTypes } from "../../../story/domain/elementTypes";
import type { StoryGraphPort } from "../../../story/domain/ports/StoryGraphPort";
import type {
    StoryGraph,
    StoryGraphElement,
} from "../../../story/domain/storyGraph";
import type { LabelChange } from "../../domain/labeledElement";
import type { LabelRenamePort } from "../../domain/ports/LabelRenamePort";
import { passThroughIconSanitizer } from "../../../__tests__/helpers/passThroughIconSanitizer";

/**
 * No canvas: the service reads the story graph through `StoryGraphPort` and
 * has a rename applied through `LabelRenamePort`, so one in-memory story
 * stands in for the canvas behind both ports (ADR TST-2, TST-5).
 * `IconDictionaryService` is real because turning artwork into a
 * `data:image/svg+xml,` URL depends on its ""-on-miss contract. The
 * projection's rules and which elements carry a label in the label
 * dictionary are pinned in the domain specs; one case each here shows the
 * service asks them.
 */

/** The style-sheet port is irrelevant here; icons are only ever read back. */
class NoopStyleSheetPort implements IconStyleSheetPort {
    addIconStyle(): void {}
    clearIconStyles(): void {}
}

/**
 * The elements of a story, whose labels a rename changes as the canvas
 * would: every change of one call lands together, and an unknown element id
 * changes nothing.
 */
class InMemoryStory implements StoryGraphPort, LabelRenamePort {
    /** One entry per rename the service had applied, i.e. per undo step. */
    readonly renames: (readonly LabelChange[])[] = [];

    constructor(private elements: readonly StoryGraphElement[]) {}

    storyGraph(): StoryGraph {
        return { backgroundId: "root", elements: this.elements };
    }

    rename(changes: readonly LabelChange[]): void {
        const known = new Set(this.elements.map(({ id }) => id));
        const unknown = changes.find(({ elementId }) => !known.has(elementId));
        if (unknown) {
            throw new Error(`No element ${unknown.elementId} to rename`);
        }
        const labelById = new Map(
            changes.map(({ elementId, label }) => [elementId, label]),
        );
        this.elements = this.elements.map((element) =>
            labelById.has(element.id)
                ? { ...element, label: labelById.get(element.id) }
                : element,
        );
        this.renames.push(changes);
    }

    /** Stands in for the user editing the story between two reads. */
    replace(elements: readonly StoryGraphElement[]): void {
        this.elements = elements;
    }
}

const activity = (id: string, label?: string): StoryGraphElement => ({
    id,
    type: "domainStory:activity",
    label,
    containerId: "root",
    stackIndex: 0,
    sourceId: "actor",
    targetId: "work",
});
const workObject = (
    id: string,
    iconName: string,
    label?: string,
): StoryGraphElement => ({
    id,
    type: `domainStory:workObject${iconName}`,
    label,
    containerId: "root",
    stackIndex: 0,
    bounds: { x: 0, y: 0, width: 50, height: 50 },
});
const actor = (id: string, label?: string): StoryGraphElement => ({
    id,
    type: "domainStory:actorPerson",
    label,
    containerId: "root",
    stackIndex: 0,
    bounds: { x: 0, y: 0, width: 50, height: 50 },
});

function makeSut(elements: readonly StoryGraphElement[]) {
    const iconDictionaryService = new IconDictionaryService(
        new NoopStyleSheetPort(),
        passThroughIconSanitizer,
    );
    const story = new InMemoryStory(elements);
    const service = new LabelDictionaryService(
        story,
        iconDictionaryService,
        story,
    );
    const artwork = (iconName: string, source: string) =>
        iconDictionaryService.upsertIconForType(
            ElementTypes.WORKOBJECT,
            iconName,
            source,
        );

    return { service, artwork, story };
}

describe("LabelDictionaryService", () => {
    describe("getLabelDictionary", () => {
        it("lists each distinct label once per category, sorted for reading, without empty or missing labels", () => {
            const { service, artwork } = makeSut([
                actor("p1", "Alice"),
                activity("a1", "send"),
                activity("a2", "send"),
                activity("a3", "Banana"),
                activity("a4", ""),
                activity("a5", undefined),
                activity("a6", "apple"),
                workObject("w1", "Doc", "send"),
                workObject("w2", "Doc", ""),
                workObject("w3", "Doc", undefined),
            ]);
            artwork("Doc", "<svg/>");

            expect(service.getLabelDictionary()).toStrictEqual({
                activities: [
                    { name: "apple", originalName: "apple" },
                    { name: "Banana", originalName: "Banana" },
                    { name: "send", originalName: "send" },
                ],
                workObjects: [
                    {
                        name: "send",
                        originalName: "send",
                        icon: "data:image/svg+xml,%3Csvg%2F%3E",
                    },
                ],
            });
        });

        it("keeps a work object editable when its icon has no artwork, without an icon field", () => {
            const { service } = makeSut([
                workObject("w1", "Missing", "invoice"),
            ]);

            expect(service.getLabelDictionary().workObjects).toStrictEqual([
                { name: "invoice", originalName: "invoice" },
            ]);
        });

        it("turns raw SVG artwork into a data URL but leaves a data URL untouched", () => {
            const { service, artwork } = makeSut([
                workObject("w1", "Raw", "raw"),
                workObject("w2", "Encoded", "encoded"),
            ]);
            artwork("Raw", "<svg/>");
            artwork("Encoded", "data:image/png;base64,AAA");

            const icons = Object.fromEntries(
                service
                    .getLabelDictionary()
                    .workObjects.map((entry) => [entry.name, entry.icon]),
            );
            expect(icons).toEqual({
                raw: "data:image/svg+xml,%3Csvg%2F%3E",
                encoded: "data:image/png;base64,AAA",
            });
        });

        it("percent-encodes raw SVG artwork, so a # in a color stays in the picture instead of starting a URL fragment", () => {
            const { service, artwork } = makeSut([
                workObject("w1", "Red", "alert"),
            ]);
            artwork("Red", '<svg fill="#ff0000"/>');

            expect(service.getLabelDictionary().workObjects[0]!.icon).toBe(
                "data:image/svg+xml,%3Csvg%20fill%3D%22%23ff0000%22%2F%3E",
            );
        });

        it("shows the icon of the first work object that carries a label", () => {
            const { service, artwork } = makeSut([
                workObject("w1", "First", "invoice"),
                workObject("w2", "Second", "invoice"),
            ]);
            artwork("First", "data:first");
            artwork("Second", "data:second");

            expect(service.getLabelDictionary().workObjects).toStrictEqual([
                {
                    name: "invoice",
                    originalName: "invoice",
                    icon: "data:first",
                },
            ]);
        });

        it("derives a fresh dictionary on every read", () => {
            const { service } = makeSut([
                activity("a1", "send"),
                workObject("w1", "Doc", "invoice"),
            ]);

            const first = service.getLabelDictionary();
            const second = service.getLabelDictionary();

            expect(first).not.toBe(second);
            expect(first.activities).not.toBe(second.activities);
            expect(first.workObjects).not.toBe(second.workObjects);
            expect(first.activities[0]).not.toBe(second.activities[0]);
            expect(first.workObjects[0]).not.toBe(second.workObjects[0]);
        });

        it("reads the labels anew on every call, so a changed label shows up", () => {
            const { service, story } = makeSut([
                activity("a1", "send"),
                workObject("w1", "Missing", "invoice"),
            ]);
            service.getLabelDictionary();

            story.replace([
                activity("a1", "receive"),
                workObject("w1", "Missing", "receipt"),
            ]);

            expect(service.getLabelDictionary()).toStrictEqual({
                activities: [{ name: "receive", originalName: "receive" }],
                workObjects: [{ name: "receipt", originalName: "receipt" }],
            });
        });

        it("hands out copies so a caller cannot change the next read", () => {
            const { service } = makeSut([
                activity("a1", "send"),
                workObject("w1", "Doc", "invoice"),
            ]);
            const dictionary = service.getLabelDictionary();
            (
                dictionary.activities as Array<{
                    name: string;
                    originalName: string;
                }>
            ).push({ name: "x", originalName: "x" });
            (dictionary.workObjects[0] as { name: string }).name = "changed";

            expect(service.getLabelDictionary()).toStrictEqual({
                activities: [{ name: "send", originalName: "send" }],
                workObjects: [{ name: "invoice", originalName: "invoice" }],
            });
        });
    });

    describe("workObjectLabels", () => {
        it("suggests each work object label once, in the order the work objects appear", () => {
            const { service } = makeSut([
                workObject("w1", "Doc", "receipt"),
                activity("a1", "send"),
                workObject("w2", "Doc", "invoice"),
                workObject("w3", "Doc", "receipt"),
                workObject("w4", "Doc", ""),
                workObject("w5", "Doc", undefined),
            ]);

            expect(service.workObjectLabels()).toEqual(["receipt", "invoice"]);
        });

        it("reads the labels anew on every call, so a new label is suggested and a removed one is not", () => {
            const { service, story } = makeSut([
                workObject("w1", "Doc", "receipt"),
            ]);
            service.workObjectLabels();

            story.replace([workObject("w2", "Doc", "invoice")]);

            expect(service.workObjectLabels()).toEqual(["invoice"]);
        });
    });

    describe("renameLabels", () => {
        it("applies the new labels, so the label dictionary shows them", () => {
            const { service, story } = makeSut([
                activity("a", "send"),
                workObject("w", "Missing", "invoice"),
            ]);

            service.renameLabels([
                { category: "activity", originalName: "send", name: "post" },
                {
                    category: "workObject",
                    originalName: "invoice",
                    name: "bill",
                },
            ]);

            expect(service.getLabelDictionary()).toStrictEqual({
                activities: [{ name: "post", originalName: "post" }],
                workObjects: [{ name: "bill", originalName: "bill" }],
            });
            expect(story.renames).toHaveLength(1);
        });

        it("resolves each rename against the labels as they are now", () => {
            const { service, story } = makeSut([activity("a", "send")]);
            service.getLabelDictionary();

            story.replace([activity("b", "send")]);

            expect(
                service.renameLabels([
                    {
                        category: "activity",
                        originalName: "send",
                        name: "post",
                    },
                ]),
            ).toEqual(["b"]);
            expect(story.storyGraph().elements).toEqual([
                activity("b", "post"),
            ]);
        });

        it("resolves swaps and category-specific mappings against one snapshot, as one rename", () => {
            const { service, story } = makeSut([
                activity("a", "send"),
                activity("b", "receive"),
                workObject("w", "Doc", "send"),
            ]);

            expect(
                service.renameLabels([
                    {
                        category: "activity",
                        originalName: "send",
                        name: "receive",
                    },
                    {
                        category: "activity",
                        originalName: "receive",
                        name: "send",
                    },
                    {
                        category: "workObject",
                        originalName: "send",
                        name: "stored",
                    },
                ]),
            ).toEqual(["a", "b", "w"]);
            expect(story.storyGraph().elements).toEqual([
                activity("a", "receive"),
                activity("b", "send"),
                workObject("w", "Doc", "stored"),
            ]);
            expect(story.renames).toHaveLength(1);
        });

        it("returns the renamed element ids in the order of the story, not of the batch", () => {
            const { service } = makeSut([
                workObject("w", "Doc", "send"),
                activity("a", "send"),
            ]);

            expect(
                service.renameLabels([
                    {
                        category: "activity",
                        originalName: "send",
                        name: "post",
                    },
                    {
                        category: "workObject",
                        originalName: "send",
                        name: "letter",
                    },
                ]),
            ).toEqual(["w", "a"]);
        });

        it("applies one rename per batch", () => {
            const { service, story } = makeSut([activity("a", "send")]);

            service.renameLabels([
                { category: "activity", originalName: "send", name: "post" },
            ]);
            service.renameLabels([
                { category: "activity", originalName: "post", name: "mail" },
            ]);

            expect(story.renames).toEqual([
                [{ elementId: "a", label: "post" }],
                [{ elementId: "a", label: "mail" }],
            ]);
        });

        it("rejects conflicting replacements before any label changes", () => {
            const { service, story } = makeSut([activity("a", "send")]);

            expect(() =>
                service.renameLabels([
                    {
                        category: "activity",
                        originalName: "send",
                        name: "one",
                    },
                    {
                        category: "activity",
                        originalName: "send",
                        name: "two",
                    },
                ]),
            ).toThrow(
                new Error("Conflicting replacements for activity label send"),
            );
            expect(story.renames).toEqual([]);
            expect(story.storyGraph().elements).toEqual([
                activity("a", "send"),
            ]);
        });

        it("rejects an unknown category before any label changes", () => {
            const { service, story } = makeSut([activity("a", "send")]);

            expect(() =>
                service.renameLabels([
                    {
                        category: "actor" as "activity",
                        originalName: "send",
                        name: "x",
                    },
                ]),
            ).toThrow(new TypeError("Unknown label category: actor"));
            expect(story.renames).toEqual([]);
            expect(story.storyGraph().elements).toEqual([
                activity("a", "send"),
            ]);
        });

        it("applies no rename for unchanged or unmatched entries", () => {
            const { service, story } = makeSut([activity("a", "send")]);

            expect(
                service.renameLabels([
                    {
                        category: "activity",
                        originalName: "send",
                        name: "send",
                    },
                    {
                        category: "workObject",
                        originalName: "missing",
                        name: "new",
                    },
                ]),
            ).toEqual([]);
            expect(story.renames).toEqual([]);
        });

        it('never reaches an activity or a work object without a label when renaming "undefined"', () => {
            const { service, story } = makeSut([
                activity("a", undefined),
                workObject("w", "Doc", undefined),
            ]);

            expect(
                service.renameLabels([
                    {
                        category: "activity",
                        originalName: "undefined",
                        name: "x",
                    },
                    {
                        category: "workObject",
                        originalName: "undefined",
                        name: "x",
                    },
                ]),
            ).toEqual([]);
            expect(story.renames).toEqual([]);
        });

        it('never reaches an element whose label is null when renaming "null"', () => {
            // An untyped host can leave null where the type says a string.
            const { service, story } = makeSut([
                activity("a", null as unknown as string),
            ]);

            expect(
                service.renameLabels([
                    {
                        category: "activity",
                        originalName: "null",
                        name: "x",
                    },
                ]),
            ).toEqual([]);
            expect(story.renames).toEqual([]);
        });

        it('renames an element whose label is the text "undefined"', () => {
            const { service, story } = makeSut([
                activity("a", "undefined"),
                activity("b", undefined),
            ]);

            expect(
                service.renameLabels([
                    {
                        category: "activity",
                        originalName: "undefined",
                        name: "x",
                    },
                ]),
            ).toEqual(["a"]);
            expect(story.storyGraph().elements).toEqual([
                activity("a", "x"),
                activity("b", undefined),
            ]);
        });

        it("renames an element whose label is empty, but not one without a label", () => {
            const { service, story } = makeSut([
                workObject("w", "Doc", ""),
                workObject("u", "Doc", undefined),
            ]);

            expect(
                service.renameLabels([
                    {
                        category: "workObject",
                        originalName: "",
                        name: "invoice",
                    },
                ]),
            ).toEqual(["w"]);
            expect(story.storyGraph().elements).toEqual([
                workObject("w", "Doc", "invoice"),
                workObject("u", "Doc", undefined),
            ]);
        });
    });
});
