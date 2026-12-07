import { describe, expect, it } from "vitest";

import { viewRevealing } from "../RevealingView";

const view = { x: 0, y: 0, width: 800, height: 600 };
const padding = 20;

describe("the view that reveals an element", () => {
    it("leaves the view unmoved when the element and its padding are inside it", () => {
        expect(
            viewRevealing(view, { x: 100, y: 100, width: 50, height: 60 }, 20),
        ).toStrictEqual(view);
    });

    it("keeps only the four fields of an unmoved view", () => {
        const viewbox = { ...view, scale: 1, inner: {}, outer: {} };

        expect(
            viewRevealing(
                viewbox,
                { x: 100, y: 100, width: 50, height: 60 },
                20,
            ),
        ).toStrictEqual({ x: 0, y: 0, width: 800, height: 600 });
    });

    it("centres an element outside the view, at the same zoom", () => {
        // The element's centre is (1050, 540).
        expect(
            viewRevealing(
                view,
                { x: 1000, y: 500, width: 100, height: 80 },
                padding,
            ),
        ).toStrictEqual({ x: 650, y: 240, width: 800, height: 600 });
    });

    it("centres an element that only partly shows", () => {
        // The element's centre is (0, 220).
        expect(
            viewRevealing(view, { x: -30, y: 200, width: 60, height: 40 }, 20),
        ).toStrictEqual({ x: -400, y: -80, width: 800, height: 600 });
    });

    it("centres an element in a view that is moved and zoomed out", () => {
        // The element's centre is (50, 50); the view is 1600 by 1200.
        expect(
            viewRevealing(
                { x: 1000, y: -500, width: 1600, height: 1200 },
                { x: 0, y: 0, width: 100, height: 100 },
                10,
            ),
        ).toStrictEqual({ x: -750, y: -550, width: 1600, height: 1200 });
    });

    it("centres an element larger than the view", () => {
        // The element's centre is (500, 400).
        expect(
            viewRevealing(
                view,
                { x: -100, y: -100, width: 1200, height: 1000 },
                0,
            ),
        ).toStrictEqual({ x: 100, y: 100, width: 800, height: 600 });
    });

    it("leaves the view unmoved for an element on its edges without padding", () => {
        expect(
            viewRevealing(view, { x: 0, y: 0, width: 800, height: 600 }, 0),
        ).toStrictEqual(view);
    });

    it.each([
        ["left", { x: 20, y: 100, width: 50, height: 60 }],
        ["right", { x: 730, y: 100, width: 50, height: 60 }],
        ["top", { x: 100, y: 20, width: 50, height: 60 }],
        ["bottom", { x: 100, y: 520, width: 50, height: 60 }],
    ])(
        "leaves the view unmoved when the padding just fits on the %s",
        (_edge, box) => {
            expect(viewRevealing(view, box, padding)).toStrictEqual(view);
        },
    );

    it.each([
        [
            "left",
            { x: 19, y: 100, width: 50, height: 60 },
            { x: -356, y: -170, width: 800, height: 600 },
        ],
        [
            "right",
            { x: 731, y: 100, width: 50, height: 60 },
            { x: 356, y: -170, width: 800, height: 600 },
        ],
        [
            "top",
            { x: 100, y: 19, width: 50, height: 60 },
            { x: -275, y: -251, width: 800, height: 600 },
        ],
        [
            "bottom",
            { x: 100, y: 521, width: 50, height: 60 },
            { x: -275, y: 251, width: 800, height: 600 },
        ],
    ])(
        "centres an element whose padding is cut off on the %s",
        (_edge, box, expected) => {
            expect(viewRevealing(view, box, padding)).toStrictEqual(expected);
        },
    );
});
