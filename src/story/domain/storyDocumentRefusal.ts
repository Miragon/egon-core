/**
 * Why an import refuses a story document. Hosts read these codes, so a code
 * is never renamed and never changes its meaning outside a breaking release
 * (ADR API-1).
 */
export type StoryDocumentRefusalReason =
    | "invalid-json"
    | "unrecognized-format"
    | "nested-too-deep"
    | "groups-nested-too-deep"
    | "not-an-object"
    | "not-a-string"
    | "empty-string"
    | "not-a-boolean"
    | "not-an-array-of-strings"
    | "not-a-finite-number"
    | "not-positive"
    | "position-out-of-range"
    | "duplicate-element-id"
    | "reserved-element-id"
    | "unsupported-element-type"
    | "too-few-waypoints";

/**
 * One step down into a story document: the name of a field, the index in a
 * list, or `{ jsonText: true }` where the value reached is a text whose JSON
 * the next step goes into, as older egon.io versions wrote some levels.
 */
export type StoryDocumentPathStep =
    string | number | { readonly jsonText: true };

/**
 * The steps from the story document as read down to a value, with the names
 * and indexes it has there, whatever a message calls it. The last step may
 * name a field that is missing.
 */
export type StoryDocumentPath = readonly StoryDocumentPathStep[];

export const JSON_TEXT: StoryDocumentPathStep = Object.freeze({
    jsonText: true,
});

/**
 * What an import throws for a story document it refuses. The check without
 * an import returns the same, because both run the same domain functions
 * (ADR DOC-2).
 */
export class StoryDocumentRefusal extends Error {
    override readonly name = "StoryDocumentRefusal";

    constructor(
        readonly reason: StoryDocumentRefusalReason,
        readonly path: StoryDocumentPath,
        message: string,
    ) {
        super(message);
    }
}

/**
 * The refusal that `check` throws. Any other error is a fault of the check
 * itself, which must not read as a story document that passed.
 */
export function refusalOf(check: () => void): StoryDocumentRefusal | undefined {
    try {
        check();
        return undefined;
    } catch (error) {
        if (error instanceof StoryDocumentRefusal) return error;
        throw error;
    }
}
