import { describe, expect, it, vi } from "vitest";
import EventBus from "diagram-js/lib/core/EventBus";

import {
    computeColorPickerAnchor,
    computeReplaceMenuPosition,
    DomainStoryContextPadProvider,
} from "../DomainStoryContextPadProvider";
import { ElementType } from "../../../../story/domain/elementTypes";
import { Dictionary } from "../../../../story/domain/dictionary";
import { IconDictionaryService } from "../../../../iconSet/service";
import { passThroughIconSanitizer } from "../../../../__tests__/helpers/passThroughIconSanitizer";

/**
 * Unit tier on jsdom. jsdom returns all-zero `getBoundingClientRect()`, so the
 * rects are stubbed to make the offset math observable.
 */

/** A DOMRect stub carrying only the fields the position math consumes. */
function rect(values: Partial<DOMRect>): () => DOMRect {
    return () =>
        ({
            left: 0,
            top: 0,
            width: 0,
            height: 0,
            ...values,
        }) as DOMRect;
}

/** The pad's class list is caller-controlled to prove `open` gates the match. */
function setup(
    options: {
        padClassName?: string;
        containerRect?: Partial<DOMRect>;
        padRect?: Partial<DOMRect>;
    } = {},
): HTMLElement {
    const container = document.createElement("div");
    container.getBoundingClientRect = rect(options.containerRect ?? {});

    if (options.padClassName !== undefined) {
        const pad = document.createElement("div");
        pad.className = options.padClassName;
        pad.getBoundingClientRect = rect(options.padRect ?? {});
        container.appendChild(pad);
    }

    return container;
}

describe("computeReplaceMenuPosition", () => {
    it("positions the menu below the open pad, relative to the container", () => {
        const container = setup({
            padClassName: "djs-context-pad open",
            containerRect: { left: 100, top: 50 },
            padRect: { left: 130, top: 90, height: 40 },
        });

        expect(computeReplaceMenuPosition(container)).toEqual({
            x: 30,
            y: 90 - 50 + 40 + 5,
        });
    });

    it("returns null when no context pad exists", () => {
        expect(computeReplaceMenuPosition(setup())).toBeNull();
    });

    it("ignores a pad that is not open, guarding the stray-pad case", () => {
        // The deprecated getPad() could leave such a stray pad behind.
        const container = setup({ padClassName: "djs-context-pad" });
        expect(computeReplaceMenuPosition(container)).toBeNull();
    });
});

describe("computeColorPickerAnchor", () => {
    it("anchors to the initiating color control's right-center", () => {
        const control = document.createElement("button");
        control.dataset["action"] = "colorChange";
        control.getBoundingClientRect = rect({
            left: 100,
            top: 40,
            width: 30,
            height: 20,
            right: 130,
        });
        const child = document.createElement("span");
        control.appendChild(child);

        expect(computeColorPickerAnchor({ target: child })).toEqual({
            x: 130,
            y: 50,
        });
    });

    it("falls back to cursor coordinates when no DOM control initiated it", () => {
        expect(computeColorPickerAnchor({ clientX: 12, clientY: 34 })).toEqual({
            x: 12,
            y: 34,
        });
    });
});

/** The provider only hands the pad target to the coordinator (ADR EDT-2). */

function element(id: string, type: ElementType, pickedColor?: string): any {
    return { id, type, businessObject: { pickedColor } };
}

function emptyIconService(): IconDictionaryService {
    const service = new IconDictionaryService(
        { addIconStyles() {}, clearIconStyles() {} },
        passThroughIconSanitizer,
    );
    service.updateIconRegistries({
        name: "icons",
        actors: new Dictionary<string>(),
        workObjects: new Dictionary<string>(),
    });
    return service;
}

/** A real event bus: ctrl-drop depends on listener priority order. */
function provider(
    rulesOverride?: { allowed: (...args: any[]) => unknown },
    colorPickerEnabled = true,
) {
    const rules = rulesOverride ?? { allowed: vi.fn(() => true) };
    const commandStack = { execute: vi.fn(), registerHandler: vi.fn() };
    const connect = { start: vi.fn() };
    const replaceEntryClick = vi.fn();
    const colorPickerCoordinator = { request: vi.fn() };
    const eventBus = new EventBus();

    // Stands in for ContextPad: opened by whoever selects the created shape.
    let padOpen = false;
    const contextPad = {
        registerProvider: () => undefined,
        isOpen: () => padOpen,
        getEntries: () => ({
            replace: { action: { click: replaceEntryClick } },
        }),
    };

    const instance = new DomainStoryContextPadProvider(
        {} as any, // elementFactory
        {} as any, // modeling
        {} as any, // replaceMenuProvider
        // iconDictionaryService: an empty icon set, so no append entries.
        emptyIconService(),
        rules as any,
        connect as any,
        (text: string) => text, // translate (identity)
        {} as any, // create
        {} as any, // canvas
        contextPad as any,
        { registerProvider: () => undefined } as any, // popupMenu
        commandStack as any,
        eventBus,
        colorPickerCoordinator as any,
        { enabled: colorPickerEnabled },
    );

    return {
        instance,
        rules,
        commandStack,
        connect,
        eventBus,
        replaceEntryClick,
        colorPickerCoordinator,
        openPadOnSelection: () => {
            padOpen = true;
        },
    };
}

/** A ctrl/cmd-held primary-button drop, the gesture `hasPrimaryModifier` reads. */
function primaryModifierDrop(shape: any) {
    return {
        button: 0,
        ctrlKey: true,
        metaKey: true,
        context: { shape },
        shape,
    };
}

describe("DomainStoryContextPadProvider color change", () => {
    it("opens a client-scoped request only when the color entry is clicked", () => {
        const { instance, colorPickerCoordinator } = provider();
        const el = element("Actor_1", ElementType.ACTOR);

        const entries = instance.getContextPadEntries(el);
        expect(colorPickerCoordinator.request).not.toHaveBeenCalled();

        (entries["colorChange"].action as any).click({}, el);

        expect(colorPickerCoordinator.request).toHaveBeenCalledWith(el, {
            x: 0,
            y: 0,
        });
    });

    it("passes the complete multi-selection to the coordinator", () => {
        const { instance, colorPickerCoordinator } = provider();
        const el1 = element("Annotation_1", ElementType.ANNOTATION);
        const el2 = element("Actor_1", ElementType.ACTOR);
        const elements = [el1, el2];

        const entries = instance.getMultiElementContextPadEntries(elements);
        (entries["colorChange"].action as any).click({}, elements);

        expect(colorPickerCoordinator.request).toHaveBeenCalledWith(elements, {
            x: 0,
            y: 0,
        });
    });

    it("offers a colorChange entry for multi-selections", () => {
        const { instance } = provider();

        const entries = instance.getMultiElementContextPadEntries([
            element("Annotation_1", ElementType.ANNOTATION),
            element("Actor_1", ElementType.ACTOR),
        ]);

        expect(entries).toHaveProperty("colorChange");
    });

    it("omits color actions when the client disables its picker", () => {
        const { instance } = provider(undefined, false);

        expect(
            instance.getContextPadEntries(
                element("Actor_1", ElementType.ACTOR),
            ),
        ).not.toHaveProperty("colorChange");
        expect(
            instance.getMultiElementContextPadEntries([
                element("Actor_1", ElementType.ACTOR),
                element("Annotation_1", ElementType.ANNOTATION),
            ]),
        ).not.toHaveProperty("colorChange");
    });
});

/** A denied delete must omit only its entry, never break the whole pad. */
describe("DomainStoryContextPadProvider delete entry", () => {
    it("omits delete but keeps the rest of the pad when the rule denies", () => {
        const { instance } = provider({ allowed: () => false });

        const entries = instance.getContextPadEntries(
            element("Actor_1", ElementType.ACTOR),
        );

        expect(entries).not.toHaveProperty("delete");
        expect(entries).toHaveProperty("colorChange");
        expect(entries).toHaveProperty("connect");
    });

    it("omits delete but keeps the multi-select pad when the rule denies", () => {
        const { instance } = provider({ allowed: () => false });

        const entries = instance.getMultiElementContextPadEntries([
            element("Actor_1", ElementType.ACTOR),
            element("Annotation_1", ElementType.ANNOTATION),
        ]);

        expect(entries).not.toHaveProperty("delete");
        expect(entries).toHaveProperty("colorChange");
    });

    it("queries the rule with the canonical flat elements context", () => {
        const { instance, rules } = provider();
        const el = element("Actor_1", ElementType.ACTOR);

        instance.getContextPadEntries(el);

        expect(rules.allowed).toHaveBeenCalledWith("elements.delete", {
            elements: [el],
        });
    });

    it("passes the whole selection for a multi-select", () => {
        const { instance, rules } = provider();
        const el1 = element("Actor_1", ElementType.ACTOR);
        const el2 = element("Annotation_1", ElementType.ANNOTATION);

        instance.getMultiElementContextPadEntries([el1, el2]);

        expect(rules.allowed).toHaveBeenCalledWith("elements.delete", {
            elements: [el1, el2],
        });
    });

    it("reads an array verdict as the deletable subset", () => {
        const el = element("Actor_1", ElementType.ACTOR);

        expect(
            provider({ allowed: () => [el] }).instance.getContextPadEntries(el),
        ).toHaveProperty("delete");
        expect(
            provider({ allowed: () => [] }).instance.getContextPadEntries(el),
        ).not.toHaveProperty("delete");
    });

    it("requires every multi-selected element in an array verdict", () => {
        const el1 = element("Actor_1", ElementType.ACTOR);
        const el2 = element("Annotation_1", ElementType.ANNOTATION);

        expect(
            provider({
                allowed: () => [el1],
            }).instance.getMultiElementContextPadEntries([el1, el2]),
        ).not.toHaveProperty("delete");
        expect(
            provider({
                allowed: () => [el1, el2],
            }).instance.getMultiElementContextPadEntries([el1, el2]),
        ).toHaveProperty("delete");
    });

    it("omits a group's removal entry but keeps the rest of its pad when the rule denies", () => {
        const { instance } = provider({ allowed: () => false });

        const entries = instance.getContextPadEntries(
            element("Group_1", ElementType.GROUP),
        );

        expect(entries).not.toHaveProperty("deleteGroup");
        expect(entries).toHaveProperty("append.text-annotation");
        expect(entries).toHaveProperty("colorChange");
    });

    it("asks the rule about a group's removal like any other", () => {
        const { instance, rules } = provider();
        const group = element("Group_1", ElementType.GROUP);

        const entries = instance.getContextPadEntries(group);

        expect(rules.allowed).toHaveBeenCalledWith("elements.delete", {
            elements: [group],
        });
        expect(entries).toHaveProperty("deleteGroup");
        expect(entries).not.toHaveProperty("delete");
    });
});

describe("DomainStoryContextPadProvider titles", () => {
    it.each([
        ["an actor", ElementType.ACTOR],
        ["a work object", ElementType.WORK_OBJECT],
    ])("offers to change the icon of %s, not its type", (_what, type) => {
        const { instance } = provider();

        const entries = instance.getContextPadEntries(element("e1", type));

        expect(entries["replace"]).toMatchObject({ title: "Change icon" });
    });

    it("says that a group's removal keeps its members", () => {
        const { instance } = provider();

        const entries = instance.getContextPadEntries(
            element("Group_1", ElementType.GROUP),
        );

        expect(entries["deleteGroup"]).toMatchObject({
            title: "Remove group, keep members",
        });
    });

    it("offers to append an annotation under the glossary's name", () => {
        const { instance } = provider();

        const entries = instance.getContextPadEntries(
            element("Actor_1", ElementType.ACTOR),
        );

        expect(entries["append.text-annotation"]).toMatchObject({
            title: "Append annotation",
            className: "icon-domain-story-annotation",
        });
    });
});

describe("DomainStoryContextPadProvider legacy picker events", () => {
    it("ignores pickedColor, openColorPicker, and defaultColor events", () => {
        const { instance, commandStack, colorPickerCoordinator } = provider();
        instance.getContextPadEntries(element("Actor_1", ElementType.ACTOR));
        document.dispatchEvent(
            new CustomEvent("pickedColor", { detail: { color: "#ff0000" } }),
        );
        document.dispatchEvent(new CustomEvent("openColorPicker"));
        document.dispatchEvent(
            new CustomEvent("defaultColor", { detail: { color: "#000000" } }),
        );

        expect(commandStack.execute).not.toHaveBeenCalled();
        expect(colorPickerCoordinator.request).not.toHaveBeenCalled();
    });
});

/**
 * The command decides the sequence number after it swapped the ends, so the
 * entry only names the activity; a write before the command would escape undo.
 */
describe("DomainStoryContextPadProvider change direction", () => {
    it.each([
        {
            what: "an unnumbered activity",
            source: ElementType.WORK_OBJECT + "Document",
            target: ElementType.ACTOR + "Person",
            number: null,
        },
        {
            what: "a numbered activity",
            source: ElementType.ACTOR + "Person",
            target: ElementType.WORK_OBJECT + "Document",
            number: 7,
        },
    ])(
        "hands $what to the command untouched, with nothing but the activity in the context",
        ({ source, target, number }) => {
            const { instance, commandStack } = provider();
            const activity = {
                id: "Activity_1",
                type: ElementType.ACTIVITY,
                businessObject: { id: "Activity_1", number },
                source: { type: source },
                target: { type: target },
                waypoints: [],
            } as any;
            let numberAtExecute: unknown = "not executed";
            commandStack.execute.mockImplementation(() => {
                numberAtExecute = activity.businessObject.number;
            });

            const entries = instance.getContextPadEntries(activity);
            (entries["changeDirection"].action as any).click({}, activity);

            expect(numberAtExecute).toBe(number);
            expect(commandStack.execute).toHaveBeenCalledWith(
                "activity.directionChange",
                { businessObject: activity.businessObject, element: activity },
            );
        },
    );
});

describe("DomainStoryContextPadProvider connect entry", () => {
    it("hands autoActivate to Connect in the slot it actually reads", () => {
        const { instance, connect } = provider();
        const el = element("Actor_1", ElementType.ACTOR);

        const entries = instance.getContextPadEntries(el);
        (entries["connect"].action as any).click({}, el, true);

        // Connect#start reads a non-object third argument as autoActivate.
        expect(connect.start).toHaveBeenCalledWith({}, el, true);
    });
});

/** The listener must run after SelectionBehavior (500), which opens the pad. */
describe("DomainStoryContextPadProvider ctrl-drop replace menu", () => {
    it("opens the replace menu after selection has opened the pad", () => {
        const { eventBus, replaceEntryClick, openPadOnSelection } = provider();
        const shape = element("Actor_1", ElementType.ACTOR);
        // Stand-in for SelectionBehavior: selects, and thereby opens the pad.
        eventBus.on("create.end", 500, openPadOnSelection);

        eventBus.fire("create.end", primaryModifierDrop(shape));

        expect(replaceEntryClick).toHaveBeenCalledTimes(1);
    });

    it("stays out of the way of a plain drop", () => {
        const { eventBus, replaceEntryClick, openPadOnSelection } = provider();
        const shape = element("Actor_1", ElementType.ACTOR);
        eventBus.on("create.end", 500, openPadOnSelection);

        eventBus.fire("create.end", {
            button: 0,
            context: { shape },
            shape,
        });

        expect(replaceEntryClick).not.toHaveBeenCalled();
    });
});
