import type Canvas from "diagram-js/lib/core/Canvas";
import type { Element, Shape } from "diagram-js/lib/model/Types";
import { isConnection } from "diagram-js/lib/util/ModelUtil";

import type { PlacedElement } from "../../../story/domain/groupTree";

/**
 * The domain story as group decisions read it, nested along `children` from
 * the background, so every member is listed in drawing order: the registry
 * keeps creation order, and a removal that lifted members in that order would
 * restack them. The background and a connection have no outline.
 */
export function placedStoryOf(canvas: Canvas): PlacedElement {
    const background = canvas.getRootElement();
    return {
        id: background.id,
        type: "",
        contents: (background["children"] as Element[]).map(placedElementOf),
    };
}

function placedElementOf(element: Element): PlacedElement {
    const contents = ((element as { children?: Element[] }).children ?? []).map(
        placedElementOf,
    );
    if (isConnection(element)) {
        return { id: element.id, type: element["type"], contents };
    }
    const { x, y, width, height } = element as Shape;
    return {
        id: element.id,
        type: element["type"],
        bounds: { x, y, width, height },
        contents,
    };
}
