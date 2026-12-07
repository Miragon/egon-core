import { describe, expect, it } from "vitest";

import { countsAsGesture, endsWithImport, type PointerDrag } from "../Gesture";

describe("which pointer drag counts as a gesture", () => {
    it.each<[PointerDrag, boolean, boolean]>([
        ["gesture", true, true],
        ["gesture", false, false],
        ["pan", true, false],
        ["pan", false, false],
        ["armedTool", true, false],
        ["armedTool", false, false],
    ])("a %s that has started: %s counts: %s", (drag, started, expected) => {
        expect(countsAsGesture(drag, started)).toBe(expected);
    });
});

describe("which pointer drag an import ends", () => {
    it.each<[PointerDrag, boolean]>([
        ["gesture", true],
        ["pan", false],
        ["armedTool", false],
    ])("a %s ends with an accepted import: %s", (drag, expected) => {
        expect(endsWithImport(drag)).toBe(expected);
    });
});
