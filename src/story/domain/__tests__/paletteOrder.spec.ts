import { describe, expect, it } from "vitest";

import { mergePaletteOrder } from "../paletteOrder";

/**
 * The palette order of a merged icon set (ADR ICO-3, ADR DOC-7). Every
 * expected order is a worked example: the icon names placed by hand.
 */

function merged(
    base: readonly string[],
    external: readonly string[],
    draft: readonly string[],
    mergedNames: readonly string[],
): string[] | undefined {
    return mergePaletteOrder({ base, external, draft }, new Set(mergedNames));
}

describe("the palette order of a merged icon set", () => {
    describe("when no side reordered", () => {
        it("keeps the order both sides share", () => {
            expect(
                merged(
                    ["a", "b", "c"],
                    ["a", "b", "c"],
                    ["a", "b", "c"],
                    ["a", "b", "c"],
                ),
            ).toEqual(["a", "b", "c"]);
        });

        it("puts an icon only the external side holds after the icon it follows there", () => {
            expect(
                merged(
                    ["a", "b"],
                    ["a", "x", "b"],
                    ["a", "b"],
                    ["a", "b", "x"],
                ),
            ).toEqual(["a", "x", "b"]);
        });

        it("follows the draft's order and puts the external side's new icon right after the icon it follows, before the draft's own new icon", () => {
            expect(
                merged(
                    ["a", "b"],
                    ["a", "x", "b"],
                    ["a", "y", "b"],
                    ["a", "b", "x", "y"],
                ),
            ).toEqual(["a", "x", "y", "b"]);
        });

        it("puts icons only one side holds in a row after the icon that precedes the first of them", () => {
            expect(
                merged(
                    ["a", "b"],
                    ["a", "x", "y", "z", "b"],
                    ["a", "b"],
                    ["a", "b", "x", "y", "z"],
                ),
            ).toEqual(["a", "x", "y", "z", "b"]);
        });

        it("puts icons that precede every other icon on their side first", () => {
            expect(
                merged(
                    ["a", "b"],
                    ["x", "y", "a", "b"],
                    ["a", "b"],
                    ["a", "b", "x", "y"],
                ),
            ).toEqual(["x", "y", "a", "b"]);
        });

        it("puts an icon the external side appended last", () => {
            expect(
                merged(
                    ["a", "b"],
                    ["a", "b", "x"],
                    ["a", "b"],
                    ["a", "b", "x"],
                ),
            ).toEqual(["a", "b", "x"]);
        });
    });

    describe("when one side reordered", () => {
        it("keeps the external side's new order, with the draft's new icon after the icon it follows there", () => {
            expect(
                merged(
                    ["a", "b", "c"],
                    ["c", "b", "a"],
                    ["a", "b", "c", "d"],
                    ["a", "b", "c", "d"],
                ),
            ).toEqual(["c", "d", "b", "a"]);
        });

        it("keeps the draft's new order, with the external side's new icon after the icon it follows there", () => {
            expect(
                merged(
                    ["a", "b", "c"],
                    ["a", "b", "c", "d"],
                    ["c", "b", "a"],
                    ["a", "b", "c", "d"],
                ),
            ).toEqual(["c", "d", "b", "a"]);
        });

        it("puts a new icon that precedes every other icon on its side first in the other side's new order", () => {
            expect(
                merged(
                    ["a", "b"],
                    ["x", "a", "b"],
                    ["b", "a"],
                    ["a", "b", "x"],
                ),
            ).toEqual(["x", "b", "a"]);
        });
    });

    describe("when an icon is removed", () => {
        it("counts removing an icon as no reordering", () => {
            expect(
                merged(
                    ["a", "b", "c"],
                    ["a", "c"],
                    ["c", "a", "b"],
                    ["a", "c"],
                ),
            ).toEqual(["c", "a"]);
        });

        it("puts a new icon after the nearest icon before it that the merge keeps", () => {
            expect(
                merged(
                    ["a", "b", "c"],
                    ["a", "b", "x", "c"],
                    ["c", "a"],
                    ["a", "c", "x"],
                ),
            ).toEqual(["c", "a", "x"]);
        });

        it("leaves out an icon only one side holds that the merge drops", () => {
            expect(
                merged(["a", "b"], ["a", "x", "b"], ["a", "b"], ["a", "b"]),
            ).toEqual(["a", "b"]);
        });

        it("leaves out an icon of the leading order that the merge drops", () => {
            expect(
                merged(
                    ["a", "b", "c"],
                    ["a", "b", "c"],
                    ["c", "b", "a"],
                    ["a", "c"],
                ),
            ).toEqual(["c", "a"]);
        });
    });

    describe("when both sides reordered", () => {
        it("keeps an order both sides changed alike, with the external side's new icon after the icon it follows there", () => {
            expect(
                merged(
                    ["a", "b", "c"],
                    ["c", "x", "b", "a"],
                    ["c", "b", "a"],
                    ["a", "b", "c", "x"],
                ),
            ).toEqual(["c", "x", "b", "a"]);
        });

        it("follows the draft when both orders agree on the icons they share", () => {
            expect(
                merged(
                    ["a", "b", "c"],
                    ["c", "x", "a", "b"],
                    ["c", "y", "a", "b"],
                    ["a", "b", "c", "x", "y"],
                ),
            ).toEqual(["c", "x", "y", "a", "b"]);
        });

        it("has no order when the two new orders differ", () => {
            expect(
                merged(
                    ["a", "b", "c"],
                    ["c", "a", "b"],
                    ["b", "a", "c"],
                    ["a", "b", "c"],
                ),
            ).toBeUndefined();
        });

        it("has no order when the two new orders differ only in icons the base lacks", () => {
            expect(
                merged(
                    ["a", "b"],
                    ["b", "x", "a", "y"],
                    ["b", "y", "a", "x"],
                    ["a", "b", "x", "y"],
                ),
            ).toBeUndefined();
        });

        it("has no order when one new order swaps only its last two icons", () => {
            expect(
                merged(
                    ["a", "b", "c"],
                    ["c", "a", "b"],
                    ["c", "b", "a"],
                    ["a", "b", "c"],
                ),
            ).toBeUndefined();
        });
    });
});
