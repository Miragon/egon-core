import { describe, expect, it } from "vitest";

import { panGoingOnFromTheView } from "../PanAnchor";

describe("a pan whose view was moved under it goes on from that view", () => {
    it("starts again at the diagram point under the pointer where the pan last moved", () => {
        // A canvas at (100, 50) on the screen shows (500, 400) at its top
        // left at twice the size, so the pointer at (300, 250) on the screen
        // is 100 px right and 100 px down of that corner on the diagram.
        const pan = panGoingOnFromTheView({
            view: { x: 500, y: 400, scale: 2 },
            canvasAt: { x: 100, y: 50 },
            pointerWas: { x: 300, y: 250 },
            pointerIs: { x: 300, y: 250 },
        });

        expect(pan.start).toEqual({ x: 600, y: 500 });
    });

    it("moves the view by the way the pointer went since then, in diagram units", () => {
        const pan = panGoingOnFromTheView({
            view: { x: 500, y: 400, scale: 2 },
            canvasAt: { x: 100, y: 50 },
            pointerWas: { x: 300, y: 250 },
            pointerIs: { x: 320, y: 230 },
        });

        expect(pan.moved).toEqual({ x: 10, y: -10 });
    });

    it("moves the view by the pointer's pixels at scale 1", () => {
        const pan = panGoingOnFromTheView({
            view: { x: -20, y: 30, scale: 1 },
            canvasAt: { x: 0, y: 0 },
            pointerWas: { x: 40, y: 60 },
            pointerIs: { x: 60, y: 90 },
        });

        expect(pan).toEqual({
            start: { x: 20, y: 90 },
            moved: { x: 20, y: 30 },
        });
    });
});
