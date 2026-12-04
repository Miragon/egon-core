import { describe, expect, it } from "vitest";

import { reopenInput } from "../InteractionInput";

describe("input reopened over an element's current values (ADR EDT-7)", () => {
    it("keeps text the user typed, and what the label editor opened with", () => {
        const reopened = reopenInput(
            { text: "Moviegoer at noon" },
            { text: "Moviegoer" },
            { text: "Viewer" },
        );

        expect(reopened).toEqual({
            input: { text: "Moviegoer at noon" },
            openedWith: { text: "Moviegoer" },
        });
    });

    it("shows a peer's rename in a label editor the user typed nothing into, and opens it with the new label", () => {
        const reopened = reopenInput(
            { text: "Moviegoer" },
            { text: "Moviegoer" },
            { text: "Viewer" },
        );

        expect(reopened).toEqual({
            input: { text: "Viewer" },
            openedWith: { text: "Viewer" },
        });
    });

    it("treats text typed back to what the editor opened with as untouched", () => {
        const reopened = reopenInput(
            { text: "Moviegoer" },
            { text: "Moviegoer" },
            { text: "Moviegoer" },
        );

        expect(reopened.input).toEqual({ text: "Moviegoer" });
    });

    it("carries only the popup fields the user changed: a typed label survives a peer's renumbering", () => {
        const reopened = reopenInput(
            {
                label: "pays for",
                sequenceNumber: 2,
                allowsParallelActivities: false,
            },
            {
                label: "buys ticket from",
                sequenceNumber: 2,
                allowsParallelActivities: false,
            },
            {
                label: "buys ticket from",
                sequenceNumber: 3,
                allowsParallelActivities: true,
            },
        );

        expect(reopened).toEqual({
            input: {
                label: "pays for",
                sequenceNumber: 3,
                allowsParallelActivities: true,
            },
            openedWith: {
                label: "buys ticket from",
                sequenceNumber: 3,
                allowsParallelActivities: true,
            },
        });
    });

    it("keeps a sequence number the user changed over a peer's", () => {
        const reopened = reopenInput(
            {
                label: "buys ticket from",
                sequenceNumber: 5,
                allowsParallelActivities: false,
            },
            {
                label: "buys ticket from",
                sequenceNumber: 2,
                allowsParallelActivities: false,
            },
            {
                label: "buys ticket from",
                sequenceNumber: 3,
                allowsParallelActivities: false,
            },
        );

        expect(reopened.input.sequenceNumber).toBe(5);
        expect(reopened.openedWith.sequenceNumber).toBe(2);
    });

    it("gives no sequence number to an activity that became unnumbered, even one the user changed", () => {
        const reopened = reopenInput(
            {
                label: "buys ticket from",
                sequenceNumber: 5,
                allowsParallelActivities: false,
            },
            {
                label: "buys ticket from",
                sequenceNumber: 2,
                allowsParallelActivities: false,
            },
            {
                label: "buys ticket from",
                sequenceNumber: undefined,
                allowsParallelActivities: false,
            },
        );

        expect(reopened.input.sequenceNumber).toBeUndefined();
        expect(reopened.openedWith.sequenceNumber).toBeUndefined();
    });
});
