import { describe, expect, it } from "vitest";

import { originAdjustment } from "../OriginAlignment";

describe("aligning the content to the origin", () => {
    it("moves the content's top left corner to 150, 75", () => {
        expect(originAdjustment({ x: -400, y: -300 })).toEqual({
            x: 550,
            y: 375,
        });
        expect(originAdjustment({ x: 900, y: 700 })).toEqual({
            x: -750,
            y: -625,
        });
    });

    it.each([
        ["x 50 before", { x: 100, y: 75 }, { x: 50, y: 0 }],
        ["x 50 after", { x: 200, y: 75 }, { x: -50, y: 0 }],
        ["y 50 before", { x: 150, y: 25 }, { x: 0, y: 50 }],
        ["y 50 after", { x: 150, y: 125 }, { x: 0, y: -50 }],
        ["x far off and y 49.9 off", { x: 0, y: 25.1 }, { x: 150, y: 0 }],
        ["y far off and x 49.9 off", { x: 199.9, y: 0 }, { x: 0, y: 75 }],
    ])("moves an axis from 50 on, by itself: %s", (_case, origin, moved) => {
        expect(originAdjustment(origin)).toEqual(moved);
    });

    it.each([
        ["at the offset", { x: 150, y: 75 }],
        ["less than 50 before it", { x: 100.1, y: 25.1 }],
        ["less than 50 after it", { x: 199.9, y: 124.9 }],
    ])("leaves content %s where it is", (_case, origin) => {
        expect(originAdjustment(origin)).toBeUndefined();
    });
});
