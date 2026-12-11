import type { DomainStoryDocument } from "../domain/DomainStoryDocument";
import { assertImportable } from "../domain/storyDocumentPreparation";
import { parseStoryDocumentText } from "../domain/storyDocumentText";

/**
 * The JSON value of a story document text that the import accepts, in the
 * EGN 4.0.0 shape the collaborative client's export writes (ADR DOC-7). It
 * is checked with {@link assertImportable}, which rejects what preparing a
 * story document for the import rejects, so a merge never writes a text the
 * import refuses. It is returned as the text holds it, unrepaired and with
 * the connections the import would drop, so a text merge sees every field
 * as written.
 *
 * @throws Error for a text that is not JSON, not in that shape, or that the
 * import rejects.
 */
export function readStoryDocumentText(text: string): DomainStoryDocument {
    const parsed = parseStoryDocumentText(text);
    if (!isEgn4Envelope(parsed)) {
        throw new Error("The text is not an EGN 4.0.0 story document");
    }
    assertImportable(parsed);
    return parsed;
}

/**
 * The parser also reads older shapes, and levels written as JSON text, but
 * a merge writes the text of the levels it finds.
 */
function isEgn4Envelope(value: unknown): value is DomainStoryDocument {
    return (
        isObject(value) &&
        isObject(value["iconSet"]) &&
        isObject(value["domainStory"])
    );
}

function isObject(value: unknown): value is Readonly<Record<string, unknown>> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
