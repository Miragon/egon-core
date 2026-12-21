import { isConnectionElement } from "./elementPredicates";
import type { ElementType } from "./elementTypes";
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

/**
 * The fields of an element record the canvas holds: where the element lies,
 * its size, the group it lies in, and a connection's ends and points. The
 * export takes them from the canvas (ADR DOC-3), so the type of the live
 * element record leaves them out.
 */
type CanvasHeldField =
    keyof BoundsFields | keyof EndFields | keyof MemberFields;

/** Omits per element type, so the result still narrows by `type`. */
type WithoutCanvasHeldFields<R> = R extends unknown
    ? Omit<R, CanvasHeldField>
    : never;

/**
 * The element record as the editor holds it while the domain story is
 * edited: only what the canvas does not hold, such as the label, the
 * sequence number, the allowance for parallel activities, the color and the
 * unknown fields. `savedElementRecord` makes the element record from it and
 * the canvas. A record from an import still carries fields the canvas
 * holds, and no command writes them. The export keeps their place in the
 * saved field order (ADR DOC-4), and keeps as they stand the ones it does
 * not take from the canvas: an actor's or a work object's size, and a
 * connection's `parent`, which names nothing the core resolves (ADR DOC-1).
 */
export type LiveElementRecord = WithoutCanvasHeldFields<ElementRecord>;

/** An activity or an annotation link. */
export type ConnectionRecord = ActivityRecord | AnnotationLinkRecord;

export function isConnectionRecord(
    record: ElementRecord,
): record is ConnectionRecord {
    return isConnectionElement(record);
}

interface RecordFields {
    id: string;
    /** The label; empty when the element has none. */
    name: string;
}

/**
 * Only an element that is no connection is a member. A connection keeps a
 * `parent` it was read with as a field the core neither reads nor writes
 * (ADR DOC-1).
 */
interface MemberFields {
    /** The id of the group the element lies in; absent at the root. */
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

export interface ActorRecord extends RecordFields, MemberFields, BoundsFields {
    type: `${ElementType.ACTOR}${string}`;
}

export interface WorkObjectRecord
    extends RecordFields, MemberFields, BoundsFields {
    type: `${ElementType.WORK_OBJECT}${string}`;
}

export interface ActivityRecord extends RecordFields, EndFields {
    type: `${ElementType.ACTIVITY}${string}`;
    /**
     * A story document may leave the field out, record null for no sequence
     * number, or record a number (ADR DOC-1).
     */
    number?: number | null;
    multipleNumberAllowed: boolean;
}

export interface AnnotationRecord
    extends RecordFields, MemberFields, BoundsFields {
    type: `${ElementType.ANNOTATION}${string}`;
}

export interface AnnotationLinkRecord extends RecordFields, EndFields {
    type: `${ElementType.ANNOTATION_LINK}${string}`;
}

/** Its members name it in `parent`; it lists none itself (ADR DOC-1). */
export interface GroupRecord extends RecordFields, MemberFields, BoundsFields {
    type: `${ElementType.GROUP}${string}`;
}
