import { assertImportable } from "./storyDocumentPreparation";
import { refusalOf, type StoryDocumentRefusal } from "./storyDocumentRefusal";
import { parseStoryDocumentText } from "./storyDocumentText";

/**
 * Why an import would refuse a story document text, without a canvas:
 * exactly what `importText` rejects with, because both run the same domain
 * functions (ADR DOC-2). Like the import it stops at the first reason. What
 * an import repairs is no reason.
 */
export function checkStoryDocumentText(
    text: string,
): StoryDocumentRefusal | undefined {
    return refusalOf(() => assertImportable(parseStoryDocumentText(text)));
}
