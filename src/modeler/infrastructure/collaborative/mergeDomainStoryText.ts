import { MergeConflictError, type ModelTextMerge } from "@miragon/modeler-api";

import type { DomainStoryDocument } from "../../../story/domain/DomainStoryDocument";
import { mergeStoryDocuments } from "../../../story/domain/storyDocumentMerge";
import { formatStoryDocumentText } from "../../../story/domain/storyDocumentText";
import { readStoryDocumentText } from "../../../story/domain/storyDocumentTextReader";

/**
 * The three-way merge of story document texts under the
 * collaborative-modeler contract (laws M1–M5). The merge policy is the
 * domain's (ADR DOC-7); this adapter reads the three texts as the import
 * would accept them and writes the canonical text (ADR DOC-5). The
 * `egon-core/document` entry exports it for hosts without a canvas, so it
 * reaches domain files and the contract package only (rule G), and the
 * `egon-core/collaborative` entry with the facade (ADR API-4).
 *
 * @throws MergeConflictError naming what could not be merged, or without
 * ids for a text that does not parse (law M4).
 */
export const mergeDomainStoryText: ModelTextMerge = (
    lastSyncedText,
    externalText,
    draftText,
) => {
    const result = mergeStoryDocuments(
        readOrConflict(lastSyncedText),
        readOrConflict(externalText),
        readOrConflict(draftText),
    );
    if (result.conflictingIds) {
        throw new MergeConflictError(
            result.conflictingIds,
            `The story documents conflict at ${result.conflictingIds.join(", ")}`,
        );
    }
    return formatStoryDocumentText(result.merged);
};

function readOrConflict(text: string): DomainStoryDocument {
    try {
        return readStoryDocumentText(text);
    } catch (error) {
        throw new MergeConflictError(
            [],
            error instanceof Error ? error.message : String(error),
        );
    }
}
