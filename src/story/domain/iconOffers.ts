import { composeType, ElementTypes } from "./elementTypes";
import type { ElementTypeWithIcon } from "./elementTypes";
import type { IconSet } from "./iconSet";

/** One icon the icon set offers for an actor or a work object. */
export interface IconOffer {
    readonly iconName: string;
    /** The type an element created from it carries. */
    readonly type: string;
}

/** The icons the icon set offers for the element type, in its order. */
export function iconOffers(
    iconSet: Pick<IconSet, "actors" | "workObjects">,
    elementType: ElementTypeWithIcon,
): IconOffer[] {
    const category =
        elementType === ElementTypes.ACTOR
            ? iconSet.actors
            : iconSet.workObjects;
    return category.keysArray().map((iconName) => ({
        iconName,
        type: composeType(elementType, iconName),
    }));
}
