import { afterEach, describe, expect, it } from "vitest";
import Diagram from "diagram-js";
import type Canvas from "diagram-js/lib/core/Canvas";
import DiagramJsEditorActionsModule from "diagram-js/lib/features/editor-actions";
import type EditorActions from "diagram-js/lib/features/editor-actions/EditorActions";
import DiagramJsKeyboardModule from "diagram-js/lib/features/keyboard";
import type Keyboard from "diagram-js/lib/features/keyboard/Keyboard";
import type { ModuleDeclaration } from "didi";

import ContextPadModule from "../context-pad";
import CopyPasteModule from "../copy-paste";
import EditorActionsModule from "../editor-actions";
import KeyboardModule from "../keyboard";
import { DomainStoryKeyboardBindings } from "../keyboard/DomainStoryKeyboardBindings";
import PopupModule from "../popup";
import SelectionModule from "../selection";
import UpdateHandlerModule from "../update-handler";
import UpdaterModule from "../updater";

/**
 * Every feature module must boot alone: `plugin.ts` loads them together, which
 * hides an under-declared `__depends__` from hosts that compose a subset.
 *
 * Unit tier despite a real `Diagram` (ADR TST-2): nothing reaches
 * `canvas.addShape`, so jsdom is enough.
 */
describe("standalone module composition", () => {
    let booted: Diagram[] = [];
    let containers: HTMLElement[] = [];

    afterEach(() => {
        booted.forEach((diagram) => diagram.destroy());
        containers.forEach((container) => container.remove());
        booted = [];
        containers = [];
    });

    /** `domainStoryIconStyleSheet` is host config that `IconCssInjector` needs. */
    function bootStandalone(module: ModuleDeclaration): Diagram {
        const container = document.createElement("div");
        document.body.appendChild(container);
        containers.push(container);

        const styleElement = document.createElement("style");
        container.appendChild(styleElement);

        const diagram = new Diagram({
            canvas: { container },
            domainStoryIconStyleSheet: {
                styleElement,
                scopeId: "standalone-module",
            },
            modules: [module],
        });
        diagram
            .get<Canvas>("canvas")
            .getContainer()
            .setAttribute("data-egon-icon-scope", "standalone-module");
        booted.push(diagram);
        return diagram;
    }

    it("boots editor-actions alone and resolves every token it injects", () => {
        const diagram = bootStandalone(EditorActionsModule);

        expect(diagram.get("domainStoryEditorActions")).toBeDefined();
        expect(diagram.get("editorActions")).toBeDefined();
        expect(diagram.get("selection")).toBeDefined();
        expect(diagram.get("spaceTool")).toBeDefined();
        expect(diagram.get("lassoTool")).toBeDefined();
        expect(diagram.get("directEditing")).toBeDefined();
        expect(diagram.get("domainStoryNumberingUi")).toBeDefined();
    });

    it("boots keyboard alone with every action its keys trigger", () => {
        const diagram = bootStandalone(KeyboardModule);

        expect(diagram.get("domainStoryKeyboardBindings")).toBeDefined();
        const editorActions = diagram.get<EditorActions>("editorActions");
        expect(
            [
                "selectElements",
                "spaceTool",
                "lassoTool",
                "handTool",
                "directEditing",
            ].filter((action) => !editorActions.isRegistered(action)),
        ).toEqual([]);
    });

    it("binds the keys when the bindings are built before the editor actions", () => {
        // The bindings without their editor-actions dependency, listed first:
        // the order a reordered composition gives didi.
        const bindingsFirst: ModuleDeclaration = {
            __depends__: [
                DiagramJsKeyboardModule,
                DiagramJsEditorActionsModule,
            ],
            __init__: ["domainStoryKeyboardBindings"],
            domainStoryKeyboardBindings: ["type", DomainStoryKeyboardBindings],
        };
        const diagram = bootStandalone({
            __depends__: [bindingsFirst, EditorActionsModule],
        });

        // jsdom cannot run a tool's drag, so the handled key shows as the
        // default the keyboard prevents for it.
        const selectAll = new KeyboardEvent("keydown", {
            key: "a",
            ctrlKey: true,
            bubbles: true,
            cancelable: true,
        });
        diagram.get<Keyboard>("keyboard").getBinding().dispatchEvent(selectAll);

        expect(selectAll.defaultPrevented).toBe(true);
    });

    it("boots context-pad alone with the command its change-direction entry runs", () => {
        const diagram = bootStandalone(ContextPadModule);

        expect(diagram.get("domainStoryContextPadProvider")).toBeDefined();
        expect(diagram.get("contextPad")).toBeDefined();
        // Registers `activity.directionChange`.
        expect(diagram.get("domainStoryUpdateHandler")).toBeDefined();
    });

    it("boots update-handler alone and registers its command handlers", () => {
        const diagram = bootStandalone(UpdateHandlerModule);

        expect(diagram.get("domainStoryUpdateHandler")).toBeDefined();
        // `registerHandler` instantiates handlers during `__init__`, so booting
        // at all proves the providers are there.
        expect(diagram.get("sequenceNumberWriter")).toBeDefined();
    });

    it("boots popup alone", () => {
        const diagram = bootStandalone(PopupModule);

        expect(diagram.get("sequenceNumberWriter")).toBeDefined();
        expect(diagram.get("domainStoryActivityNumbering")).toBeDefined();
        expect(diagram.get("domainStoryNumberingUi")).toBeDefined();
    });

    it("boots selection alone", () => {
        const diagram = bootStandalone(SelectionModule);

        expect(diagram.get("domainStoryRemovalDeselection")).toBeDefined();
        expect(diagram.get("selection")).toBeDefined();
    });

    it("boots updater alone", () => {
        const diagram = bootStandalone(UpdaterModule);

        expect(diagram.get("domainStoryUpdater")).toBeDefined();
        expect(diagram.get("domainStoryGraph")).toBeDefined();
    });

    it("boots copy-paste alone", () => {
        const diagram = bootStandalone(CopyPasteModule);

        expect(diagram.get("domainStoryCopyPaste")).toBeDefined();
        expect(diagram.get("domainStoryScopedClipboard")).toBeDefined();
        expect(diagram.get("copyPaste")).toBeDefined();
    });
});
