import type { DomainStoryDocument } from "./DomainStoryDocument";

/**
 * The text of a story document, as the collaborative-modeler contract passes
 * it. Which JSON shapes are importable is the import's decision, so any JSON
 * value is read here and only text that is not JSON is rejected.
 */
export function parseStoryDocumentText(text: string): unknown {
    try {
        return JSON.parse(text);
    } catch {
        throw new Error("The text is not a story document: it is not JSON");
    }
}

/** The same bytes `JSON.stringify` gives a host that saves `EgonClient.export()`. */
export function formatStoryDocumentText(document: DomainStoryDocument): string {
    return JSON.stringify(document, null, 2);
}
