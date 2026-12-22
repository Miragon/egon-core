import {
    derivedIdentifier,
    type DerivedIdentifier,
} from "../../shared/domain/derivedIdentifier";

/** The class of an icon's glyph in the palette and the context pad. */
export type IconCssClass = DerivedIdentifier<"iconCssClass">;

/**
 * Only icon classes begin with it, so no icon name reaches the class of a
 * built-in glyph (ADR ARC-12).
 */
const ICON_CSS_CLASS_PREFIX = "egon-icon";

/** Names that differ in case or in any other character get two classes (ADR ICO-1). */
export function iconCssClass(iconName: string): IconCssClass {
    return derivedIdentifier(ICON_CSS_CLASS_PREFIX, [iconName]);
}
