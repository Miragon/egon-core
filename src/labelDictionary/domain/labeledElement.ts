import { isActivity, isWorkObject } from "../../story/domain/elementPredicates";
import { iconNameOf } from "../../story/domain/elementTypes";
import type { StoryGraph } from "../../story/domain/storyGraph";

/** One activity or work object as the label dictionary sees it. Built per read or per rename in element registry order; that order decides the order of a rename's changes and which work object's icon an entry shows. `label` is copied verbatim from the element record: undefined when missing. */
export type LabeledElement =
    | {
          readonly id: string;
          readonly category: "activity";
          readonly label: string | undefined;
      }
    | {
          readonly id: string;
          readonly category: "workObject";
          readonly label: string | undefined;
          readonly iconName: string;
      };

/** One element a rename changes, and the label it gets. */
export interface LabelChange {
    readonly elementId: string;
    readonly label: string;
}

/**
 * The activities and work objects of a story graph, in its element order,
 * with their labels verbatim: only the projection decides which labels count.
 */
export function labeledElementsOf(graph: StoryGraph): LabeledElement[] {
    const labeledElements: LabeledElement[] = [];
    for (const element of graph.elements) {
        const { id, label } = element;
        if (isActivity(element)) {
            labeledElements.push({ id, category: "activity", label });
        } else if (isWorkObject(element)) {
            labeledElements.push({
                id,
                category: "workObject",
                label,
                iconName: iconNameOf(element.type),
            });
        }
    }
    return labeledElements;
}
