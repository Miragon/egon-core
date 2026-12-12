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
