import { isAnnotation } from "./elementPredicates";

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
