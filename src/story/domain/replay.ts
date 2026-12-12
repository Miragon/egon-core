import { shownSequenceNumber } from "./activitySequence";
import { compareElementIds } from "./elementId";
import {
    isActivity,
    isActor,
    isAnnotation,
    isGroup,
} from "./elementPredicates";
import type { StoryGraph, StoryGraphElement } from "./storyGraph";

export interface ReplayStep {
    readonly activityNumber: number;
    readonly visibleElementIds: readonly string[];
    readonly highlightedElementIds: readonly string[];
}

export interface ReplayStory {
    readonly steps: readonly ReplayStep[];
    readonly groupElementIds: readonly string[];
}

export interface ReplayState {
    readonly active: boolean;
    readonly stepIndex: number | null;
    readonly stepCount: number;
    readonly activityNumber: number | null;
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

    const cumulative = new Set<string>();
    const steps: ReplayStep[] = [];
    for (const [activityNumber, parallelRoots] of rootsBySequenceNumber) {
        const current = new Set<string>();
        for (const { activity, actor } of parallelRoots) {
            addElementAndAnnotations(actor, current, links);
            traceActivity(activity, current, links);
        }
        current.forEach((id) => cumulative.add(id));
        steps.push({
            activityNumber,
            visibleElementIds: [...cumulative],
            highlightedElementIds: [...current],
        });
    }

    const groupIds = new Set<string>();
    for (const element of graph.elements) {
        if (isGroup(element)) {
            addElementAndAnnotations(element, groupIds, links);
        }
    }

    return { steps, groupElementIds: [...groupIds] };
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
    const outgoingBySourceId = new Map<
        string | undefined,
        StoryGraphElement[]
    >();
    for (const element of graph.elements) {
        // A shape has no source, so all shapes share the key `undefined`,
        // which no element id looks up.
        const outgoing = outgoingBySourceId.get(element.sourceId) ?? [];
        outgoing.push(element);
        outgoingBySourceId.set(element.sourceId, outgoing);
    }
    return {
        elementsById: new Map(
            graph.elements.map((element) => [element.id, element]),
        ),
        outgoingBySourceId,
    };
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

/** Its source is already visited: the actor of a root, or the target before. */
function traceActivity(
    activity: StoryGraphElement,
    visited: Set<string>,
    links: StoryLinks,
): void {
    if (visited.has(activity.id)) return;

    visited.add(activity.id);
    const target = links.elementsById.get(activity.targetId);
    if (target === undefined) return;
    addElementAndAnnotations(target, visited, links);

    if (isActor(target)) return;
    for (const outgoing of outgoingOf(target, links)) {
        if (isActivity(outgoing)) {
            traceActivity(outgoing, visited, links);
        }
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
