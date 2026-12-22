import { elementTypeOf, ElementType } from "./elementTypes";

/** The width and height of an element on the canvas. */
export interface ElementSize {
    readonly width: number;
    readonly height: number;
}

const OTHER_ELEMENT_SIZE: ElementSize = Object.freeze({
    width: 75,
    height: 75,
});

/** Keyed by element type, so a type with a suffix finds its prefix's size. */
const SIZE_BY_ELEMENT_TYPE: Readonly<
    Partial<Record<ElementType, ElementSize>>
> = Object.freeze({
    [ElementType.GROUP]: Object.freeze({ width: 300, height: 200 }),
    [ElementType.ANNOTATION]: Object.freeze({ width: 100, height: 30 }),
});

/**
 * The size an element of this type gets when nothing states one: a new
 * element, or an element record without a size.
 */
export function defaultSizeOf(type: string): ElementSize {
    const elementType = elementTypeOf(type);
    return (
        (elementType && SIZE_BY_ELEMENT_TYPE[elementType]) ?? OTHER_ELEMENT_SIZE
    );
}
