import { describe, expect, it } from "vitest";

import { changesActivity } from "../activityEdit";

describe("changesActivity", () => {
    const numbered = {
        label: "writes",
        number: 1,
        multipleNumberAllowed: false,
    };

    it("changes nothing when label, number and multiple allowance stay", () => {
        expect(
            changesActivity(numbered, {
                label: "writes",
                number: 1,
                multipleNumberAllowed: false,
            }),
        ).toBe(false);
    });

    it.each([
        [
            "the label",
            { label: "signs", number: 1, multipleNumberAllowed: false },
        ],
        [
            "the sequence number",
            { label: "writes", number: 2, multipleNumberAllowed: false },
        ],
        [
            "the multiple allowance",
            { label: "writes", number: 1, multipleNumberAllowed: true },
        ],
        // Clearing the number of a numbered activity mints a new one.
        [
            "a cleared sequence number",
            { label: "writes", multipleNumberAllowed: false },
        ],
    ])("changes %s", (_name, edit) => {
        expect(changesActivity(numbered, edit)).toBe(true);
    });

    it("reads a missing label, number and multiple allowance as empty, none and not allowed", () => {
        expect(
            changesActivity(
                { label: undefined, number: null },
                { label: "", multipleNumberAllowed: false },
            ),
        ).toBe(false);
        expect(
            changesActivity(
                { label: null, multipleNumberAllowed: null },
                { label: "", multipleNumberAllowed: false },
            ),
        ).toBe(false);
    });

    it("gives an unnumbered activity a number", () => {
        expect(
            changesActivity(
                { label: "", number: null },
                { label: "", number: 3, multipleNumberAllowed: false },
            ),
        ).toBe(true);
    });
});
