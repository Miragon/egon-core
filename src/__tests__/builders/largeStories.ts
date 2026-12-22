import type { DomainStoryDocument } from "../../story/domain/DomainStoryDocument";
import type { ElementRecord } from "../../story/domain/elementRecord";
import { ElementType } from "../../story/domain/elementTypes";
import type { IconSet } from "../../iconSet/domain/IconTypes";
import { WRITTEN_EGN_VERSION } from "../../story/domain/storyDocument";
import type {
    StoryGraph,
    StoryGraphElement,
} from "../../story/domain/storyGraph";

/**
 * Builds story documents of any size for the growth cases (ADR ARC-11). It
 * imports only domain files, like `aStory`, so it runs in every tier. Unlike
 * `aStory`, every builder here takes time linear in the size it is given, so
 * building a large input never dwarfs the pass it feeds.
 *
 * Shapes lie on a grid of 100 columns, 150 apart, so the canvas can draw
 * every one of them.
 */

/** Which end of a chain of groups the story document lists first. */
export type ChainOrder = "outermost-first" | "innermost-first";

const GRID_COLUMNS = 100;
const GRID_STEP = 150;
const ICON_SIZE = 75;
const BACKGROUND_ID = "background";

/**
 * `depth` groups, `g0` outermost, each `g<n>` lying in `g<n-1>` and drawn
 * 10 inside it on every side.
 */
export function aGroupChain(depth: number, order: ChainOrder): ElementRecord[] {
    const outermostSize = 20 * depth + 100;
    const chain = Array.from({ length: depth }, (_, level) => ({
        id: `g${level}`,
        type: ElementType.GROUP,
        name: "",
        x: 10 * level,
        y: 10 * level,
        width: outermostSize - 20 * level,
        height: outermostSize - 20 * level,
        ...(level > 0 ? { parent: `g${level - 1}` } : {}),
    })) as unknown as ElementRecord[];
    return order === "outermost-first" ? chain : chain.reverse();
}

/** `elementCount` actors and work objects, alternating, without connections. */
export function aFlatStory(elementCount: number): ElementRecord[] {
    return Array.from({ length: elementCount }, (_, index) =>
        index % 2 === 0
            ? iconElement(`actor_${index}`, ElementType.ACTOR + "Person", index)
            : iconElement(
                  `workObject_${index}`,
                  ElementType.WORK_OBJECT + "Document",
                  index,
              ),
    );
}

/**
 * `count` sentences, each an actor, a numbered activity and a work object.
 * Sentence `n` carries sequence number `n + 1`, so the domain story has
 * `count` replay steps.
 */
export function aStoryWithSentences(count: number): ElementRecord[] {
    return sentences(count, (index) => ({ number: index + 1 }));
}

/**
 * `count` sentences whose numbered activities carry no sequence number, as
 * older or hand-edited files may, so the import's repair numbers each.
 */
export function aStoryWithoutSequenceNumbers(count: number): ElementRecord[] {
    return sentences(count, () => ({}));
}

/** `iconCount` actor icons, each with artwork of its own. */
export function anIconSet(iconCount: number): IconSet {
    const actors: Record<string, string> = {};
    for (let index = 0; index < iconCount; index++) {
        actors[`icon_${index}`] =
            `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">` +
            `<circle cx="12" cy="12" r="${(index % 11) + 1}" id="i${index}"/></svg>`;
    }
    return { actors, workObjects: {} };
}

/** A story document of `elements` drawn with `iconSet`. */
export function aStoryDocument(
    elements: readonly ElementRecord[],
    iconSet: Partial<IconSet> = {},
): DomainStoryDocument {
    return {
        iconSet: {
            name: "",
            actors: { ...iconSet.actors },
            workObjects: { ...iconSet.workObjects },
        },
        domainStory: {
            title: "",
            description: "",
            version: WRITTEN_EGN_VERSION,
            businessObjects: elements,
        },
    };
}

/**
 * A JSON value nested `levels` deep: `levels` objects, each the field `a` of
 * the one before, the innermost empty. Built from the inside out, so no
 * builder call recurses.
 */
export function aNestedValue(levels: number): Record<string, unknown> {
    let value: Record<string, unknown> = {};
    for (let level = 1; level < levels; level++) {
        value = { a: value };
    }
    return value;
}

/**
 * The story graph a canvas would show for `elements`: each element in the
 * group its `parent` names, or on the background, and stacked in each
 * container in document order.
 */
export function aStoryGraphOf(elements: readonly ElementRecord[]): StoryGraph {
    const stackSizes = new Map<string, number>();
    const graphElements = elements.map((element): StoryGraphElement => {
        const fields = element as unknown as Readonly<Record<string, unknown>>;
        const containerId =
            typeof fields["parent"] === "string"
                ? fields["parent"]
                : BACKGROUND_ID;
        const stackIndex = stackSizes.get(containerId) ?? 0;
        stackSizes.set(containerId, stackIndex + 1);
        const base = {
            id: element.id,
            type: element.type,
            label: element.name,
            containerId,
            stackIndex,
        };
        if ("source" in element) {
            return {
                ...base,
                sourceId: fields["source"] as string,
                targetId: fields["target"] as string,
                sequenceNumber: fields["number"] as number | null | undefined,
                allowsParallelActivities: undefined,
            };
        }
        const { x, y, width, height } = fields as Record<string, number>;
        return { ...base, bounds: { x, y, width, height } };
    });
    return { backgroundId: BACKGROUND_ID, elements: graphElements };
}

function sentences(
    count: number,
    numbering: (index: number) => { readonly number?: number },
): ElementRecord[] {
    const elements: ElementRecord[] = [];
    for (let index = 0; index < count; index++) {
        const actorId = `actor_${index}`;
        const workObjectId = `workObject_${index}`;
        // An even number of columns keeps both shapes in one row.
        const centerY = slotY(2 * index) + ICON_SIZE / 2;
        elements.push(
            iconElement(actorId, ElementType.ACTOR + "Person", 2 * index),
            iconElement(
                workObjectId,
                ElementType.WORK_OBJECT + "Document",
                2 * index + 1,
            ),
            {
                id: `activity_${index}`,
                type: ElementType.ACTIVITY,
                name: "",
                source: actorId,
                target: workObjectId,
                ...numbering(index),
                waypoints: [
                    { x: slotX(2 * index) + ICON_SIZE, y: centerY },
                    { x: slotX(2 * index + 1), y: centerY },
                ],
            } as unknown as ElementRecord,
        );
    }
    return elements;
}

function iconElement(id: string, type: string, slot: number): ElementRecord {
    return {
        id,
        type,
        name: "",
        x: slotX(slot),
        y: slotY(slot),
        width: ICON_SIZE,
        height: ICON_SIZE,
    } as unknown as ElementRecord;
}

function slotX(slot: number): number {
    return (slot % GRID_COLUMNS) * GRID_STEP;
}

function slotY(slot: number): number {
    return Math.floor(slot / GRID_COLUMNS) * GRID_STEP;
}
