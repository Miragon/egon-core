import { describe, expect, it } from "vitest";

import {
    countsAsGesture,
    endsWithImport,
    type PointerActivity,
    type PointerProgress,
} from "../Gesture";

const PRESSED_AT = { x: 10, y: 10 };
const DRAG_THRESHOLD = 5;

function progress(
    activity: PointerActivity,
    pointerAt: { x: number; y: number },
): PointerProgress {
    return {
        activity,
        startedAt: PRESSED_AT,
        pointerAt,
        dragThreshold: DRAG_THRESHOLD,
    };
}

describe("a drag counts as a gesture once the pointer moved past the drag threshold", () => {
    it.each([
        ["right and down, 5 px away", { x: 13, y: 14 }, false],
        ["right and down, about 5.8 px away", { x: 13, y: 15 }, true],
        ["left and up, 5 px away", { x: 7, y: 6 }, false],
        ["left and up, about 5.8 px away", { x: 7, y: 5 }, true],
        ["straight right, 6 px away", { x: 16, y: 10 }, true],
        ["straight down, 6 px away", { x: 10, y: 16 }, true],
        ["where it was pressed", PRESSED_AT, false],
    ])("pointer %s: counts %s", (_where, pointerAt, expected) => {
        expect(countsAsGesture(progress("drag", pointerAt))).toBe(expected);
    });

    it("a drag of a module the core does not know counts the same way", () => {
        expect(countsAsGesture(progress("unknown", { x: 13, y: 14 }))).toBe(
            false,
        );
        expect(countsAsGesture(progress("unknown", { x: 13, y: 15 }))).toBe(
            true,
        );
    });
});

describe("a placement counts as soon as it follows the pointer", () => {
    it("counts where it started", () => {
        expect(countsAsGesture(progress("placement", PRESSED_AT))).toBe(true);
    });
});

describe("a pan and an armed tool never count", () => {
    it.each<PointerActivity>(["pan", "armedTool"])(
        "a %s far from where it started does not count",
        (activity) => {
            expect(countsAsGesture(progress(activity, { x: 90, y: 90 }))).toBe(
                false,
            );
        },
    );
});

describe("which pointer activity an import ends", () => {
    it.each<[PointerActivity, boolean]>([
        ["drag", true],
        ["placement", true],
        ["unknown", true],
        ["pan", false],
        ["armedTool", false],
    ])("a %s ends with an accepted import: %s", (activity, expected) => {
        expect(endsWithImport(activity)).toBe(expected);
    });
});
