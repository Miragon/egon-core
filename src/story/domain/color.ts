/**
 * `pickedColor` is the user's choice and nullable: absent means the renderer
 * decides. Whether a stored value expresses that default is notation knowledge.
 */

import {
    isHexWithAlpha,
    rgbaToHex,
    toRgbaHex,
} from "../../shared/domain/colorConverter";
import { elementTypeOf, ElementType } from "./elementTypes";

export const DEFAULT_COLOR = "#000000";

/**
 * Every literal Egon.io has written for the default. Older versions stamped
 * `"black"` onto activities, so a plain `!== DEFAULT_COLOR` would read those
 * files as a custom colour.
 */
const DEFAULT_COLOR_LITERALS: readonly string[] = ["black", "#000", "#000000"];

/**
 * Falsy counts as default: an empty string is not a colour anyone chose.
 * Case-insensitive because the shorthand forms were hand-written in places.
 */
export function isDefaultColor(color?: string | null): boolean {
    if (!color) {
        return true;
    }
    return DEFAULT_COLOR_LITERALS.includes(color.trim().toLowerCase());
}

/** Annotation recoloring includes every annotation link that reaches it. */
export function colorIncludesIncomingConnection(type: string): boolean {
    return elementTypeOf(type) === ElementType.ANNOTATION;
}

/** One element a recolor reaches, with the colors it shows now. */
export interface RecolorTarget {
    readonly id: string;
    readonly type: string;
    readonly color?: string | null;
    /** The connections that reach the element; an annotation has one per annotation link. */
    readonly incomingConnections?: readonly {
        readonly color?: string | null;
    }[];
}

/** The color one element gets from a recolor. */
export interface Recoloring {
    readonly id: string;
    readonly color: string;
}

/**
 * Colors compare by value, not by spelling: a picker confirmed untouched may
 * hand back the stored color in another case or notation. Every way of
 * writing the default shows the same color.
 */
export function isSameColor(
    current: string | null | undefined,
    next: string | null | undefined,
): boolean {
    const bothDefault = isDefaultColor(current) && isDefaultColor(next);
    if (!current || !next || isDefaultColor(current) || isDefaultColor(next)) {
        return bothDefault;
    }
    const currentHex = toRgbaHex(current);
    return currentHex !== undefined && currentHex === toRgbaHex(next);
}

/** An element stored in alpha hex stays in alpha hex. */
export function colorToStore(
    current: string | null | undefined,
    picked: string,
): string {
    return isHexWithAlpha(current) ? rgbaToHex(picked) : picked;
}

/**
 * The recolorings that change what the story shows. An element that already
 * shows the picked color is left out, so a recolor that changes nothing
 * decides nothing and adds no undo step (ADR EDT-5).
 */
export function decideRecoloring(
    targets: readonly RecolorTarget[],
    picked: string,
): Recoloring[] {
    return targets.flatMap((target) => {
        const color = colorToStore(target.color, picked);
        const connections = colorIncludesIncomingConnection(target.type)
            ? (target.incomingConnections ?? [])
            : [];
        const unchanged =
            isSameColor(target.color, color) &&
            connections.every((connection) =>
                isSameColor(connection.color, color),
            );
        return unchanged ? [] : [{ id: target.id, color }];
    });
}
