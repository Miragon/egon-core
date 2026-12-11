import { describe, expect, it, vi } from "vitest";
import { LabelDictionaryService } from "../LabelDictionaryService";
import { IconDictionaryService } from "../../../iconSet/service";
import { IconStyleSheetPort } from "../../../iconSet/domain/ports/IconStyleSheetPort";
import { ElementTypes } from "../../../story/domain/elementTypes";
import type { LabeledElement } from "../../domain/labeledElement";
import type { LabelSnapshotPort } from "../../domain/ports/LabelSnapshotPort";
import { passThroughIconSanitizer } from "../../../__tests__/helpers/passThroughIconSanitizer";

/**
 * No canvas: the service reads its snapshot through `LabelSnapshotPort`, so
 * literal labeled elements stand in for the canvas (ADR TST-2, TST-5).
 * `IconDictionaryService` is real because turning artwork into a
 * `data:image/svg+xml,` URL depends on its ""-on-miss contract. The
 * projection's rules are pinned in the domain spec; one case each here shows
 * the service asks it.
 */

/** The style-sheet port is irrelevant here; icons are only ever read back. */
class NoopStyleSheetPort implements IconStyleSheetPort {
    addIconStyle(): void {}
    clearIconStyles(): void {}
}

class InMemoryLabels implements LabelSnapshotPort {
    constructor(private elements: readonly LabeledElement[]) {}

    labeledElements(): readonly LabeledElement[] {
        return this.elements;
    }

    /** Stands in for the user editing labels between two reads. */
    replace(elements: readonly LabeledElement[]): void {
        this.elements = elements;
    }
}

const activity = (id: string, label?: string): LabeledElement => ({
    id,
    category: "activity",
    label,
});
const workObject = (
    id: string,
    iconName: string,
    label?: string,
): LabeledElement => ({ id, category: "workObject", label, iconName });

function makeSut(elements: readonly LabeledElement[]) {
    const iconDictionaryService = new IconDictionaryService(
        new NoopStyleSheetPort(),
        passThroughIconSanitizer,
    );
    const commandStack = { execute: vi.fn() };
    const labels = new InMemoryLabels(elements);
    const service = new LabelDictionaryService(
        labels,
        iconDictionaryService,
        commandStack as any,
    );
    const artwork = (iconName: string, source: string) =>
        iconDictionaryService.upsertIconForType(
            ElementTypes.WORKOBJECT,
            iconName,
            source,
        );

    return { service, artwork, commandStack, labels };
}

describe("LabelDictionaryService", () => {
    describe("getLabelDictionary", () => {
        it("lists each distinct label once per category, sorted for reading, without empty or missing labels", () => {
            const { service, artwork } = makeSut([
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
            const { service, labels } = makeSut([
                activity("a1", "send"),
                workObject("w1", "Missing", "invoice"),
            ]);
            service.getLabelDictionary();

            labels.replace([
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
            const { service, labels } = makeSut([
                workObject("w1", "Doc", "receipt"),
            ]);
            service.workObjectLabels();

            labels.replace([workObject("w2", "Doc", "invoice")]);

            expect(service.workObjectLabels()).toEqual(["invoice"]);
        });
    });

    describe("renameLabels", () => {
        it("resolves each rename against the labels as they are now", () => {
            const { service, labels, commandStack } = makeSut([
                activity("a", "send"),
            ]);
            service.getLabelDictionary();

            labels.replace([activity("b", "send")]);

            expect(
                service.renameLabels([
                    {
                        category: "activity",
                        originalName: "send",
                        name: "post",
                    },
                ]),
            ).toEqual(["b"]);
            expect(commandStack.execute).toHaveBeenCalledWith(
                "labels.renameBatch",
                { changes: [{ elementId: "b", label: "post" }] },
            );
        });

        it("resolves swaps and category-specific mappings against one snapshot, in one command", () => {
            const { service, commandStack } = makeSut([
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
            expect(commandStack.execute).toHaveBeenCalledTimes(1);
            expect(commandStack.execute).toHaveBeenCalledWith(
                "labels.renameBatch",
                {
                    changes: [
                        { elementId: "a", label: "receive" },
                        { elementId: "b", label: "send" },
                        { elementId: "w", label: "stored" },
                    ],
                },
            );
        });

        it("rejects conflicting replacements before starting a command", () => {
            const { service, commandStack } = makeSut([activity("a", "send")]);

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
            expect(commandStack.execute).not.toHaveBeenCalled();
        });

        it("rejects an unknown category before starting a command", () => {
            const { service, commandStack } = makeSut([activity("a", "send")]);

            expect(() =>
                service.renameLabels([
                    {
                        category: "actor" as "activity",
                        originalName: "send",
                        name: "x",
                    },
                ]),
            ).toThrow(new TypeError("Unknown label category: actor"));
            expect(commandStack.execute).not.toHaveBeenCalled();
        });

        it("does not create history for unchanged or unmatched entries", () => {
            const { service, commandStack } = makeSut([activity("a", "send")]);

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
            expect(commandStack.execute).not.toHaveBeenCalled();
        });

        it('never reaches an activity or a work object without a label when renaming "undefined"', () => {
            const { service, commandStack } = makeSut([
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
            expect(commandStack.execute).not.toHaveBeenCalled();
        });

        it('never reaches an element whose label is null when renaming "null"', () => {
            // An untyped host can leave null where the type says a string.
            const { service, commandStack } = makeSut([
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
            expect(commandStack.execute).not.toHaveBeenCalled();
        });

        it('renames an element whose label is the text "undefined"', () => {
            const { service, commandStack } = makeSut([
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
            expect(commandStack.execute).toHaveBeenCalledWith(
                "labels.renameBatch",
                { changes: [{ elementId: "a", label: "x" }] },
            );
        });

        it("renames an element whose label is empty, but not one without a label", () => {
            const { service, commandStack } = makeSut([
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
            expect(commandStack.execute).toHaveBeenCalledWith(
                "labels.renameBatch",
                { changes: [{ elementId: "w", label: "invoice" }] },
            );
        });
    });
});
