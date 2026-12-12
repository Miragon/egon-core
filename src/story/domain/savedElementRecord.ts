import type { BusinessObject } from "./businessObject";
import { isAnnotation } from "./elementPredicates";

/** The size of an element's shape as the canvas holds it. */
export interface ShapeSize {
    readonly width: number;
    readonly height: number;
}

/**
 * The element record an export saves, as a copy: writing a field of it never
 * writes the record it was made from. An annotation saves the size of its
 * shape, because a resize changes only the shape and drawing never writes the
 * size into the record (ADR ARC-4). Every other element saves its record as
 * it is.
 */
export function savedElementRecord(
    elementType: string,
    record: BusinessObject,
    size: ShapeSize,
): BusinessObject {
    const saved = { ...record };
    if (isAnnotation({ type: elementType })) {
        saved.width = size.width;
        saved.height = size.height;
    }
    return saved;
}
