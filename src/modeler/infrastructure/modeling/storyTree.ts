import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type { Element } from "diagram-js/lib/model/Types";

import type { StoryTreeNode } from "../../../story/domain/groupRemoval";

/** Where every element of the story lies, as a removal decision reads it. */
export function storyTreeOf(elementRegistry: ElementRegistry): StoryTreeNode[] {
    return (elementRegistry.getAll() as Element[]).map((element) => ({
        id: element.id,
        type: element["type"],
        ...(element.parent ? { containerId: element.parent.id } : {}),
    }));
}
