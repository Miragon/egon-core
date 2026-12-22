import {
    derivedIdentifier,
    type DerivedIdentifier,
} from "../../../shared/domain/derivedIdentifier";
import type { IconCategory } from "../../../iconSet/domain/IconTypes";

/**
 * The id of a replace menu entry. diagram-js keys the menu's entries by it
 * and puts it into the DOM id of the entry.
 */
export type ReplaceEntryId = DerivedIdentifier<"replaceEntryId">;

/** One entry per icon of the category (ADR ARC-12). */
export function replaceEntryId(
    category: IconCategory,
    iconName: string,
): ReplaceEntryId {
    return derivedIdentifier("replace-with", [category, iconName]);
}
