import { isAnnotation } from "./elementPredicates";
import { iconNameOf } from "./elementTypes";

/** The parts of a copied element record that are not about its place. */
export interface CopiedElementRecord {
    readonly type?: string;
    readonly name?: string;
    readonly pickedColor?: string;
    readonly text?: string;
}

/** What a pasted element takes over from the element that was copied. */
export interface FieldsAPasteKeeps {
    name?: string;
    pickedColor?: string;
    text?: string;
}

/**
 * A paste draws the element as it was when it was copied: its label, its
 * color and, for an annotation, its text. Taken when copying, so a later
 * edit of the original does not reach the paste. An annotation without text
 * is drawn empty, so its paste gets an empty text.
 */
export function fieldsAPasteKeeps(
    record: CopiedElementRecord,
): FieldsAPasteKeeps {
    const kept: FieldsAPasteKeeps = {};
    if (record.name !== undefined) kept.name = record.name;
    if (record.pickedColor !== undefined) kept.pickedColor = record.pickedColor;
    if (isAnnotation(record)) kept.text = record.text ?? "";
    return kept;
}

/**
 * The icon whose artwork a paste must find to draw the copied element as it
 * was copied: an actor's or work object's icon that it was drawn with
 * artwork for. An element drawn without artwork needs none, so it can be
 * pasted as it was copied in any story (ADR ICO-7).
 */
export function iconAPasteNeeds(
    record: CopiedElementRecord,
    hasArtwork: (iconName: string) => boolean,
): string | undefined {
    if (record.type === undefined) return undefined;
    const iconName = iconNameOf(record.type);
    return iconName !== "" && hasArtwork(iconName) ? iconName : undefined;
}

/**
 * A paste draws its elements only when the shown story has artwork for every
 * icon they need: the clipboard outlives an import, and the shown story
 * resolves an icon only from the host's registrations and its own story
 * document (ADR ICO-7).
 */
export function pasteKeepsArtwork(
    neededIcons: readonly string[],
    hasArtwork: (iconName: string) => boolean,
): boolean {
    return neededIcons.every((iconName) => hasArtwork(iconName));
}
