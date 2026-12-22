import { describe, expect, it } from "vitest";

import { markerId } from "../markerId";

/** One marker per end, colors and renderer (ADR ARC-12). */
describe("markerId", () => {
    it("names the marker by its end, its colors and its renderer", () => {
        expect(
            markerId({
                type: "activity",
                fill: "black",
                stroke: "#AbC",
                rendererId: "r1",
            }),
        ).toBe("marker-activity-black-_23_AbC-r1");
    });

    it("spells a color function out", () => {
        expect(
            markerId({
                type: "activity",
                fill: "black",
                stroke: "rgb(10.5,2,3)",
                rendererId: "r1",
            }),
        ).toBe("marker-activity-black-rgb_28_10_2e_5_2c_2_2c_3_29_-r1");
    });
});
