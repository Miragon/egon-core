import { describe, expect, it } from "vitest";
import { waypointRecord } from "../waypoint";

describe("waypointRecord", () => {
    it("records the position of a point without an original", () => {
        expect(waypointRecord({ x: 1, y: 2 })).toEqual({ x: 1, y: 2 });
    });

    it("records the original before the position, as egon.io writes it", () => {
        const record = waypointRecord({ x: 1, y: 2, original: { x: 3, y: 4 } });

        expect(record).toEqual({ original: { x: 3, y: 4 }, x: 1, y: 2 });
        expect(Object.keys(record)).toEqual(["original", "x", "y"]);
    });

    it("keeps the unknown fields the point carried in, after its known fields", () => {
        const record = waypointRecord({
            curve: "smooth",
            x: 1,
            y: 2,
            original: { x: 3, y: 4, snapped: true },
        });

        expect(record).toEqual({
            original: { x: 3, y: 4, snapped: true },
            x: 1,
            y: 2,
            curve: "smooth",
        });
        expect(Object.keys(record)).toEqual(["original", "x", "y", "curve"]);
    });

    it("shares nothing with the live point, which diagram-js moves in place", () => {
        const live = {
            x: 1,
            y: 2,
            original: { x: 3, y: 4 },
            meta: { tags: ["a"] },
        };

        const record = waypointRecord(live);
        live.x = 10;
        live.original.x = 30;
        live.meta.tags.push("b");

        expect(record).toEqual({
            original: { x: 3, y: 4 },
            x: 1,
            y: 2,
            meta: { tags: ["a"] },
        });
    });
});
