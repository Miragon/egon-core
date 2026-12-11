import { describe, expect, it } from "vitest";

import { changesActivity, changesNumbering } from "../activityEdit";
import type { ActivityEditInput } from "../activityEdit";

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
            {
                label: "writes",
                sequenceNumber: null,
                allowsParallelActivities: false,
            },
        ],
    ])("changes %s", (_name, edit) => {
        expect(changesActivity(numbered, edit)).toBe(true);
    });

    it("reads a missing label, sequence number and allowance for parallel activities as empty, none and not allowed", () => {
        expect(
            changesActivity(
                { label: undefined, number: null },
                {
                    label: "",
                    sequenceNumber: null,
                    allowsParallelActivities: false,
                },
            ),
        ).toBe(false);
        expect(
            changesActivity(
                { label: null, multipleNumberAllowed: null },
                {
                    label: "",
                    sequenceNumber: null,
                    allowsParallelActivities: false,
                },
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

describe("changesNumbering", () => {
    const numbered = {
        label: "writes",
        number: 1,
        multipleNumberAllowed: false,
    };

    // The popup hands over its whole edit, label included.
    it("leaves the numbering when only the label changes", () => {
        const edit: ActivityEditInput = {
            label: "signs",
            sequenceNumber: 1,
            allowsParallelActivities: false,
        };
        expect(changesNumbering(numbered, edit)).toBe(false);
    });

    it.each([
        [
            "the sequence number changes",
            numbered,
            {
                label: "writes",
                sequenceNumber: 2,
                allowsParallelActivities: false,
            },
        ],
        [
            "parallel activities become allowed",
            numbered,
            {
                label: "writes",
                sequenceNumber: 1,
                allowsParallelActivities: true,
            },
        ],
        [
            "parallel activities stop being allowed",
            { ...numbered, multipleNumberAllowed: true },
            {
                label: "writes",
                sequenceNumber: 1,
                allowsParallelActivities: false,
            },
        ],
        [
            "an unnumbered activity gets a sequence number",
            { label: "writes", number: null },
            {
                label: "writes",
                sequenceNumber: 1,
                allowsParallelActivities: false,
            },
        ],
    ])("changes the numbering when %s", (_name, current, edit) => {
        expect(changesNumbering(current, edit)).toBe(true);
    });

    it("reads a missing allowance for parallel activities as not allowed", () => {
        expect(
            changesNumbering(
                { number: 1, multipleNumberAllowed: null },
                {
                    sequenceNumber: 1,
                    allowsParallelActivities: false,
                },
            ),
        ).toBe(false);
    });
});
