/**
 * The prefix of an element's `type`. An actor's or a work object's type
 * continues with its icon name (`domainStory:actorPerson`); the import accepts
 * a suffix on the other element types as well, so a type is read by its
 * prefix. No prefix is the prefix of another, so each type names at most one.
 */
export enum ElementTypes {
    ACTIVITY = "domainStory:activity",
    CONNECTION = "domainStory:connection",
    ACTOR = "domainStory:actor",
    WORKOBJECT = "domainStory:workObject",
    GROUP = "domainStory:group",
    TEXTANNOTATION = "domainStory:textAnnotation",
}

export type ElementTypeWithIcon = ElementTypes.ACTOR | ElementTypes.WORKOBJECT;

const ALL_ELEMENT_TYPES: readonly ElementTypes[] = Object.values(ElementTypes);

/** The type an actor or work object with this icon carries. */
export function composeType<E extends ElementTypeWithIcon>(
    elementType: E,
    iconName: string,
): `${E}${string}` {
    return `${elementType}${iconName}`;
}

/** Which of the six element types the prefix of `type` names; undefined for none. */
export function elementTypeOf(
    type: string | undefined,
): ElementTypes | undefined {
    return ALL_ELEMENT_TYPES.find((elementType) =>
        type?.startsWith(elementType),
    );
}

/** The icon name in an actor's or work object's type; "" for any other type and for a bare prefix. */
export function iconNameOf(type: string): string {
    const elementType = elementTypeOf(type);
    return carriesIcon(elementType) ? type.slice(elementType.length) : "";
}

/** Whether an element of this type refers to the icon of this name (an actor or work object only). */
export function refersToIcon(type: string, iconName: string): boolean {
    return carriesIcon(elementTypeOf(type)) && iconNameOf(type) === iconName;
}

function carriesIcon(
    elementType: ElementTypes | undefined,
): elementType is ElementTypeWithIcon {
    return (
        elementType === ElementTypes.ACTOR ||
        elementType === ElementTypes.WORKOBJECT
    );
}
