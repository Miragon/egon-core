import type { PlacedElement } from "./groupTree";
import type { StoryGraph, StoryGraphElement } from "./storyGraph";

/**
 * The domain story as group decisions read it (ADR EDT-6): nested from the
 * background along each element's container, every container's contents in
 * its drawing order. The graph lists elements in creation order, and a
 * removal that lifted members in that order would restack them. The
 * background and a connection have no outline.
 */
export function placedStoryOf(graph: StoryGraph): PlacedElement {
    const contents = new Map<string, StoryGraphElement[]>();
    graph.elements.forEach((element) => {
        const list = contents.get(element.containerId) ?? [];
        list.push(element);
        contents.set(element.containerId, list);
    });

    const contentsOf = (containerId: string): PlacedElement[] =>
        (contents.get(containerId) ?? [])
            .sort((a, b) => a.stackIndex - b.stackIndex)
            .map(({ id, type, bounds }) => ({
                id,
                type,
                ...(bounds && { bounds }),
                contents: contentsOf(id),
            }));

    return {
        id: graph.backgroundId,
        type: "",
        contents: contentsOf(graph.backgroundId),
    };
}
