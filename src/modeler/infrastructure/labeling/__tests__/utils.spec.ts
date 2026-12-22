import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Element } from "diagram-js/lib/model/Types";
import EventBus from "diagram-js/lib/core/EventBus";

import {
    approximateArialSize11TextWidthInPixel,
    createAutocompleteForEdit,
    getLabel,
    setLabel,
} from "../utils";
import { ElementType } from "../../../../story/domain/elementTypes";

/** Unit tier: jsdom supplies the DOM these handlers manipulate; no canvas needed. */

/** The autocomplete gates on `type` alone. */
function makeElement(type: string): Element {
    return {
        type,
        businessObject: { name: "" },
    } as unknown as Element;
}

type EditingBox = HTMLElement;

interface Harness {
    editingBox: EditingBox;
    element: Element;
    eventBus: EventBus;
    fire: ReturnType<typeof vi.spyOn>;
}

/**
 * A real EventBus, because the session ends on `directEditing.complete`/`cancel`.
 * The suggestion list hangs off the editing box's parent.
 */
function setup(type: string, editingBox = makeEditingBox()): Harness {
    const eventBus = new EventBus();

    return {
        editingBox,
        element: makeElement(type),
        eventBus,
        fire: vi.spyOn(eventBus, "fire"),
    };
}

/** The recycled contenteditable box, in a parent like diagram-js's, attached so clicks reach the document. */
function makeEditingBox(): EditingBox {
    const container = document.createElement("div");
    const editingBox = document.createElement("div") as EditingBox;
    editingBox.className = "djs-direct-editing-content";
    container.appendChild(editingBox);
    document.body.appendChild(container);
    return editingBox;
}

/** Simulate a keystroke that mutates the box text, then fire its input event. */
function typeInto(editingBox: EditingBox, text: string) {
    editingBox.textContent = text;
    editingBox.dispatchEvent(new Event("input"));
}

/** Dispatch a cancelable keydown so preventDefault has an observable effect. */
function pressKey(
    editingBox: EditingBox,
    key: string,
    opts: { shiftKey?: boolean } = {},
): KeyboardEvent {
    const event = new KeyboardEvent("keydown", {
        key,
        shiftKey: opts.shiftKey ?? false,
        cancelable: true,
        bubbles: true,
    });
    editingBox.dispatchEvent(event);
    return event;
}

/** The item <div>s currently rendered in the suggestion list. */
function listItems(): HTMLDivElement[] {
    const list = document.querySelector(".autocomplete-items");
    return list ? Array.from(list.getElementsByTagName("div")) : [];
}

/** Index of the highlighted suggestion, or -1 when none is active. */
function activeIndex(): number {
    return listItems().findIndex((item) =>
        item.classList.contains("autocomplete-active"),
    );
}

const WORK_OBJECT_TYPE = ElementType.WORK_OBJECT + "Document";
const ACTOR_TYPE = ElementType.ACTOR + "Person";
const IMAGE_EVENT_HANDLER_LABEL =
    '<img src=x onerror="window.__egonImagePayload=1">';
const ATTRIBUTE_BREAKOUT_LABEL =
    '\'><img src=x onerror="window.__egonAttributePayload=1">';
const SPECIAL_CHARACTER_LABELS = [
    "<tag>",
    "Research & Development",
    "single ' quote",
    'double " quote',
    "&lt;tag&gt;",
    IMAGE_EVENT_HANDLER_LABEL,
    ATTRIBUTE_BREAKOUT_LABEL,
];

// Each call registers a document click listener that survives DOM resets, so
// detach them per test.
const originalAddEventListener = document.addEventListener.bind(document);
const registeredClickListeners: EventListener[] = [];

beforeEach(() => {
    document.body.innerHTML = "";
    registeredClickListeners.length = 0;
    vi.spyOn(document, "addEventListener").mockImplementation(
        (type, listener, options) => {
            if (type === "click") {
                registeredClickListeners.push(listener as EventListener);
            }
            originalAddEventListener(type, listener as EventListener, options);
        },
    );
});

afterEach(() => {
    for (const listener of registeredClickListeners) {
        document.removeEventListener("click", listener);
    }
});

describe("approximateArialSize11TextWidthInPixel", () => {
    it("returns the character count times the median glyph width", () => {
        expect(approximateArialSize11TextWidthInPixel("abcd")).toBeCloseTo(
            4 * 5.1,
        );
    });

    it("returns 0 for empty text", () => {
        expect(approximateArialSize11TextWidthInPixel("")).toBe(0);
    });

    it("returns 0 for undefined text", () => {
        expect(
            approximateArialSize11TextWidthInPixel(
                undefined as unknown as string,
            ),
        ).toBe(0);
    });

    it("reproduces the old calculateTextWidth via the renderer's /2 + 20 offset", () => {
        const name = "Order";
        const rendererOffset =
            approximateArialSize11TextWidthInPixel(name) / 2 + 20;
        expect(rendererOffset).toBeCloseTo((name.length * 5.1) / 2 + 20);
    });
});

describe("label field translation", () => {
    it("reads a label from a canvas element's business object", () => {
        expect(
            getLabel({
                type: "diagram:shape",
                businessObject: {
                    type: ElementType.ACTOR + "Person",
                    name: "Buyer",
                },
            } as unknown as Element),
        ).toBe("Buyer");
    });

    it("falls back to the element itself as the semantic object", () => {
        expect(
            getLabel({
                type: ElementType.ANNOTATION,
                text: "Remember this",
            } as unknown as Element),
        ).toBe("Remember this");
    });

    it("preserves the empty-value fallback for a supported field", () => {
        expect(
            getLabel({
                type: ElementType.GROUP,
                name: undefined,
            } as unknown as Element),
        ).toBe("");
    });

    it("returns undefined for unsupported semantics", () => {
        expect(
            getLabel({
                type: ElementType.ANNOTATION_LINK,
                name: "not a label",
            } as unknown as Element),
        ).toBeUndefined();
    });

    it("writes the selected semantic field through a business object", () => {
        const element = {
            businessObject: {
                type: ElementType.ANNOTATION,
                text: "old",
            },
        } as unknown as Element;

        expect(setLabel(element, "new")).toBe(element);
        expect(element.businessObject.text).toBe("new");
    });

    it("does not write any field for unsupported semantics", () => {
        const semantic = {
            type: ElementType.ANNOTATION_LINK,
            name: "unchanged",
            text: "also unchanged",
        };
        const element = { businessObject: semantic } as unknown as Element;

        expect(setLabel(element, "new")).toBe(element);
        expect(semantic).toEqual({
            type: ElementType.ANNOTATION_LINK,
            name: "unchanged",
            text: "also unchanged",
        });
    });
});

describe("createAutocompleteForEdit", () => {
    describe("actors", () => {
        it("creates no list on input and ignores keydown", () => {
            const { editingBox, element, eventBus } = setup(ACTOR_TYPE);
            createAutocompleteForEdit(
                editingBox,
                ["Person", "Team"],
                element,
                eventBus,
            );

            typeInto(editingBox, "Pe");
            expect(document.querySelector(".autocomplete-items")).toBeNull();

            const event = pressKey(editingBox, "ArrowDown");
            expect(event.defaultPrevented).toBe(false);
        });
    });

    describe("search filtering", () => {
        it("lists all names for an empty search term", () => {
            const { editingBox, element, eventBus } = setup(WORK_OBJECT_TYPE);
            createAutocompleteForEdit(
                editingBox,
                ["Apple", "Banana", "Cherry"],
                element,
                eventBus,
            );

            typeInto(editingBox, "");
            expect(listItems().map((i) => i.textContent)).toEqual([
                "Apple",
                "Banana",
                "Cherry",
            ]);
        });

        it("filters case-insensitively by prefix and de-duplicates", () => {
            const { editingBox, element, eventBus } = setup(WORK_OBJECT_TYPE);
            createAutocompleteForEdit(
                editingBox,
                ["Apple", "Apricot", "Apple", "Banana"],
                element,
                eventBus,
            );

            // lowercase input must still match the capitalised names
            typeInto(editingBox, "ap");
            expect(listItems().map((i) => i.textContent)).toEqual([
                "Apple",
                "Apricot",
            ]);
        });

        it.each([
            ["<t", "<tag>"],
            ["research &", "Research & Development"],
            ["single '", "single ' quote"],
            ['double "', 'double " quote'],
            ["&lt;", "&lt;tag&gt;"],
            ["<img", IMAGE_EVENT_HANDLER_LABEL],
            ["'><img", ATTRIBUTE_BREAKOUT_LABEL],
        ])("matches the special-character prefix %s", (prefix, label) => {
            const { editingBox, element, eventBus } = setup(WORK_OBJECT_TYPE);
            createAutocompleteForEdit(
                editingBox,
                SPECIAL_CHARACTER_LABELS,
                element,
                eventBus,
            );

            typeInto(editingBox, prefix);

            expect(listItems().map((item) => item.textContent)).toEqual([
                label,
            ]);
        });

        it("preserves line breaks while filtering the editor text", () => {
            const { editingBox, element, eventBus } = setup(WORK_OBJECT_TYPE);
            createAutocompleteForEdit(
                editingBox,
                ["first line\nsecond line", "first line only"],
                element,
                eventBus,
            );

            typeInto(editingBox, "first line\n");

            expect(listItems().map((item) => item.textContent)).toEqual([
                "first line\nsecond line",
            ]);
        });

        it("renders every label as text without injected elements or attributes", () => {
            const { editingBox, element, eventBus } = setup(WORK_OBJECT_TYPE);
            createAutocompleteForEdit(
                editingBox,
                SPECIAL_CHARACTER_LABELS,
                element,
                eventBus,
            );

            typeInto(editingBox, "");

            const items = listItems();
            expect(items.map((item) => item.textContent)).toEqual(
                SPECIAL_CHARACTER_LABELS,
            );
            for (const item of items) {
                expect(item.childElementCount).toBe(0);
                expect(item.attributes).toHaveLength(0);
            }
            expect(
                document.querySelector(
                    ".autocomplete-items img, .autocomplete-items input, .autocomplete-items [onerror]",
                ),
            ).toBeNull();
        });
    });

    describe("keyboard navigation", () => {
        it("moves and wraps the active highlight with the arrow keys", () => {
            const { editingBox, element, eventBus } = setup(WORK_OBJECT_TYPE);
            createAutocompleteForEdit(
                editingBox,
                ["Alpha", "Beta", "Gamma"],
                element,
                eventBus,
            );
            typeInto(editingBox, "");

            expect(activeIndex()).toBe(-1);

            expect(pressKey(editingBox, "ArrowDown").defaultPrevented).toBe(
                true,
            );
            expect(activeIndex()).toBe(0);

            pressKey(editingBox, "ArrowDown");
            pressKey(editingBox, "ArrowDown");
            expect(activeIndex()).toBe(2);

            // past the end wraps back to the first item
            pressKey(editingBox, "ArrowDown");
            expect(activeIndex()).toBe(0);

            // before the start wraps to the last item
            expect(pressKey(editingBox, "ArrowUp").defaultPrevented).toBe(true);
            expect(activeIndex()).toBe(2);
        });
    });

    describe("selection", () => {
        it("puts a focused suggestion into the editor before normal Enter completion", () => {
            const { editingBox, element, eventBus, fire } =
                setup(WORK_OBJECT_TYPE);
            const committedValues: string[] = [];

            // DirectEditing's bubbling keydown handler registers first, as in production.
            editingBox.addEventListener("keydown", (event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                    committedValues.push(editingBox.innerText);
                }
            });
            createAutocompleteForEdit(
                editingBox,
                ["Apple", "Banana"],
                element,
                eventBus,
            );
            typeInto(editingBox, "");
            pressKey(editingBox, "ArrowDown"); // focus "Apple"

            const event = pressKey(editingBox, "Enter");

            expect(event.defaultPrevented).toBe(true);
            expect(editingBox.innerText).toBe("Apple");
            expect(committedValues).toEqual(["Apple"]);
            expect(element.businessObject.name).toBe("");
            expect(fire).not.toHaveBeenCalledWith("element.changed", {
                element,
            });
        });

        it("inserts a linebreak on Shift+Enter instead of selecting", () => {
            const { editingBox, element, eventBus, fire } =
                setup(WORK_OBJECT_TYPE);
            createAutocompleteForEdit(
                editingBox,
                ["Apple", "Banana"],
                element,
                eventBus,
            );
            typeInto(editingBox, "");
            pressKey(editingBox, "ArrowDown");

            const event = pressKey(editingBox, "Enter", { shiftKey: true });

            expect(event.defaultPrevented).toBe(false);
            expect(element.businessObject.name).toBe("");
            expect(fire).not.toHaveBeenCalled();
        });

        it("selects nothing on Enter without a focused suggestion", () => {
            const { editingBox, element, eventBus, fire } =
                setup(WORK_OBJECT_TYPE);
            createAutocompleteForEdit(
                editingBox,
                ["Apple", "Banana"],
                element,
                eventBus,
            );
            typeInto(editingBox, ""); // currentFocus resets to -1

            pressKey(editingBox, "Enter");

            expect(element.businessObject.name).toBe("");
            expect(fire).not.toHaveBeenCalled();
        });

        it("activates and refocuses the box when a suggestion is clicked", () => {
            const { editingBox, element, eventBus } = setup(WORK_OBJECT_TYPE);
            const focusSpy = vi.spyOn(editingBox, "focus");
            createAutocompleteForEdit(
                editingBox,
                ["Apple", "Banana"],
                element,
                eventBus,
            );
            typeInto(editingBox, "");

            listItems()[1].dispatchEvent(
                new MouseEvent("click", { bubbles: true, cancelable: true }),
            );

            expect(activeIndex()).toBe(1);
            expect(focusSpy).toHaveBeenCalled();
        });

        it.each(SPECIAL_CHARACTER_LABELS)(
            "places the original label into the editor verbatim: %s",
            (label) => {
                const { editingBox, element, eventBus } =
                    setup(WORK_OBJECT_TYPE);
                createAutocompleteForEdit(
                    editingBox,
                    [label],
                    element,
                    eventBus,
                );
                typeInto(editingBox, "");
                pressKey(editingBox, "ArrowDown");

                pressKey(editingBox, "Enter");

                expect(editingBox.innerText).toBe(label);
            },
        );
    });

    describe("listener cleanup", () => {
        it("stops rebuilding the list after Enter-selection", () => {
            const { editingBox, element, eventBus } = setup(WORK_OBJECT_TYPE);
            createAutocompleteForEdit(
                editingBox,
                ["Apple", "Banana"],
                element,
                eventBus,
            );
            typeInto(editingBox, "");
            pressKey(editingBox, "ArrowDown");
            pressKey(editingBox, "Enter");

            // the input listener is gone: clearing the list and typing again
            // must not resurrect it
            document.querySelector(".autocomplete-items")?.remove();
            typeInto(editingBox, "Banana");

            expect(document.querySelector(".autocomplete-items")).toBeNull();
        });

        it("removes the list and its listener on an outside click", () => {
            const { editingBox, element, eventBus } = setup(WORK_OBJECT_TYPE);
            createAutocompleteForEdit(
                editingBox,
                ["Apple", "Banana"],
                element,
                eventBus,
            );
            typeInto(editingBox, "");
            expect(
                document.querySelector(".autocomplete-items"),
            ).not.toBeNull();

            document.body.dispatchEvent(
                new MouseEvent("click", { bubbles: true }),
            );
            expect(document.querySelector(".autocomplete-items")).toBeNull();

            // the input listener was torn down alongside the list
            typeInto(editingBox, "Apple");
            expect(document.querySelector(".autocomplete-items")).toBeNull();
        });

        it("keeps the list open when clicking the editing box or a suggestion", () => {
            const { editingBox, element, eventBus } = setup(WORK_OBJECT_TYPE);
            createAutocompleteForEdit(
                editingBox,
                ["Apple", "Banana"],
                element,
                eventBus,
            );
            typeInto(editingBox, "");

            editingBox.dispatchEvent(
                new MouseEvent("click", { bubbles: true }),
            );
            expect(
                document.querySelector(".autocomplete-items"),
            ).not.toBeNull();

            listItems()[0].dispatchEvent(
                new MouseEvent("click", { bubbles: true }),
            );
            expect(
                document.querySelector(".autocomplete-items"),
            ).not.toBeNull();
        });
    });

    describe("two editing boxes on one page", () => {
        /** The suggestions under one box, which another box must leave alone. */
        function suggestionsOf(editingBox: EditingBox): (string | null)[] {
            return Array.from(
                editingBox.parentElement!.querySelectorAll(
                    ".autocomplete-items > div",
                ),
            ).map((item) => item.textContent);
        }

        function highlightedOf(editingBox: EditingBox): (string | null)[] {
            return Array.from(
                editingBox.parentElement!.querySelectorAll(
                    ".autocomplete-active",
                ),
            ).map((item) => item.textContent);
        }

        function twoBoxesWithSuggestions() {
            const first = setup(WORK_OBJECT_TYPE);
            createAutocompleteForEdit(
                first.editingBox,
                ["Apple", "Apricot"],
                first.element,
                first.eventBus,
            );
            typeInto(first.editingBox, "");

            const second = setup(WORK_OBJECT_TYPE);
            createAutocompleteForEdit(
                second.editingBox,
                ["Banana", "Blueberry"],
                second.element,
                second.eventBus,
            );
            typeInto(second.editingBox, "");
            return { first: first.editingBox, second: second.editingBox };
        }

        it("each box keeps its own suggestion list", () => {
            const { first, second } = twoBoxesWithSuggestions();

            expect(suggestionsOf(first)).toEqual(["Apple", "Apricot"]);
            expect(suggestionsOf(second)).toEqual(["Banana", "Blueberry"]);
        });

        it("the arrow keys move the highlight in their own box's list", () => {
            const { first, second } = twoBoxesWithSuggestions();

            pressKey(second, "ArrowUp");

            expect(highlightedOf(second)).toEqual(["Blueberry"]);
            expect(highlightedOf(first)).toEqual([]);
        });

        it("a click on the other box closes only this box's list", () => {
            const { first, second } = twoBoxesWithSuggestions();

            second.dispatchEvent(new MouseEvent("click", { bubbles: true }));

            expect(suggestionsOf(first)).toEqual([]);
            expect(suggestionsOf(second)).toEqual(["Banana", "Blueberry"]);
        });
    });

    describe("session teardown", () => {
        it("does not let a previous work object's keydown handler survive into an actor session", () => {
            // One recycled box, two consecutive editing sessions.
            const editingBox = makeEditingBox();
            const workObject = setup(WORK_OBJECT_TYPE, editingBox);
            createAutocompleteForEdit(
                editingBox,
                ["Apple", "Banana"],
                workObject.element,
                workObject.eventBus,
            );
            typeInto(editingBox, "");
            pressKey(editingBox, "ArrowDown"); // stale currentFocus = 0

            const actor = setup(ACTOR_TYPE, editingBox);
            createAutocompleteForEdit(
                editingBox,
                ["Apple", "Banana"],
                actor.element,
                actor.eventBus,
            );

            const event = pressKey(editingBox, "Enter");

            expect(event.defaultPrevented).toBe(false);
            expect(workObject.element.businessObject.name).toBe("");
        });

        it("detaches its listeners when the editing session is cancelled", () => {
            const { editingBox, element, eventBus } = setup(WORK_OBJECT_TYPE);
            createAutocompleteForEdit(
                editingBox,
                ["Apple", "Banana"],
                element,
                eventBus,
            );
            typeInto(editingBox, "");
            expect(
                document.querySelector(".autocomplete-items"),
            ).not.toBeNull();

            eventBus.fire("directEditing.cancel", {});

            // the input listener is gone: typing no longer rebuilds a list
            document.querySelector(".autocomplete-items")?.remove();
            typeInto(editingBox, "Apple");
            expect(document.querySelector(".autocomplete-items")).toBeNull();

            // and so is the document click listener: an outside click no longer
            // reaches into the DOM on this dead session's behalf
            const strayList = document.createElement("div");
            strayList.className = "autocomplete-items";
            editingBox.parentElement!.appendChild(strayList);
            document.body.dispatchEvent(
                new MouseEvent("click", { bubbles: true }),
            );
            expect(strayList.isConnected).toBe(true);
        });
    });
});
