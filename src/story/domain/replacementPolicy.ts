import { ElementTypes } from "./elementTypes";

export type ReplaceableElementFamily =
    ElementTypes.ACTOR | ElementTypes.WORKOBJECT;

/**
 * Excludes only the exactly composed type, case-sensitively and without
 * assuming it is registered, so overlapping icon names stay independent
 * candidates.
 */
export function isReplacementEligible(
    currentType: string | undefined,
    family: ReplaceableElementFamily,
    candidateIconName: string,
): boolean {
    return currentType !== `${family}${candidateIconName}`;
}

/** The known fields of the element a change of type creates. */
export interface FieldsAChangeOfTypeKeeps {
    type: string;
    name: string;
    pickedColor?: string;
}

/**
 * A change of type swaps the icon, not the element: it keeps its label and
 * its color. The unknown fields come along separately (ADR DOC-4).
 */
export function fieldsAChangeOfTypeKeeps(
    newType: string,
    replaced: { readonly name?: string; readonly pickedColor?: string },
): FieldsAChangeOfTypeKeeps {
    const kept: FieldsAChangeOfTypeKeeps = {
        type: newType,
        name: replaced.name || "",
    };
    if (replaced.pickedColor !== undefined) {
        kept.pickedColor = replaced.pickedColor;
    }
    return kept;
}
