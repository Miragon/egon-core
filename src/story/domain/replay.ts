import type { ActivityCanvasObject, CanvasObject } from "./canvasObject";
import { shownSequenceNumber } from "./activitySequence";
import { compareElementIds } from "./elementId";
import {
    isActivity,
    isActor,
    isAnnotation,
    isGroup,
} from "./elementPredicates";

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
 * work objects, stopping at actors. Visited ids are guarded so malformed cycles
 * cannot hang replay.
 */
export function createReplayStory(
    elements: readonly CanvasObject[],
    groups: readonly CanvasObject[],
): ReplayStory {
    const roots: ReplayRoot[] = [];
    for (const element of elements) {
        const root = asReplayRoot(element);
        if (root !== null) {
            roots.push(root);
        }
    }
    roots.sort(
        (left, right) =>
            left.sequenceNumber - right.sequenceNumber ||
            compareElementIds(left.activity.id, right.activity.id),
    );
    const rootsBySequenceNumber = new Map<number, ActivityCanvasObject[]>();

    for (const { activity, sequenceNumber } of roots) {
        const parallel = rootsBySequenceNumber.get(sequenceNumber) ?? [];
        parallel.push(activity);
        rootsBySequenceNumber.set(sequenceNumber, parallel);
    }

    const cumulative = new Set<string>();
    const steps: ReplayStep[] = [];
    for (const [activityNumber, parallelRoots] of rootsBySequenceNumber) {
        const current = new Set<string>();
        for (const root of parallelRoots) {
            traceActivity(root, current);
        }
        current.forEach((id) => cumulative.add(id));
        steps.push({
            activityNumber,
            visibleElementIds: [...cumulative],
            highlightedElementIds: [...current],
        });
    }

    const groupIds = new Set<string>();
    for (const group of groups) {
        if (!isGroup(group)) continue;
        addElementAndAnnotations(group, groupIds);
    }

    return { steps, groupElementIds: [...groupIds] };
}

interface ReplayRoot {
    readonly activity: ActivityCanvasObject;
    readonly sequenceNumber: number;
}

/** A numbered activity that shows a sequence number starts a sentence. */
function asReplayRoot(element: CanvasObject): ReplayRoot | null {
    if (!isActivity(element)) return null;
    const activity = element as ActivityCanvasObject;
    const sequenceNumber = shownSequenceNumber(
        activity.source?.type,
        activity.businessObject.number,
    );
    return sequenceNumber === null ? null : { activity, sequenceNumber };
}

function traceActivity(
    activity: ActivityCanvasObject,
    visited: Set<string>,
): void {
    if (!activity.id || visited.has(activity.id)) return;

    addElementAndAnnotations(activity.source, visited);
    visited.add(activity.id);
    const target = activity.target;
    if (!target) return;
    addElementAndAnnotations(target, visited);

    if (isActor(target)) return;
    for (const outgoing of target.outgoing ?? []) {
        if (isActivity(outgoing)) {
            traceActivity(outgoing, visited);
        }
    }
}

function addElementAndAnnotations(
    element: CanvasObject | undefined,
    visited: Set<string>,
): void {
    if (!element?.id) return;
    visited.add(element.id);

    for (const connection of element.outgoing ?? []) {
        if (isActivity(connection)) continue;
        const target = connection.target;
        if (target && isAnnotation(target)) {
            visited.add(connection.id);
            visited.add(target.id);
        }
    }

    // `attachers` is untyped, and only a diagram-js shape holds it as a list.
    if (!Array.isArray(element.attachers)) return;
    for (const attacher of element.attachers) {
        if (attacher.id) visited.add(attacher.id);
    }
}
