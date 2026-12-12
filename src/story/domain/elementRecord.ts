import { isActivity, isConnection } from "./elementPredicates";
import type { LiveWaypoint } from "./waypoint";

/**
 * The saved form of an element in a story document, one type per element
 * type. Each declares only the fields the core reads or writes; a record
 * keeps every other field it was read with. The element type is the
 * prefix of `type`, as the element predicates match it, so an actor or a
 * work object carries its icon name after it.
 */
export type ElementRecord =
    | ActorRecord
    | WorkObjectRecord
    | ActivityRecord
    | AnnotationRecord
    | AnnotationLinkRecord
    | GroupRecord;

/** An activity or an annotation link. */
export type ConnectionRecord = ActivityRecord | AnnotationLinkRecord;

export function isConnectionRecord(
    record: ElementRecord,
): record is ConnectionRecord {
    return isActivity(record) || isConnection(record);
}

interface RecordFields {
    id: string;
    /** The label; empty when the element has none. */
    name: string;
    /** The id of the group the element lies in; absent at the root (ADR DOC-1). */
    parent?: string;
}

/** Where an element that is no connection lies, and its size if recorded. */
interface BoundsFields {
    x: number;
    y: number;
    width?: number;
    height?: number;
}

interface EndFields {
    /** The id of the element the connection starts at. */
    source: string;
    /** The id of the element the connection ends at. */
    target: string;
    waypoints: LiveWaypoint[];
}

export interface ActorRecord extends RecordFields, BoundsFields {
    type: `domainStory:actor${string}`;
}

export interface WorkObjectRecord extends RecordFields, BoundsFields {
    type: `domainStory:workObject${string}`;
}

export interface ActivityRecord extends RecordFields, EndFields {
    type: `domainStory:activity${string}`;
    /**
     * A story document may leave the field out, record null for no sequence
     * number, or record a number (ADR DOC-1).
     */
    number?: number | null;
    multipleNumberAllowed: boolean;
}

export interface AnnotationRecord extends RecordFields, BoundsFields {
    type: `domainStory:textAnnotation${string}`;
}

export interface AnnotationLinkRecord extends RecordFields, EndFields {
    type: `domainStory:connection${string}`;
}

/** Its members name it in `parent`; it lists none itself (ADR DOC-1). */
export interface GroupRecord extends RecordFields, BoundsFields {
    type: `domainStory:group${string}`;
}
