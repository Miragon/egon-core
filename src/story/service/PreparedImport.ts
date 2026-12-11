import type { BusinessObject } from "../domain/businessObject";
import type { IconSetExportConfiguration } from "../domain/iconSet";
import type { Scope } from "../domain/scope";
import type { StoryDocumentUnknownFields } from "../domain/unknownFields";
import type { LiveWaypoint } from "../domain/waypoint";

/**
 * A point whose position is validated. It reaches diagram-js with its unknown
 * fields, so that they move with it (ADR DOC-4).
 */
export type PreparedWaypoint = LiveWaypoint;

export interface PreparedMetadata {
    readonly title: string;
    readonly description: string;
    readonly version: string;
    readonly scope?: Scope;
    readonly unknownFields: StoryDocumentUnknownFields;
}

export interface PreparedShape {
    readonly businessObject: BusinessObject;
    readonly id: string;
    readonly type: string;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly parentId?: string;
}

export interface PreparedConnection {
    readonly businessObject: BusinessObject;
    readonly id: string;
    readonly type: string;
    readonly sourceId: string;
    readonly targetId: string;
    readonly waypoints: PreparedWaypoint[];
}

/** Everything candidate materialization needs; contains no live editor state. */
export interface PreparedImport {
    readonly iconSetConfiguration: IconSetExportConfiguration | undefined;
    readonly metadata: PreparedMetadata;
    readonly groups: PreparedShape[];
    readonly shapes: PreparedShape[];
    readonly connections: PreparedConnection[];
    readonly removedConnections: readonly BusinessObject[];
}
