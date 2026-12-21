import type { ElementRecord, LiveElementRecord } from "./elementRecord";
import {
    isActivity,
    isAnnotation,
    isAnnotationLink,
    isGroup,
} from "./elementPredicates";
import { copyWaypointRecord } from "./unknownFields";
import type { LiveWaypoint } from "./waypoint";

/**
 * An element that is no connection as the canvas holds it: where it lies,
 * its size, and the element it lies in.
 */
export interface DrawnPlacedElement {
    readonly type: string;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    /** A group, or the background. */
    readonly container: { readonly id: string; readonly type?: string };
}

/** A connection as the canvas holds it: its ends and its points. */
export interface DrawnConnection {
    readonly type: string;
    readonly sourceId: string;
    readonly targetId: string;
    readonly waypoints: readonly LiveWaypoint[];
}

export type DrawnElement = DrawnPlacedElement | DrawnConnection;

function isDrawnConnection(drawn: DrawnElement): drawn is DrawnConnection {
    return isActivity(drawn) || isAnnotationLink(drawn);
}

/**
 * The element record an export saves, as a copy: writing a field of it never
 * writes the live record it was made from, nor a point the canvas holds. The
 * canvas holds where an element lies, its size, its group, and a
 * connection's ends and points, so those come from it; everything else, the
 * unknown fields included, comes from the live record (ADR ARC-4, ADR DOC-4).
 *
 * The copy keeps the field order of the live record: a field the record has
 * keeps its place with the canvas value, and a field it lacks comes last. An
 * actor or a work object saves its record's own size, or none; an annotation
 * and a group save the size of their shape. A connection is no member: it
 * keeps a `parent` its record was read with as it stands (ADR DOC-1).
 */
export function savedElementRecord(
    record: LiveElementRecord,
    drawn: DrawnElement,
): ElementRecord {
    const saved: Record<string, unknown> = { ...record };
    if (isDrawnConnection(drawn)) {
        saved["waypoints"] = drawn.waypoints.map(copyWaypointRecord);
        saved["source"] = drawn.sourceId;
        saved["target"] = drawn.targetId;
    } else {
        saved["x"] = drawn.x;
        saved["y"] = drawn.y;
        if (isAnnotation(drawn) || isGroup(drawn)) {
            saved["width"] = drawn.width;
            saved["height"] = drawn.height;
        }
        if (isGroup(drawn.container)) {
            saved["parent"] = drawn.container.id;
        } else {
            delete saved["parent"];
        }
    }
    return saved as unknown as ElementRecord;
}
