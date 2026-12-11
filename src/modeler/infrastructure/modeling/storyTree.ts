import type Canvas from "diagram-js/lib/core/Canvas";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type { Element, Shape } from "diagram-js/lib/model/Types";
import { isConnection } from "diagram-js/lib/util/ModelUtil";

import type { StoryTreeNode } from "../../../story/domain/groupRemoval";
import type { PlacedElement } from "../../../story/domain/groupTree";

/**
 * Where every element of the story lies, as a removal decision reads it.
 * Walked depth-first along `children`, which is drawing order: the registry
 * keeps creation order, and lifting members in that order would restack them.
 */
export function storyTreeOf(elementRegistry: ElementRegistry): StoryTreeNode[] {
    const nodes: StoryTreeNode[] = [];
    const visit = (element: Element): void => {
        nodes.push({
            id: element.id,
            type: element["type"],
            ...(element.parent ? { containerId: element.parent.id } : {}),
        });
        ((element as { children?: Element[] }).children ?? []).forEach(visit);
    };
    (elementRegistry.getAll() as Element[])
        .filter((element) => !element.parent)
        .forEach(visit);
    return nodes;
}

/**
 * The domain story as group decisions read it, nested along `children` from
 * the background, so every member is listed in drawing order. The background
 * and a connection have no outline.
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
