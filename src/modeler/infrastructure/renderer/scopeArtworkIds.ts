import type { ArtworkIdScope } from "../../domain/identifiers/artworkIdScope";

/**
 * Gives every attribute of one drawn artwork the value its scope decides, so
 * its ids and the references to them are its own before it joins the page
 * (ADR ARC-12).
 */
export function scopeArtworkIds(
    artwork: SVGElement,
    scope: ArtworkIdScope,
): void {
    for (const element of [
        artwork,
        ...Array.from(artwork.querySelectorAll("*")),
    ]) {
        for (const attribute of Array.from(element.attributes)) {
            const scoped = scope.attributeValue(
                attribute.localName,
                attribute.value,
            );
            if (scoped !== attribute.value) attribute.value = scoped;
        }
    }
}
