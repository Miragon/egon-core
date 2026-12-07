/**
 * What the pointer is engaged in on the canvas:
 * - `drag`: a press on the canvas that becomes a gesture once it has moved
 *   far enough, such as a move, resize, connect, bendpoint, lasso or
 *   space-tool drag;
 * - `placement`: a preview that follows the pointer from the palette or the
 *   context pad until it is placed, a gesture from its start;
 * - `pan`: a drag that only moves the view, never a gesture;
 * - `armedTool`: a tool that waits for the press that starts its drag, no
 *   gesture; the drag it starts is one again, or a pan for the hand tool;
 * - `unknown`: what a module the core does not know runs on the pointer.
 */
export type PointerActivity =
    "drag" | "placement" | "pan" | "armedTool" | "unknown";

/** A position on the screen, in pixels. */
export interface ScreenPoint {
    readonly x: number;
    readonly y: number;
}

/** How far a pointer activity has come. */
export interface PointerProgress {
    readonly activity: PointerActivity;
    /** Where the press or the click that started the activity happened. */
    readonly startedAt: ScreenPoint;
    readonly pointerAt: ScreenPoint;
    /** How far the pointer has to move before a press counts as a drag. */
    readonly dragThreshold: number;
}

/**
 * A gesture counts once it has started: a drag whose press moved past the
 * drag threshold, or a placement, which follows the pointer from its start.
 * A press below the threshold does not count yet, and a pan or an armed tool
 * never counts, so a host that defers a remote import while a gesture runs
 * never waits for one.
 */
export function countsAsGesture(progress: PointerProgress): boolean {
    const activity = asKnown(progress.activity);
    if (activity === "placement") {
        return true;
    }
    return (
        activity === "drag" &&
        distance(progress.startedAt, progress.pointerAt) >
            progress.dragThreshold
    );
}

/**
 * An accepted import cancels a gesture, also a press that has not reached
 * the drag threshold, whose drop would land on an element the import
 * removed. It spares a pan and an armed tool, which the import leaves
 * running (ADR ARC-8).
 */
export function endsWithImport(activity: PointerActivity): boolean {
    const known = asKnown(activity);
    return known === "drag" || known === "placement";
}

/**
 * What a module the core does not know runs may hold a drop on an element,
 * so it is taken for a drag: a host defers its import while it runs, and an
 * import cancels it, rather than lose the drop or apply it to an element
 * that is gone.
 */
function asKnown(
    activity: PointerActivity,
): Exclude<PointerActivity, "unknown"> {
    return activity === "unknown" ? "drag" : activity;
}

function distance(from: ScreenPoint, to: ScreenPoint): number {
    return Math.hypot(to.x - from.x, to.y - from.y);
}
