import { describe, expect, it } from "vitest";

import { changesActivity } from "../activityEdit";

describe("changesActivity", () => {
    const numbered = {
        label: "writes",
        number: 1,
        multipleNumberAllowed: false,
    };

    it("changes nothing when label, sequence number and allowance for parallel activities stay", () => {
        expect(
            changesActivity(numbered, {
                label: "writes",
                sequenceNumber: 1,
                allowsParallelActivities: false,
            }),
        ).toBe(false);
    });

    it.each([
        [
            "the label",
            {
                label: "signs",
                sequenceNumber: 1,
                allowsParallelActivities: false,
            },
        ],
        [
            "the sequence number",
            {
                label: "writes",
                sequenceNumber: 2,
                allowsParallelActivities: false,
            },
        ],
        [
            "the allowance for parallel activities",
            {
                label: "writes",
                sequenceNumber: 1,
                allowsParallelActivities: true,
            },
        ],
        // Clearing the sequence number of a numbered activity mints a new one.
        [
            "a cleared sequence number",
            { label: "writes", allowsParallelActivities: false },
        ],
    ])("changes %s", (_name, edit) => {
        expect(changesActivity(numbered, edit)).toBe(true);
    });

    it("reads a missing label, sequence number and allowance for parallel activities as empty, none and not allowed", () => {
        expect(
            changesActivity(
                { label: undefined, number: null },
                { label: "", allowsParallelActivities: false },
            ),
        ).toBe(false);
        expect(
            changesActivity(
                { label: null, multipleNumberAllowed: null },
                { label: "", allowsParallelActivities: false },
            ),
        ).toBe(false);
    });

    it("gives an unnumbered activity a sequence number", () => {
        expect(
            changesActivity(
                { label: "", number: null },
                {
                    label: "",
                    sequenceNumber: 3,
                    allowsParallelActivities: false,
                },
            ),
        ).toBe(true);
    });
});
