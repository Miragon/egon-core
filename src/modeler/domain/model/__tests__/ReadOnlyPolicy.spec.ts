import { describe, expect, it } from "vitest";

import {
    allowsKeyWhileReadOnly,
    allowsWhileReadOnly,
    type CanvasFeature,
} from "../ReadOnlyPolicy";

describe("a read-only domain story allows what only looks at it", () => {
    it.each<[CanvasFeature, string]>([
        ["editorAction", "selectElements"],
        ["editorAction", "lassoTool"],
        ["editorAction", "handTool"],
        ["editorAction", "copy"],
        ["editorAction", "stepZoom"],
        ["editorAction", "zoom"],
        ["editorAction", "moveCanvas"],
        ["paletteEntry", "lasso-tool"],
        ["modelingRule", "element.copy"],
        ["tool", "lasso.selection"],
        ["tool", "lasso"],
        ["tool", "hand"],
        ["tool", "hand.move"],
    ])("the %s %s", (feature, name) => {
        expect(allowsWhileReadOnly(feature, name)).toBe(true);
    });
});

describe("a read-only domain story refuses every other feature", () => {
    it.each<[CanvasFeature, string]>([
        ["editorAction", "undo"],
        ["editorAction", "redo"],
        ["editorAction", "paste"],
        ["editorAction", "cut"],
        ["editorAction", "duplicate"],
        ["editorAction", "removeSelection"],
        ["editorAction", "moveSelection"],
        ["editorAction", "directEditing"],
        ["editorAction", "spaceTool"],
        ["paletteEntry", "space-tool"],
        ["paletteEntry", "domainStory-group"],
        ["paletteEntry", "domainStory-actorPerson"],
        ["modelingRule", "elements.move"],
        ["modelingRule", "elements.delete"],
        ["modelingRule", "shape.resize"],
        ["tool", "shape.move"],
        ["tool", "create"],
        ["tool", "spaceTool"],
        ["tool", "spaceTool.selection"],
        ["tool", "global-connect"],
    ])("the %s %s", (feature, name) => {
        expect(allowsWhileReadOnly(feature, name)).toBe(false);
    });

    it.each<CanvasFeature>([
        "editorAction",
        "paletteEntry",
        "modelingRule",
        "tool",
    ])("a %s nobody named", (feature) => {
        expect(allowsWhileReadOnly(feature, "hostExport")).toBe(false);
        expect(allowsWhileReadOnly(feature, "")).toBe(false);
    });

    it("a name that is allowed for another feature only", () => {
        expect(allowsWhileReadOnly("tool", "copy")).toBe(false);
        expect(allowsWhileReadOnly("editorAction", "lasso")).toBe(false);
    });
});

interface Modifiers {
    command?: boolean;
    shift?: boolean;
    alt?: boolean;
}

function allowsKey(name: string, modifiers: Modifiers = {}): boolean {
    return allowsKeyWhileReadOnly({
        isOneOf: (names) => names.includes(name),
        command: false,
        shift: false,
        alt: false,
        ...modifiers,
    });
}

describe("the keys of a read-only domain story", () => {
    it.each(["l", "L", "h", "H", "Space", "Escape"])(
        "%s acts without a modifier key and only so",
        (name) => {
            expect(allowsKey(name)).toBe(true);
            expect(allowsKey(name, { command: true })).toBe(false);
            expect(allowsKey(name, { shift: true })).toBe(false);
            expect(allowsKey(name, { alt: true })).toBe(false);
        },
    );

    it.each(["c", "C", "a", "A"])(
        "%s acts with Cmd or Ctrl and only so",
        (name) => {
            expect(allowsKey(name, { command: true })).toBe(true);
            expect(allowsKey(name)).toBe(false);
            expect(allowsKey(name, { command: true, shift: true })).toBe(false);
            expect(allowsKey(name, { command: true, alt: true })).toBe(false);
        },
    );

    it.each([
        "+",
        "=",
        "-",
        "0",
        "ArrowLeft",
        "ArrowRight",
        "ArrowUp",
        "ArrowDown",
    ])("%s changes the view with Cmd or Ctrl, with Shift too", (name) => {
        expect(allowsKey(name, { command: true })).toBe(true);
        expect(allowsKey(name, { command: true, shift: true })).toBe(true);
        expect(allowsKey(name)).toBe(false);
        expect(allowsKey(name, { shift: true })).toBe(false);
        expect(allowsKey(name, { command: true, alt: true })).toBe(false);
    });

    it.each<[string, Modifiers]>([
        ["z", { command: true }],
        ["Z", { command: true, shift: true }],
        ["y", { command: true }],
        ["v", { command: true }],
        ["x", { command: true }],
        ["d", { command: true }],
        ["Delete", {}],
        ["Backspace", {}],
        ["e", {}],
        ["s", {}],
        ["q", {}],
        ["q", { command: true }],
    ])("%s with %o does nothing", (name, modifiers) => {
        expect(allowsKey(name, modifiers)).toBe(false);
    });
});
