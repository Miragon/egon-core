import { describe, expect, it } from "vitest";

import {
    FreeAreaInsets,
    fitIntoFreeArea,
    freeAreaCenter,
    readFreeAreaCenter,
} from "../FreeArea";

const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };

function insets(sides: Partial<typeof NO_INSETS>): FreeAreaInsets {
    return FreeAreaInsets.read({ ...NO_INSETS, ...sides });
}

describe("reading the insets a host's chrome covers", () => {
    it("reads the four sides in px", () => {
        expect(
            FreeAreaInsets.read({ top: 10, right: 20.5, bottom: 30, left: 0 }),
        ).toEqual({ top: 10, right: 20.5, bottom: 30, left: 0 });
    });

    it("cannot be changed once read", () => {
        expect(Object.isFrozen(FreeAreaInsets.read(NO_INSETS))).toBe(true);
    });

    it.each([
        ["negative", -1],
        ["not a number", Number.NaN],
        ["infinite", Number.POSITIVE_INFINITY],
        ["not numeric", "12"],
        ["missing", undefined],
    ])("counts a side that is %s as no inset", (_case, value) => {
        expect(
            FreeAreaInsets.read({ top: value, right: 5, bottom: 6, left: 7 }),
        ).toEqual({ top: 0, right: 5, bottom: 6, left: 7 });
    });

    it.each([
        ["null", null],
        ["undefined", undefined],
        ["a number", 42],
        ["a string", "10px"],
    ])("reads %s as no insets at all", (_case, value) => {
        expect(FreeAreaInsets.read(value)).toEqual(NO_INSETS);
    });
});

describe("fitting the content into the free area", () => {
    it("scales wide content down to the free width and centres it in the free rectangle", () => {
        // The free rectangle is x 0..800, y 100..800: the content's 1600 px
        // width halves the scale, and its centre lands on (400, 450).
        const viewbox = fitIntoFreeArea(
            { width: 1000, height: 800 },
            insets({ top: 100, right: 200 }),
            { x: 50, y: 60, width: 1600, height: 700 },
        );

        expect(viewbox).toEqual({
            x: 50,
            y: -490,
            width: 2000,
            height: 1600,
        });
    });

    it("scales tall content down to the free height", () => {
        // Free rectangle x 0..1000, y 0..400: scale 0.25, centre (500, 200).
        const viewbox = fitIntoFreeArea(
            { width: 1000, height: 800 },
            insets({ bottom: 400 }),
            { x: 0, y: 0, width: 200, height: 1600 },
        );

        expect(viewbox).toEqual({
            x: -1900,
            y: 0,
            width: 4000,
            height: 3200,
        });
    });

    it("never zooms small content in, and centres it in the free rectangle", () => {
        // Free rectangle x 300..1000, y 0..800: scale 1, centre (650, 400).
        const viewbox = fitIntoFreeArea(
            { width: 1000, height: 800 },
            insets({ left: 300 }),
            { x: 0, y: 0, width: 200, height: 100 },
        );

        expect(viewbox).toEqual({
            x: -550,
            y: -350,
            width: 1000,
            height: 800,
        });
    });

    it("fits into the whole container without insets", () => {
        const viewbox = fitIntoFreeArea(
            { width: 800, height: 600 },
            insets({}),
            { x: 100, y: 100, width: 1600, height: 600 },
        );

        expect(viewbox).toEqual({
            x: 100,
            y: -200,
            width: 1600,
            height: 1200,
        });
    });

    it("centres an empty story's origin in the free rectangle", () => {
        const viewbox = fitIntoFreeArea(
            { width: 800, height: 600 },
            insets({ left: 200 }),
            { x: 0, y: 0, width: 0, height: 0 },
        );

        expect(viewbox).toEqual({ x: -500, y: -300, width: 800, height: 600 });
    });

    it.each([
        ["the side insets cover the width", { left: 500, right: 300 }],
        ["the side insets exceed the width", { left: 900 }],
        [
            "the top and bottom insets cover the height",
            { top: 300, bottom: 300 },
        ],
        ["the bottom inset exceeds the height", { bottom: 601 }],
    ])("fits into the whole container when %s", (_case, coveringInsets) => {
        const viewbox = fitIntoFreeArea(
            { width: 800, height: 600 },
            insets(coveringInsets),
            { x: 0, y: 0, width: 400, height: 300 },
        );

        expect(viewbox).toEqual({
            x: -200,
            y: -150,
            width: 800,
            height: 600,
        });
    });

    it.each([
        ["negative", { top: -50, right: -10, bottom: -1, left: -300 }],
        [
            "not numbers",
            {
                top: Number.NaN,
                right: Number.NaN,
                bottom: Number.NaN,
                left: Number.NaN,
            },
        ],
    ])(
        "fits into the whole container when the host's insets are %s",
        (_case, hostInsets) => {
            const viewbox = fitIntoFreeArea(
                { width: 800, height: 600 },
                FreeAreaInsets.read(hostInsets),
                { x: 0, y: 0, width: 400, height: 300 },
            );

            expect(viewbox).toEqual({
                x: -200,
                y: -150,
                width: 800,
                height: 600,
            });
        },
    );

    it("leaves a free area one px wide", () => {
        // Free rectangle x 1023..1024: scale 1/256, centre (1023.5, 256).
        const viewbox = fitIntoFreeArea(
            { width: 1024, height: 512 },
            insets({ left: 1023 }),
            { x: 0, y: 0, width: 256, height: 128 },
        );

        expect(viewbox).toEqual({
            x: -261888,
            y: -65472,
            width: 262144,
            height: 131072,
        });
    });

    it("fits content 2,000 times as wide as the container", () => {
        const viewbox = fitIntoFreeArea(
            { width: 800, height: 600 },
            insets({}),
            { x: 0, y: 0, width: 1_600_000, height: 1_200_000 },
        );

        expect(viewbox).toEqual({
            x: 0,
            y: 0,
            width: 1_600_000,
            height: 1_200_000,
        });
    });

    it.each([
        ["wider", { x: 0, y: 0, width: 1_600_001, height: 75 }],
        ["higher", { x: 0, y: 0, width: 75, height: 1_200_001 }],
        [
            // Its two ends are 32-bit floats, but no such float holds their
            // distance: a browser measures Infinity.
            "immeasurably wider",
            { x: -3.4e38, y: 0, width: Infinity, height: 75 },
        ],
    ])(
        "has no fit for content %s than 2,000 times the container",
        (_case, content) => {
            expect(
                fitIntoFreeArea(
                    { width: 800, height: 600 },
                    insets({}),
                    content,
                ),
            ).toBeUndefined();
        },
    );

    it.each([
        ["no width", { width: 0, height: 600 }],
        ["no height", { width: 800, height: 0 }],
    ])("has no fit for a container with %s", (_case, container) => {
        expect(
            fitIntoFreeArea(container, insets({}), {
                x: 0,
                y: 0,
                width: 400,
                height: 300,
            }),
        ).toBeUndefined();
    });

    it("has no fit for an empty story in a container without a size", () => {
        expect(
            fitIntoFreeArea({ width: 0, height: 0 }, insets({}), {
                x: 0,
                y: 0,
                width: 0,
                height: 0,
            }),
        ).toBeUndefined();
    });
});

describe("reading the centre a host names", () => {
    it("reads a point, also one at the origin and left of it", () => {
        expect(readFreeAreaCenter({ x: 0, y: -20.5 })).toEqual({
            x: 0,
            y: -20.5,
        });
    });

    it("keeps nothing but the two coordinates", () => {
        expect(readFreeAreaCenter({ x: 1, y: 2, zoom: 3 })).toStrictEqual({
            x: 1,
            y: 2,
        });
    });

    it.each([
        ["undefined", undefined],
        ["null", null],
        ["a string", "400,300"],
        ["a point without x", { y: 2 }],
        ["a point without y", { x: 1 }],
        ["an x that is not a number", { x: Number.NaN, y: 2 }],
        ["a y that is not a number", { x: 1, y: Number.NaN }],
        ["an infinite x", { x: Number.POSITIVE_INFINITY, y: 2 }],
        ["an infinite y", { x: 1, y: Number.NEGATIVE_INFINITY }],
        ["coordinates in text", { x: "1", y: "2" }],
    ])("reads %s as no centre", (_case, value) => {
        expect(readFreeAreaCenter(value)).toBeUndefined();
    });
});

describe("the centre of the free area", () => {
    // Shown at half scale: 1 px is 2 diagram units.
    const VIEW = { x: 100, y: -200, width: 2000, height: 1200 };
    const CONTAINER = { width: 1000, height: 600 };

    it("is the centre of the view when the host names nothing", () => {
        expect(freeAreaCenter(VIEW, CONTAINER, {})).toEqual({
            x: 1100,
            y: 400,
        });
    });

    it("is the centre of the rectangle the insets leave, in diagram coordinates", () => {
        // Free px: x 300..900, y 100..400, so the centre (600, 250).
        expect(
            freeAreaCenter(VIEW, CONTAINER, {
                insets: insets({
                    top: 100,
                    right: 100,
                    bottom: 200,
                    left: 300,
                }),
            }),
        ).toEqual({ x: 1300, y: 300 });
    });

    it("is the centre of the view when the insets leave nothing free", () => {
        expect(
            freeAreaCenter(VIEW, CONTAINER, {
                insets: insets({ left: 600, right: 400 }),
            }),
        ).toEqual({ x: 1100, y: 400 });
    });

    it.each([
        ["no width", { width: 0, height: 600 }],
        ["no height", { width: 1000, height: 0 }],
    ])(
        "is the centre of the view in a container with %s, whatever the insets",
        (_case, container) => {
            expect(
                freeAreaCenter(VIEW, container, {
                    insets: insets({ left: 300 }),
                }),
            ).toEqual({ x: 1100, y: 400 });
        },
    );

    it("is the host's own centre, before the one its insets give", () => {
        expect(
            freeAreaCenter(VIEW, CONTAINER, {
                center: { x: 700, y: 30 },
                insets: insets({ left: 300 }),
            }),
        ).toEqual({ x: 700, y: 30 });
    });

    it.each([
        ["left and upper", { x: 100, y: -200 }],
        ["right and lower", { x: 2100, y: 1000 }],
    ])("takes a centre on the %s edges of the view", (_case, center) => {
        expect(freeAreaCenter(VIEW, CONTAINER, { center })).toEqual(center);
    });

    it.each([
        ["left of", { x: 99, y: 400 }],
        ["right of", { x: 2101, y: 400 }],
        ["above", { x: 1100, y: -201 }],
        ["below", { x: 1100, y: 1001 }],
    ])("ignores a centre %s the view", (_case, center) => {
        expect(freeAreaCenter(VIEW, CONTAINER, { center })).toEqual({
            x: 1100,
            y: 400,
        });
    });

    it("falls back to the insets for a centre outside the view", () => {
        expect(
            freeAreaCenter(VIEW, CONTAINER, {
                center: { x: 5000, y: 5000 },
                insets: insets({ left: 300 }),
            }),
        ).toEqual({ x: 1400, y: 400 });
    });
});
