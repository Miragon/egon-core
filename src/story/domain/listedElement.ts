import {
    isActivity,
    isActor,
    isAnnotation,
    isAnnotationLink,
    isGroup,
    isWorkObject,
} from "./elementPredicates";
import { semanticLabelField } from "./labelPolicy";

/** A point in diagram coordinates. */
interface SnapshotPoint {
    readonly x: number;
    readonly y: number;
}

/** A box in diagram coordinates. */
interface SnapshotBox {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}

/**
 * What the domain needs to know of one item the canvas holds: an element, or
 * something that is not one, such as the canvas root or a shape that only
 * labels another; `isListedElement` tells them apart. `name` and `text` are
 * the item's own fields, read as they stand, so the rules here decide what
 * counts as a label or an annotation's text. A shape has a box; an activity
 * or an annotation link has waypoints.
 */
export interface CanvasItemSnapshot {
    readonly id: string;
    readonly type?: string;
    readonly name?: unknown;
    readonly text?: unknown;
    readonly box?: SnapshotBox;
    readonly waypoints?: readonly SnapshotPoint[];
}

/**
 * An element as a host addresses it, with the words it shows: the label of an
 * actor, a work object, an activity or a group, or the text of an annotation.
 */
export interface ListedElement {
    readonly id: string;
    readonly label?: string;
    readonly text?: string;
}

/**
 * Whether a host can address the element: one of the six element types. The
 * canvas root and anything without a story type are not elements.
 */
export function isListedElement(snapshot: CanvasItemSnapshot): boolean {
    return (
        isActor(snapshot) ||
        isWorkObject(snapshot) ||
        isActivity(snapshot) ||
        isAnnotation(snapshot) ||
        isAnnotationLink(snapshot) ||
        isGroup(snapshot)
    );
}

/**
 * The elements among the snapshots, each once, where it was first given: a
 * host addresses an element by its id, so one id never names two entries.
 */
export function listedElements(
    snapshots: readonly CanvasItemSnapshot[],
): ListedElement[] {
    const firstById = new Map<string, CanvasItemSnapshot>();
    for (const snapshot of snapshots.filter(isListedElement)) {
        if (!firstById.has(snapshot.id)) {
            firstById.set(snapshot.id, snapshot);
        }
    }
    return [...firstById.values()].map(toListedElement);
}

/**
 * The ids of the selected elements, each once, where it was first selected.
 */
export function selectedElementIds(
    selected: readonly CanvasItemSnapshot[],
): string[] {
    return [...new Set(selected.filter(isListedElement).map(({ id }) => id))];
}

/**
 * Whether a host hears of a change of the selection: every change is
 * reported, also the same element selected again, as a reveal does, but an
 * empty selection that stays empty tells the host nothing (ADR ARC-8).
 */
export function reportsSelectionChange(
    previousIds: readonly string[],
    nextIds: readonly string[],
): boolean {
    return previousIds.length > 0 || nextIds.length > 0;
}

/**
 * An empty label or text, or one that is not a string, gives the host nothing
 * to show, so it counts as none.
 */
function toListedElement(snapshot: CanvasItemSnapshot): ListedElement {
    const { id } = snapshot;
    const field = semanticLabelField({ type: snapshot.type });
    const value = field && snapshot[field];
    if (typeof value !== "string" || value === "") {
        return { id };
    }
    return field === "name" ? { id, label: value } : { id, text: value };
}
