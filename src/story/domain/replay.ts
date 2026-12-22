import { shownSequenceNumber } from "./activitySequence";
import { compareElementIds } from "./elementId";
import {
    isActivity,
    isActor,
    isAnnotation,
    isGroup,
} from "./elementPredicates";
import type { StoryGraph, StoryGraphElement } from "./storyGraph";

/** One replay step as a replay presents it. */
export interface ReplayStep extends ToldReplayStep {
    /** Every id told up to this replay step, in the order they appeared. */
    readonly visibleElementIds: readonly string[];
}

/** What one replay step tells: the ids of its sentences. */
export interface ToldReplayStep {
    readonly sequenceNumber: number;
    readonly highlightedElementIds: readonly string[];
}

/**
 * The visible ids of a replay step are derived, not stored: storing them per
 * step would cost the number of replay steps times the number of elements.
 */
export interface ReplayStory {
    readonly steps: readonly ToldReplayStep[];
    /**
     * The index of the replay step that first tells each id, in the order
     * the ids appear, so the indexes never decrease.
     */
    readonly firstStepOf: ReadonlyMap<string, number>;
    readonly groupElementIds: readonly string[];
}

export interface ReplayState {
    readonly active: boolean;
    readonly stepIndex: number | null;
    readonly stepCount: number;
    readonly sequenceNumber: number | null;
    readonly hasGroups: boolean;
    readonly showGroups: boolean;
}

export interface ReplayStartOptions {
    readonly showGroups?: boolean;
}

/**
 * Groups numbered activities by sequence number and traces each through downstream
 * work objects, stopping at actors. It walks the story graph by id: an
 * element's outgoing connections are those whose `sourceId` names it. Visited
 * ids are guarded so malformed cycles cannot hang replay.
 */
export function createReplayStory(graph: StoryGraph): ReplayStory {
    const links = linksOf(graph);
    const roots = replayRoots(graph, links);
    roots.sort(
        (left, right) =>
            left.sequenceNumber - right.sequenceNumber ||
            compareElementIds(left.activity.id, right.activity.id),
    );
    const rootsBySequenceNumber = new Map<number, ReplayRoot[]>();

    for (const root of roots) {
        const parallel = rootsBySequenceNumber.get(root.sequenceNumber) ?? [];
        parallel.push(root);
        rootsBySequenceNumber.set(root.sequenceNumber, parallel);
    }

    const firstStepOf = new Map<string, number>();
    const steps: ToldReplayStep[] = [];
    for (const [sequenceNumber, parallelRoots] of rootsBySequenceNumber) {
        const current = new Set<string>();
        for (const { activity, actor } of parallelRoots) {
            addElementAndAnnotations(actor, current, links);
            traceSentence(activity, current, links);
        }
        for (const id of current) {
            if (!firstStepOf.has(id)) firstStepOf.set(id, steps.length);
        }
        steps.push({ sequenceNumber, highlightedElementIds: [...current] });
    }

    const groupIds = new Set<string>();
    for (const element of graph.elements) {
        if (isGroup(element)) {
            addElementAndAnnotations(element, groupIds, links);
        }
    }

    return { steps, firstStepOf, groupElementIds: [...groupIds] };
}

/** The replay step at `index`, which must be one of the story's steps. */
export function replayStepAt(story: ReplayStory, index: number): ReplayStep {
    const visibleElementIds: string[] = [];
    for (const [id, firstStep] of story.firstStepOf) {
        if (firstStep > index) break;
        visibleElementIds.push(id);
    }
    return { ...story.steps[index], visibleElementIds };
}

/** How the elements of a story graph reach each other by id. */
interface StoryLinks {
    readonly elementsById: ReadonlyMap<string | undefined, StoryGraphElement>;
    /** Every connection by its source id, in story graph order. */
    readonly outgoingBySourceId: ReadonlyMap<
        string | undefined,
        readonly StoryGraphElement[]
    >;
}

function linksOf(graph: StoryGraph): StoryLinks {
    const elementsById = new Map<string, StoryGraphElement>();
    const outgoingBySourceId = new Map<
        string | undefined,
        StoryGraphElement[]
    >();
    for (const element of graph.elements) {
        elementsById.set(element.id, element);
        // A shape has no source, so all shapes share the key `undefined`,
        // which no element id looks up.
        const outgoing = outgoingBySourceId.get(element.sourceId) ?? [];
        outgoing.push(element);
        outgoingBySourceId.set(element.sourceId, outgoing);
    }
    return { elementsById, outgoingBySourceId };
}

function outgoingOf(
    element: StoryGraphElement,
    links: StoryLinks,
): readonly StoryGraphElement[] {
    return links.outgoingBySourceId.get(element.id) ?? [];
}

interface ReplayRoot {
    readonly actor: StoryGraphElement;
    readonly activity: StoryGraphElement;
    readonly sequenceNumber: number;
}

/** A numbered activity that shows a sequence number starts a sentence. */
function replayRoots(graph: StoryGraph, links: StoryLinks): ReplayRoot[] {
    const roots: ReplayRoot[] = [];
    for (const actor of graph.elements) {
        for (const activity of outgoingOf(actor, links)) {
            if (!isActivity(activity)) continue;
            const sequenceNumber = shownSequenceNumber(
                actor.type,
                activity.sequenceNumber,
            );
            if (sequenceNumber !== null) {
                roots.push({ actor, activity, sequenceNumber });
            }
        }
    }
    return roots;
}

/**
 * Follows a numbered activity through work objects, depth first in story
 * graph order, and stops at actors. A loop with an explicit stack, so a long
 * chain of activities cannot overflow the call stack.
 */
function traceSentence(
    numberedActivity: StoryGraphElement,
    visited: Set<string>,
    links: StoryLinks,
): void {
    const pending = [numberedActivity];
    for (let activity = pending.pop(); activity; activity = pending.pop()) {
        if (visited.has(activity.id)) continue;

        visited.add(activity.id);
        const target = links.elementsById.get(activity.targetId);
        if (target === undefined) continue;
        addElementAndAnnotations(target, visited, links);

        if (isActor(target)) continue;
        // Reversed, so the first outgoing activity is traced first.
        const next = outgoingOf(target, links).filter(isActivity).reverse();
        for (const outgoing of next) pending.push(outgoing);
    }
}

function addElementAndAnnotations(
    element: StoryGraphElement,
    visited: Set<string>,
    links: StoryLinks,
): void {
    visited.add(element.id);

    for (const connection of outgoingOf(element, links)) {
        if (isActivity(connection)) continue;
        const target = links.elementsById.get(connection.targetId);
        if (isAnnotation(target)) {
            visited.add(connection.id);
            visited.add(target!.id);
        }
    }
}
