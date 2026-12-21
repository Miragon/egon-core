import { isActor, isWorkObject } from "./elementPredicates";
import { iconNameOf } from "./elementTypes";
import type { StoryGraph } from "./storyGraph";

export interface UsedIconList {
    actors: string[];
    workObjects: string[];
}

/**
 * The icon name of every actor and every work object, one entry per element
 * in the order of `graph.elements`, so an icon that several elements use is
 * listed as often.
 */
export function usedIconsOf(graph: StoryGraph): UsedIconList {
    return {
        actors: graph.elements
            .filter(isActor)
            .map((element) => iconNameOf(element.type)),
        workObjects: graph.elements
            .filter(isWorkObject)
            .map((element) => iconNameOf(element.type)),
    };
}
