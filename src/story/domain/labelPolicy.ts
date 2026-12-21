import {
    isActivity,
    isActor,
    isAnnotation,
    isGroup,
    isWorkObject,
} from "./elementPredicates";

type TypedSemanticObject =
    { type?: string; [key: string]: unknown } | null | undefined;

export type SemanticLabelField = "name" | "text";

export function semanticLabelField(
    semanticObject: TypedSemanticObject,
): SemanticLabelField | undefined {
    if (
        isActor(semanticObject) ||
        isWorkObject(semanticObject) ||
        isActivity(semanticObject) ||
        isGroup(semanticObject)
    ) {
        return "name";
    }
    if (isAnnotation(semanticObject)) {
        return "text";
    }
    return undefined;
}

export function canAutocompleteLabel(
    semanticObject: TypedSemanticObject,
): boolean {
    return isWorkObject(semanticObject);
}

/**
 * An annotation's text box is the annotation, so its text sets its size;
 * every other label sits beside its element.
 */
export function labelSizesElement(
    semanticObject: TypedSemanticObject,
): boolean {
    return isAnnotation(semanticObject);
}
