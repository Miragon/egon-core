import type { PlacedElement } from "./groupTree";
import type { StoryGraph } from "./storyGraph";

/**
 * The domain story as group decisions read it (ADR EDT-6): nested from the
 * background along each element's container, every container's contents in
 * its drawing order. The graph lists elements in creation order, and a
 * removal that lifted members in that order would restack them. The
 * background and a connection have no outline.
 */
export function placedStoryOf(graph: StoryGraph): PlacedElement {
    const contents = new Map<string, PlacedElement[]>();
    const contentsOf = (containerId: string): PlacedElement[] => {
        const list = contents.get(containerId) ?? [];
        contents.set(containerId, list);
        return list;
    };

    // One stable sort puts every container's contents in drawing order at
    // once, and each element is linked to its container instead of reached
    // by recursion, so a deep chain of groups costs no stack.
    [...graph.elements]
        .sort((a, b) => a.stackIndex - b.stackIndex)
        .forEach(({ id, type, bounds, containerId }) => {
            contentsOf(containerId).push({
                id,
                type,
                ...(bounds && { bounds }),
                contents: contentsOf(id),
            });
        });

    return {
        id: graph.backgroundId,
        type: "",
        contents: contentsOf(graph.backgroundId),
    };
}
