import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type { Element } from "diagram-js/lib/model/Types";

import type { StoryTreeNode } from "../../../story/domain/groupRemoval";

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
