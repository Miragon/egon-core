import type { IconOffer } from "./iconOffers";

/**
 * The offers a change of type shows: every offer whose type is not exactly
 * the element's own. Case-sensitive and without assuming the own type is
 * offered, so overlapping icon names stay independent candidates.
 */
export function replacementOffers(
    offers: readonly IconOffer[],
    currentType: string | undefined,
): IconOffer[] {
    return offers.filter((offer) => offer.type !== currentType);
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
