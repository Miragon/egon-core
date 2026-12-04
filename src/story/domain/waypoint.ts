import { readUnknownFields, writeUnknownFields } from "./unknownFields";

export interface Waypoint {
    x: number;
    y: number;
    original: {
        x: number;
        y: number;
    };
}

/** A point of a connection as the editor holds it, with what it carried in. */
export interface LiveWaypoint {
    readonly x: number;
    readonly y: number;
    readonly original?: Readonly<{
        x: number;
        y: number;
        [field: string]: unknown;
    }>;
    readonly [field: string]: unknown;
}

/**
 * The record an activity keeps for one of its points: the position the editor
 * holds, then the unknown fields the point carried in from the import
 * (ADR DOC-4). A point diagram-js lays out anew carries none.
 */
export function waypointRecord(point: LiveWaypoint): Record<string, unknown> {
    const original = point.original;
    const known = original
        ? {
              original: writeUnknownFields(
                  "waypointOriginal",
                  { x: original.x, y: original.y },
                  readUnknownFields("waypointOriginal", original),
              ),
              x: point.x,
              y: point.y,
          }
        : { x: point.x, y: point.y };
    return writeUnknownFields(
        "waypoint",
        known,
        readUnknownFields("waypoint", point),
    );
}
