import { describe, expect, it } from "vitest";

import type { ContentBoundsData } from "../FreeArea";
import { freePlaceFrom } from "../FreePlace";

const START = { x: 400, y: 300 };

/** An element of any size whose centre lies at the point. */
function elementAt(
    x: number,
    y: number,
    size = { width: 75, height: 75 },
): ContentBoundsData {
    return { x: x - size.width / 2, y: y - size.height / 2, ...size };
}

describe("the free place for an element placed without a pointer", () => {
    it("is the start on an empty canvas", () => {
        expect(freePlaceFrom(START, [])).toEqual({ x: 400, y: 300 });
    });

    it("is one step of 20 down and right when another element's centre lies there", () => {
        expect(freePlaceFrom(START, [elementAt(400, 300)])).toEqual({
            x: 420,
            y: 320,
        });
    });

    it("counts the centre of a large element, not its corner", () => {
        const group = { width: 300, height: 200 };

        expect(freePlaceFrom(START, [elementAt(400, 300, group)])).toEqual({
            x: 420,
            y: 320,
        });
        expect(
            freePlaceFrom(START, [{ x: 400, y: 300, width: 300, height: 200 }]),
        ).toEqual({ x: 400, y: 300 });
    });

    it("steps on until a place is free, whatever the order of the elements", () => {
        expect(
            freePlaceFrom(START, [
                elementAt(440, 340),
                elementAt(400, 300),
                elementAt(420, 320),
            ]),
        ).toEqual({ x: 460, y: 360 });
    });

    it("takes the first gap", () => {
        expect(
            freePlaceFrom(START, [elementAt(400, 300), elementAt(440, 340)]),
        ).toEqual({ x: 420, y: 320 });
    });

    it.each([
        ["right", 409, 300],
        ["left", 391, 300],
        ["below", 400, 309],
        ["above", 400, 291],
    ])(
        "counts a centre less than half a step %s as lying there",
        (_case, x, y) => {
            expect(freePlaceFrom(START, [elementAt(x, y)])).toEqual({
                x: 420,
                y: 320,
            });
        },
    );

    it.each([
        ["right", 411, 300],
        ["left", 389, 300],
        ["below", 400, 311],
        ["above", 400, 289],
        ["up and left of it, a whole step away", 380, 280],
        ["up and right of it, a whole step away", 420, 280],
    ])("leaves the place free for a centre further %s", (_case, x, y) => {
        expect(freePlaceFrom(START, [elementAt(x, y)])).toEqual({
            x: 400,
            y: 300,
        });
    });

    it("keeps a fraction the start has", () => {
        expect(freePlaceFrom({ x: 0.25, y: -0.5 }, [elementAt(0, 0)])).toEqual({
            x: 20.25,
            y: 19.5,
        });
    });

    it("ends where a step is too small to change the coordinates", () => {
        const far = { x: 1e30, y: 1e30 };

        expect(freePlaceFrom(far, [{ ...far, width: 75, height: 75 }])).toEqual(
            far,
        );
    });
});
