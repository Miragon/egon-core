declare const derivedFrom: unique symbol;

/**
 * An identifier the editor derives from text, such as an icon name or a
 * color: a CSS class, an HTML or SVG id, a menu entry id. Only
 * {@link derivedIdentifier} makes one, so two different texts never share an
 * identifier of one kind (ADR ARC-12).
 */
export type DerivedIdentifier<Kind extends string> = string & {
    readonly [derivedFrom]: Kind;
};

// Tested against one character at a time, so it needs no anchors.
const SPELLED_AS_ITSELF = /[A-Za-z0-9]/;

/**
 * The prefix and the parts, joined by "-". In a part a letter or digit stands
 * for itself, and every other character for "_", its code point in
 * hexadecimal and "_". "_" begins every escape and nothing else, and no
 * spelled part holds "-", so the spelling is injective for a fixed prefix
 * and number of parts: no fold of case or characters makes two texts meet,
 * and the result holds only characters a CSS class and an id may hold.
 */
export function derivedIdentifier<Kind extends string>(
    prefix: string,
    parts: readonly string[],
): DerivedIdentifier<Kind> {
    return [prefix, ...parts.map(spelled)].join("-") as DerivedIdentifier<Kind>;
}

function spelled(part: string): string {
    let spelling = "";
    for (const character of part) {
        spelling += SPELLED_AS_ITSELF.test(character)
            ? character
            : `_${character.codePointAt(0)!.toString(16)}_`;
    }
    return spelling;
}
