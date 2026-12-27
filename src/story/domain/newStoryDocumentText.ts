import type { IconSetData } from "../../iconSet/domain/IconTypes";
import { starterIcons } from "../../iconSet/domain/starterIcons";
import {
    EMPTY_STORY_ICON_SET,
    iconSetToWrite,
} from "../../iconSet/domain/storyIconSet";
import { createStoryDocument } from "./storyDocument";
import { formatStoryDocumentText } from "./storyDocumentText";
import { NO_UNKNOWN_FIELDS } from "./unknownFields";

/**
 * The canonical text (ADR DOC-5) of a story document whose domain story has
 * no elements, as `exportText` writes it after importing it, so a host that
 * creates a file does not see it as changed. The title is kept as given:
 * the import takes any string, and what a title may look like is the host's
 * to decide.
 *
 * The icon set is the starter icons unless given. An import sanitizes
 * artwork, so the text comes back unchanged only for artwork spelled as an
 * export writes it.
 */
export function newStoryDocumentText(
    title = "",
    { name = "", actors = {}, workObjects = {} }: IconSetData = starterIcons,
): string {
    return formatStoryDocumentText(
        createStoryDocument(
            {
                iconSet:
                    iconSetToWrite({ name, actors, workObjects }) ??
                    EMPTY_STORY_ICON_SET,
                businessObjects: [],
                title,
                description: "",
            },
            NO_UNKNOWN_FIELDS,
        ),
    );
}
