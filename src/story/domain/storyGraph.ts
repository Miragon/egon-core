import type { GroupBounds } from "./groupMembership";

/**
 * One plain snapshot of a domain story, built by infrastructure per call from
 * the elements the canvas holds (ADR ARC-7). It carries two orders: `elements`
 * keeps the order the canvas received them, and `containerId` with
 * `stackIndex` give the drawing order inside each container. Every reference
 * is an id, so nothing formed like the canvas's element graph crosses the
 * seam. No element is attached to another: no modeling rule lets one.
 */
export interface StoryGraph {
    /** The background every element that lies in no group lies on. */
    readonly backgroundId: string;
    /**
     * Every element but the background, in element registry order: the order
     * the canvas received them, so an element an undo brings back comes last.
     */
    readonly elements: readonly StoryGraphElement[];
}

/** One element of a `StoryGraph`. */
export interface StoryGraphElement {
    readonly id: string;
    /** Verbatim, such as `domainStory:actorPerson`. */
    readonly type: string;
    /**
     * The element record's `name`, verbatim: undefined when missing. An
     * annotation's text is no label and is not here.
     */
    readonly label: string | undefined;
    /** The group it lies in, or the background. */
    readonly containerId: string;
    /**
     * Its place in its container's drawing order, from 0. Shapes and
     * connections share one order per container.
     */
    readonly stackIndex: number;
    /** A shape's outline; absent for a connection. */
    readonly bounds?: GroupBounds;
    /** A connection's ends; absent for a shape. */
    readonly sourceId?: string;
    readonly targetId?: string;
    /**
     * A connection's sequence number, copied verbatim from its element record
     * as `SequencedActivity` takes it: undefined when the field is missing,
     * null for no sequence number, or any number, valid or not. Only an
     * activity's record carries it; absent for a shape.
     */
    readonly sequenceNumber?: number | null;
    /**
     * A connection's `multipleNumberAllowed`, copied verbatim from its element
     * record as `SequencedActivity` takes it; absent for a shape.
     */
    readonly allowsParallelActivities?: boolean | null;
}
