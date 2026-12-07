import {
    isActivity,
    isActor,
    isAnnotation,
    isConnection,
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
 * What the domain needs to know of one thing on the canvas, whether or not it
 * is an element. `name` and `text` are the element record's own fields, read
 * as they stand, so the rules here decide what counts as a label. A shape has
 * a box; an activity or an annotation link has waypoints.
 */
export interface ElementSnapshot {
    readonly id: string;
    readonly type?: string;
    readonly name?: unknown;
    readonly text?: unknown;
    readonly box?: SnapshotBox;
    readonly waypoints?: readonly SnapshotPoint[];
}

/**
 * An element as a host addresses it. `label` is the element's label, or an
 * annotation's text, which a host shows the same way.
 */
export interface ListedElement {
    readonly id: string;
    readonly label?: string;
}

/**
 * Whether a host can address the element: one of the six element types. The
 * canvas root and anything without a story type are not elements.
 */
export function isListedElement(snapshot: ElementSnapshot): boolean {
    return (
        isActor(snapshot) ||
        isWorkObject(snapshot) ||
        isActivity(snapshot) ||
        isAnnotation(snapshot) ||
        isConnection(snapshot) ||
        isGroup(snapshot)
    );
}

/** The elements among the snapshots, in the order given. */
export function listedElements(
    snapshots: readonly ElementSnapshot[],
): ListedElement[] {
    return snapshots.filter(isListedElement).map(toListedElement);
}

/**
 * The ids of the selected elements, each once, where it was first selected.
 */
export function selectedElementIds(
    selected: readonly ElementSnapshot[],
): string[] {
    return [...new Set(selected.filter(isListedElement).map(({ id }) => id))];
}

function toListedElement(snapshot: ElementSnapshot): ListedElement {
    const label = labelOf(snapshot);
    return label === undefined
        ? { id: snapshot.id }
        : { id: snapshot.id, label };
}

/**
 * An empty label or one that is not text gives the host nothing to show, so
 * it counts as none.
 */
function labelOf(snapshot: ElementSnapshot): string | undefined {
    const field = semanticLabelField({ type: snapshot.type });
    const value =
        field === "name"
            ? snapshot.name
            : field === "text"
              ? snapshot.text
              : undefined;
    return typeof value === "string" && value !== "" ? value : undefined;
}
