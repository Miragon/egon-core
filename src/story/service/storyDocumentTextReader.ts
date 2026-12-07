import type { DomainStoryDocument } from "../domain/DomainStoryDocument";
import { pruneUnreferencedConnections } from "../domain/importRepair";
import { parseStoryDocumentText } from "../domain/storyDocumentText";
import { parseExportFile, validateRetainedGeometry } from "./ExportFileParser";

/**
 * The JSON value of a story document text that the import accepts, in the
 * EGN 4.0.0 shape the collaborative client's export writes (ADR DOC-7). It
 * is checked as the import checks it, connections that the import drops
 * apart, and returned as the text holds it, so a text merge sees every
 * field as written.
 *
 * @throws Error for a text that is not JSON, not in that shape, or that the
 * import rejects.
 */
export function readStoryDocumentText(text: string): DomainStoryDocument {
    const parsed = parseStoryDocumentText(text);
    if (!isEgn4Envelope(parsed)) {
        throw new Error("The text is not an EGN 4.0.0 story document");
    }
    const { domainStory } = parseExportFile(parsed);
    validateRetainedGeometry(
        pruneUnreferencedConnections(domainStory.businessObjects).elements,
    );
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
