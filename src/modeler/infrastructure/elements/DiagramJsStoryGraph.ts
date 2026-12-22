import type Canvas from "diagram-js/lib/core/Canvas";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type { ElementLike } from "diagram-js/lib/model/Types";
import { isConnection } from "diagram-js/lib/util/ModelUtil";

import type { StoryGraphPort } from "../../../story/domain/ports/StoryGraphPort";
import type {
    StoryGraph,
    StoryGraphElement,
} from "../../../story/domain/storyGraph";

/** What the story graph reads of a diagram-js element. */
interface GraphItem {
    readonly id: string;
    readonly type: string;
    readonly parent: { readonly id: string; readonly children: unknown[] };
    readonly businessObject: {
        readonly name?: string;
        readonly number?: number | null;
        readonly multipleNumberAllowed?: boolean | null;
    };
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly source: { readonly id: string };
    readonly target: { readonly id: string };
}

/**
 * The domain story as a `StoryGraph`, read from the element registry on every
 * call (ADR ARC-7). It translates only: every field is copied as the element
 * holds it, and the domain judges what it means.
 */
export class DiagramJsStoryGraph implements StoryGraphPort {
    static $inject = ["canvas", "elementRegistry"];

    constructor(
        private readonly canvas: Canvas,
        private readonly elementRegistry: ElementRegistry,
    ) {}

    storyGraph(): StoryGraph {
        const background = this.canvas.getRootElement();
        const stackIndexOf = stackIndexes();
        return {
            backgroundId: background.id,
            elements: this.elementRegistry
                .getAll()
                .filter((element) => element !== background)
                .map((element) => graphElementOf(element, stackIndexOf)),
        };
    }
}

/**
 * Each element's place in its container's drawing order. The first element
 * to ask reads its container's children for all its siblings, so the graph
 * of a flat canvas costs no `indexOf` per element.
 */
function stackIndexes(): (
    element: ElementLike,
    container: GraphItem["parent"],
) => number {
    const indexes = new Map<unknown, number>();
    return (element, container) => {
        if (!indexes.has(element)) {
            container.children.forEach((child, index) =>
                indexes.set(child, index),
            );
        }
        return indexes.get(element) ?? -1;
    };
}

function graphElementOf(
    element: ElementLike,
    stackIndexOf: ReturnType<typeof stackIndexes>,
): StoryGraphElement {
    const item = element as unknown as GraphItem;
    const base = {
        id: item.id,
        type: item.type,
        label: item.businessObject.name,
        containerId: item.parent.id,
        stackIndex: stackIndexOf(element, item.parent),
    };
    if (isConnection(element)) {
        return {
            ...base,
            sourceId: item.source.id,
            targetId: item.target.id,
            sequenceNumber: item.businessObject.number,
            allowsParallelActivities: item.businessObject.multipleNumberAllowed,
        };
    }
    const { x, y, width, height } = item;
    return { ...base, bounds: { x, y, width, height } };
}
