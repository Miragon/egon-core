import { expect } from "vitest";

import { StoryDocumentRefusal } from "../../story/domain/storyDocumentRefusal";

/**
 * Matches the refusal of a story document with exactly this message. Vitest
 * compares an error with `new Error(message)` by its class too, which a
 * refusal does not share.
 */
export function aRefusal(message: string): StoryDocumentRefusal {
    return expect.toSatisfy(
        (error: unknown) =>
            error instanceof StoryDocumentRefusal && error.message === message,
        `is a refusal with the message ${JSON.stringify(message)}`,
    ) as StoryDocumentRefusal;
}
