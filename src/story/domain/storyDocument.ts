import type { BusinessObject } from "./businessObject";
import type {
    DomainStoryContent,
    DomainStoryDocument,
} from "./DomainStoryDocument";
import type { IconSetExportConfiguration } from "./iconSet";
import type { Scope } from "./scope";
import {
    exportedElementRecord,
    StoryDocumentUnknownFields,
    writeUnknownFields,
} from "./unknownFields";

/** The only EGN version an export writes (ADR DOC-1). */
export const WRITTEN_EGN_VERSION = "4.0.0";

/** What the editor holds of a story: everything an export writes but its unknown fields. */
export interface StoryDocumentContent {
    readonly iconSet: IconSetExportConfiguration;
    /** In the order the file lists them. */
    readonly businessObjects: readonly BusinessObject[];
    readonly title: string;
    readonly description: string;
    readonly scope?: Scope;
}

/**
 * The EGN v4.0.0 envelope: `JSON.stringify` of the result yields the
 * `{ iconSet, domainStory }` file egon.io reads and writes. Each level writes
 * its known fields first and the unknown fields the import kept after them
 * (ADR DOC-4).
 */
export function createStoryDocument(
    content: StoryDocumentContent,
    unknownFields: StoryDocumentUnknownFields,
): DomainStoryDocument {
    const domainStory: DomainStoryContent = {
        businessObjects: content.businessObjects.map((element) =>
            exportedElementRecord(
                element as unknown as Readonly<Record<string, unknown>>,
            ),
        ),
        title: content.title,
        description: content.description,
        version: WRITTEN_EGN_VERSION,
        ...(content.scope
            ? {
                  scope: writeUnknownFields(
                      "scope",
                      content.scope,
                      unknownFields.scope,
                  ),
              }
            : {}),
    };

    return writeUnknownFields(
        "envelope",
        {
            iconSet: writeUnknownFields(
                "iconSet",
                content.iconSet,
                unknownFields.iconSet,
            ),
            domainStory: writeUnknownFields(
                "domainStory",
                domainStory,
                unknownFields.domainStory,
            ),
        },
        unknownFields.envelope,
    );
}
