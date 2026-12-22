import { describe, expect, it } from "vitest";

import type { LabelRenameBatch } from "../LabelDictionary";
import type { LabeledElement } from "../labeledElement";
import {
    labelDictionaryOf,
    resolveRename,
    workObjectLabels,
} from "../labelDictionaryProjection";

/**
 * The order cases assume the en locale that CI runs with: its collation
 * follows the ICU root order, which puts a lowercase letter before its
 * uppercase form.
 */

function activity(id: string, label: string | undefined): LabeledElement {
    return { id, category: "activity", label };
}

function workObject(
    id: string,
    label: string | undefined,
    iconName = "Document",
): LabeledElement {
    return { id, category: "workObject", label, iconName };
}

/** A label that an untyped element record carries as null. */
const nullLabel = null as unknown as undefined;

/** A rename batch as an untyped host may hand it over. */
function untypedBatch(...entries: unknown[]): LabelRenameBatch {
    return entries as LabelRenameBatch;
}

function thrownBy(action: () => unknown): unknown {
    try {
        action();
    } catch (error) {
        return error;
    }
    throw new Error("expected the action to throw");
}

describe("labelDictionaryOf", () => {
    it("is empty for a domain story without activities or work objects", () => {
        expect(labelDictionaryOf([])).toEqual({
            activities: [],
            workObjects: [],
        });
    });

    it("lists each distinct activity label once", () => {
        expect(
            labelDictionaryOf([
                activity("a", "send"),
                activity("b", "send"),
                activity("c", "receive"),
            ]).activities,
        ).toEqual(["receive", "send"]);
    });

    it("lists each distinct work object label once", () => {
        expect(
            labelDictionaryOf([
                workObject("a", "invoice"),
                workObject("b", "invoice"),
                workObject("c", "receipt"),
            ]).workObjects,
        ).toEqual([
            { label: "invoice", iconName: "Document" },
            { label: "receipt", iconName: "Document" },
        ]);
    });

    it("keeps labels that differ only in case as two entries", () => {
        expect(
            labelDictionaryOf([
                activity("a", "Send"),
                activity("b", "send"),
                workObject("c", "Invoice"),
                workObject("d", "invoice"),
            ]),
        ).toEqual({
            activities: ["send", "Send"],
            workObjects: [
                { label: "invoice", iconName: "Document" },
                { label: "Invoice", iconName: "Document" },
            ],
        });
    });

    it("lists the same text on an activity and on a work object in both lists", () => {
        expect(
            labelDictionaryOf([
                activity("a", "order"),
                workObject("b", "order", "Cart"),
            ]),
        ).toEqual({
            activities: ["order"],
            workObjects: [{ label: "order", iconName: "Cart" }],
        });
    });

    it("leaves out an empty label and a missing one, but keeps whitespace", () => {
        expect(
            labelDictionaryOf([
                activity("a", ""),
                activity("b", undefined),
                activity("c", " "),
                workObject("d", ""),
                workObject("e", undefined),
                workObject("f", " "),
            ]),
        ).toEqual({
            activities: [" "],
            workObjects: [{ label: " ", iconName: "Document" }],
        });
    });

    it("leaves out a label that an untyped element record carries as null", () => {
        expect(
            labelDictionaryOf([
                activity("a", nullLabel),
                workObject("b", nullLabel),
            ]),
        ).toEqual({ activities: [], workObjects: [] });
    });

    it.each([
        ["case-insensitively", ["Banana", "apple"], ["apple", "Banana"]],
        ["a lowercase label first", ["Apple", "apple"], ["apple", "Apple"]],
        ["a lowercase label first", ["apple", "Apple"], ["apple", "Apple"]],
        ["by letter before case", ["B", "a", "A", "b"], ["a", "A", "b", "B"]],
        ["an accent after its base letter", ["b", "á", "a"], ["a", "á", "b"]],
        [
            "canonically equivalent texts in first-seen order",
            ["é", "é"],
            ["é", "é"],
        ],
        [
            "canonically equivalent texts in first-seen order",
            ["é", "é"],
            ["é", "é"],
        ],
    ])("sorts activity labels %s: %j", (_rule, labels, sorted) => {
        expect(
            labelDictionaryOf(
                labels.map((label, index) => activity(`a${index}`, label)),
            ).activities,
        ).toEqual(sorted);
    });

    it("sorts work object entries by label and keeps each entry's icon name", () => {
        expect(
            labelDictionaryOf([
                workObject("a", "Banana", "Fruit"),
                workObject("b", "apple", "Tree"),
                workObject("c", "Apple", "Logo"),
            ]).workObjects,
        ).toEqual([
            { label: "apple", iconName: "Tree" },
            { label: "Apple", iconName: "Logo" },
            { label: "Banana", iconName: "Fruit" },
        ]);
    });

    it("gives a work object entry the icon name of the first work object with that label", () => {
        expect(
            labelDictionaryOf([
                workObject("a", "invoice", "Document"),
                workObject("b", "invoice", "Letter"),
            ]).workObjects,
        ).toEqual([{ label: "invoice", iconName: "Document" }]);
    });
});

describe("workObjectLabels", () => {
    it("is empty for a domain story without work objects", () => {
        expect(workObjectLabels([activity("a", "send")])).toEqual([]);
    });

    it("lists distinct, non-empty work object labels in snapshot order, unsorted", () => {
        expect(
            workObjectLabels([
                workObject("a", "receipt"),
                activity("b", "send"),
                workObject("c", "Invoice"),
                workObject("d", "receipt"),
                workObject("e", ""),
                workObject("f", undefined),
                workObject("g", nullLabel),
                workObject("h", " "),
                activity("i", "archive"),
            ]),
        ).toEqual(["receipt", "Invoice", " "]);
    });
});

describe("resolveRename", () => {
    describe("validating the batch", () => {
        it.each([
            ["an unknown category", { category: "group" }, "group"],
            [
                "a missing category",
                { originalLabel: "a", label: "b" },
                "undefined",
            ],
            ["a null entry", null, "undefined"],
        ])("rejects %s", (_case, entry, shown) => {
            const error = thrownBy(() =>
                resolveRename([activity("a", "a")], untypedBatch(entry)),
            );

            expect(error).toBeInstanceOf(TypeError);
            expect(error).toHaveProperty(
                "message",
                `Unknown label category: ${shown}`,
            );
        });

        it("rejects one label mapped to two labels, even when no element carries it", () => {
            const error = thrownBy(() =>
                resolveRename(
                    [],
                    [
                        {
                            category: "activity",
                            originalLabel: "send",
                            label: "one",
                        },
                        {
                            category: "activity",
                            originalLabel: "send",
                            label: "two",
                        },
                    ],
                ),
            );

            expect(error).not.toBeInstanceOf(TypeError);
            expect(error).toBeInstanceOf(Error);
            expect(error).toHaveProperty(
                "message",
                "Conflicting replacements for activity label send",
            );
        });

        it("names the category of a conflicting work object mapping", () => {
            expect(() =>
                resolveRename(
                    [],
                    [
                        {
                            category: "workObject",
                            originalLabel: "doc",
                            label: "a",
                        },
                        {
                            category: "workObject",
                            originalLabel: "doc",
                            label: "b",
                        },
                    ],
                ),
            ).toThrow("Conflicting replacements for workObject label doc");
        });

        it("rejects a batch whose valid entries come before a conflict", () => {
            expect(() =>
                resolveRename(
                    [activity("a", "send")],
                    [
                        {
                            category: "activity",
                            originalLabel: "send",
                            label: "x",
                        },
                        {
                            category: "activity",
                            originalLabel: "other",
                            label: "y",
                        },
                        {
                            category: "activity",
                            originalLabel: "send",
                            label: "z",
                        },
                    ],
                ),
            ).toThrow("Conflicting replacements for activity label send");
        });

        it("lets the first failing entry in batch order decide the error", () => {
            const conflict = [
                { category: "activity", originalLabel: "send", label: "one" },
                { category: "activity", originalLabel: "send", label: "two" },
            ];

            expect(() =>
                resolveRename(
                    [],
                    untypedBatch({ category: "group" }, ...conflict),
                ),
            ).toThrow("Unknown label category: group");
            expect(() =>
                resolveRename(
                    [],
                    untypedBatch(...conflict, { category: "group" }),
                ),
            ).toThrow("Conflicting replacements for activity label send");
        });

        it("allows the same mapping twice", () => {
            expect(
                resolveRename(
                    [activity("a", "send")],
                    [
                        {
                            category: "activity",
                            originalLabel: "send",
                            label: "x",
                        },
                        {
                            category: "activity",
                            originalLabel: "send",
                            label: "x",
                        },
                    ],
                ),
            ).toEqual([{ elementId: "a", label: "x" }]);
        });

        it("allows one label mapped differently per category", () => {
            expect(
                resolveRename(
                    [activity("a", "send"), workObject("w", "send")],
                    [
                        {
                            category: "activity",
                            originalLabel: "send",
                            label: "x",
                        },
                        {
                            category: "workObject",
                            originalLabel: "send",
                            label: "y",
                        },
                    ],
                ),
            ).toEqual([
                { elementId: "a", label: "x" },
                { elementId: "w", label: "y" },
            ]);
        });
    });

    describe("resolving against the snapshot", () => {
        it("changes nothing for an empty batch", () => {
            expect(resolveRename([activity("a", "send")], [])).toEqual([]);
        });

        it("resolves swaps and category-specific mappings", () => {
            expect(
                resolveRename(
                    [
                        activity("a", "send"),
                        activity("b", "receive"),
                        workObject("w", "send"),
                    ],
                    [
                        {
                            category: "activity",
                            originalLabel: "send",
                            label: "receive",
                        },
                        {
                            category: "activity",
                            originalLabel: "receive",
                            label: "send",
                        },
                        {
                            category: "workObject",
                            originalLabel: "send",
                            label: "stored",
                        },
                    ],
                ),
            ).toEqual([
                { elementId: "a", label: "receive" },
                { elementId: "b", label: "send" },
                { elementId: "w", label: "stored" },
            ]);
        });

        it("renames only the elements of the mapping's category", () => {
            expect(
                resolveRename(
                    [
                        activity("a", "order"),
                        workObject("w", "order"),
                        activity("b", "order"),
                    ],
                    [
                        {
                            category: "workObject",
                            originalLabel: "order",
                            label: "cart",
                        },
                    ],
                ),
            ).toEqual([{ elementId: "w", label: "cart" }]);
        });

        it("resolves a chain against the snapshot, so each element changes once", () => {
            expect(
                resolveRename(
                    [activity("x", "a"), activity("y", "b")],
                    [
                        {
                            category: "activity",
                            originalLabel: "a",
                            label: "b",
                        },
                        {
                            category: "activity",
                            originalLabel: "b",
                            label: "c",
                        },
                    ],
                ),
            ).toEqual([
                { elementId: "x", label: "b" },
                { elementId: "y", label: "c" },
            ]);
        });

        it("merges one label into another that already exists", () => {
            expect(
                resolveRename(
                    [workObject("x", "bill"), workObject("y", "invoice")],
                    [
                        {
                            category: "workObject",
                            originalLabel: "bill",
                            label: "invoice",
                        },
                    ],
                ),
            ).toEqual([{ elementId: "x", label: "invoice" }]);
        });

        it("returns the changes in snapshot order, whatever the batch order", () => {
            expect(
                resolveRename(
                    [
                        activity("y", "b"),
                        workObject("w", "c"),
                        activity("x", "a"),
                    ],
                    [
                        {
                            category: "activity",
                            originalLabel: "a",
                            label: "1",
                        },
                        {
                            category: "workObject",
                            originalLabel: "c",
                            label: "3",
                        },
                        {
                            category: "activity",
                            originalLabel: "b",
                            label: "2",
                        },
                    ],
                ),
            ).toEqual([
                { elementId: "y", label: "2" },
                { elementId: "w", label: "3" },
                { elementId: "x", label: "1" },
            ]);
        });

        it("leaves out an unchanged target and an entry that matches nothing", () => {
            expect(
                resolveRename(
                    [activity("a", "send")],
                    [
                        {
                            category: "activity",
                            originalLabel: "send",
                            label: "send",
                        },
                        {
                            category: "workObject",
                            originalLabel: "missing",
                            label: "new",
                        },
                    ],
                ),
            ).toEqual([]);
        });

        it("accepts the empty label as a target", () => {
            expect(
                resolveRename(
                    [activity("a", "send")],
                    [
                        {
                            category: "activity",
                            originalLabel: "send",
                            label: "",
                        },
                    ],
                ),
            ).toEqual([{ elementId: "a", label: "" }]);
        });

        it("renames an element whose label is empty, but not one without a label", () => {
            expect(
                resolveRename(
                    [workObject("w", ""), workObject("u", undefined)],
                    [
                        {
                            category: "workObject",
                            originalLabel: "",
                            label: "invoice",
                        },
                    ],
                ),
            ).toEqual([{ elementId: "w", label: "invoice" }]);
        });

        it('renames an element whose label is the text "undefined", but not one without a label', () => {
            expect(
                resolveRename(
                    [activity("a", "undefined"), activity("b", undefined)],
                    [
                        {
                            category: "activity",
                            originalLabel: "undefined",
                            label: "x",
                        },
                    ],
                ),
            ).toEqual([{ elementId: "a", label: "x" }]);
        });

        it('never reaches an activity or a work object without a label when renaming "undefined"', () => {
            expect(
                resolveRename(
                    [activity("a", undefined), workObject("w", undefined)],
                    [
                        {
                            category: "activity",
                            originalLabel: "undefined",
                            label: "x",
                        },
                        {
                            category: "workObject",
                            originalLabel: "undefined",
                            label: "x",
                        },
                    ],
                ),
            ).toEqual([]);
        });

        it('never reaches an element whose label is null when renaming "null"', () => {
            expect(
                resolveRename(
                    [activity("a", nullLabel)],
                    [
                        {
                            category: "activity",
                            originalLabel: "null",
                            label: "x",
                        },
                    ],
                ),
            ).toEqual([]);
        });

        it.each([
            ["without an original label", undefined, undefined],
            ["with an original label of null", null, nullLabel],
        ])(
            "never reaches an element without a label from an untyped entry %s",
            (_case, originalLabel, label) => {
                expect(
                    resolveRename(
                        [activity("a", label), workObject("w", label)],
                        untypedBatch(
                            { category: "activity", originalLabel, label: "x" },
                            {
                                category: "workObject",
                                originalLabel,
                                label: "y",
                            },
                        ),
                    ),
                ).toEqual([]);
            },
        );
    });
});
