import { describe, expect, it } from "vitest";

import { REFUSED_STORY_DOCUMENT_TEXTS } from "../../../__tests__/fixtures/refusedStoryDocumentTexts";
import { checkStoryDocumentText } from "../storyDocumentCheck";
import { newStoryDocumentText } from "../newStoryDocumentText";
import {
    refusalOf,
    StoryDocumentRefusal,
    type StoryDocumentRefusalReason,
} from "../storyDocumentRefusal";

/** A key per reason, so a new reason without a row fails to type-check. */
const EVERY_REASON: Readonly<Record<StoryDocumentRefusalReason, true>> = {
    "invalid-json": true,
    "unrecognized-format": true,
    "nested-too-deep": true,
    "groups-nested-too-deep": true,
    "not-an-object": true,
    "not-a-string": true,
    "empty-string": true,
    "not-a-boolean": true,
    "not-an-array-of-strings": true,
    "not-a-finite-number": true,
    "not-positive": true,
    "position-out-of-range": true,
    "duplicate-element-id": true,
    "reserved-element-id": true,
    "unsupported-element-type": true,
    "too-few-waypoints": true,
};

describe("the check of a story document text", () => {
    it.each(REFUSED_STORY_DOCUMENT_TEXTS)(
        "refuses $what with its reason and path",
        ({ text, reason, path, message }) => {
            const refusal = checkStoryDocumentText(text);

            expect(refusal).toBeInstanceOf(StoryDocumentRefusal);
            expect(refusal).toBeInstanceOf(Error);
            expect(refusal?.name).toBe("StoryDocumentRefusal");
            expect({
                reason: refusal?.reason,
                path: refusal?.path,
                message: refusal?.message,
            }).toEqual({ reason, path, message });
        },
    );

    it("has a refused text for every reason", () => {
        expect(
            new Set(REFUSED_STORY_DOCUMENT_TEXTS.map(({ reason }) => reason)),
        ).toEqual(new Set(Object.keys(EVERY_REASON)));
    });

    it("finds no refusal in a text the import takes", () => {
        expect(
            checkStoryDocumentText(newStoryDocumentText("Invoicing")),
        ).toBeUndefined();
    });

    it("finds no refusal in what an import repairs", () => {
        const dangling = JSON.stringify({
            dst: [
                {
                    id: "sends",
                    type: "domainStory:activity",
                    source: "nobody",
                    target: "nothing",
                },
            ],
        });

        expect(checkStoryDocumentText(dangling)).toBeUndefined();
    });
});

describe("refusalOf", () => {
    it("passes on an error that is no refusal", () => {
        const fault = new RangeError("Maximum call stack size exceeded");

        expect(() =>
            refusalOf(() => {
                throw fault;
            }),
        ).toThrow(fault);
    });
});
