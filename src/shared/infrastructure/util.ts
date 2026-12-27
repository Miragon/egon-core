import { Element } from "diagram-js/lib/model/Types";

export function getBusinessObject(element: Element) {
    return (element && element.businessObject) || element;
}

/**
 * The bracket of an annotation: top serif, a spine of `height`, bottom serif.
 */
export function getAnnotationBracketSvg(height: number) {
    return `m 0, 0 m 10,0 l -10,0 l 0,${height} l 10,0`;
}
