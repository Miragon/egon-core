import { describe, expect, it } from "vitest";

import { changesLabel } from "../labelEdit";

describe("changesLabel", () => {
    const box = { x: 300, y: 310, width: 100, height: 30 };

    it("changes nothing when the label stays and no box is given", () => {
        expect(changesLabel({ label: "Buyer", box }, { label: "Buyer" })).toBe(
            false,
        );
    });

    it("changes a label that differs", () => {
        expect(changesLabel({ label: "Buyer", box }, { label: "Seller" })).toBe(
            true,
        );
        expect(changesLabel({ label: "", box }, { label: "Buyer" })).toBe(true);
    });

    // The browser lays the edit box out in fractional pixels.
    it("changes nothing when the box differs by less than one unit", () => {
        expect(
            changesLabel(
                { label: "a note", box },
                {
                    label: "a note",
                    box: { x: 300.4, y: 309.6, width: 100.99, height: 29.01 },
                },
            ),
        ).toBe(false);
    });

    it.each([
        ["x", { ...box, x: 301 }],
        ["y", { ...box, y: 309 }],
        ["width", { ...box, width: 101 }],
        ["height", { ...box, height: 29 }],
    ])("changes a box whose %s moves by one unit", (_side, edited) => {
        expect(
            changesLabel(
                { label: "a note", box },
                { label: "a note", box: edited },
            ),
        ).toBe(true);
    });
});
