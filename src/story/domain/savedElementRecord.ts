import type { AnnotationRecord, ElementRecord } from "./elementRecord";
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
    record: ElementRecord,
    size: ShapeSize,
): ElementRecord {
    const saved = { ...record };
    if (isAnnotation({ type: elementType })) {
        const annotation = saved as AnnotationRecord;
        annotation.width = size.width;
        annotation.height = size.height;
    }
    return saved;
}
