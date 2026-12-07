/**
 * What a drag the pointer runs on the canvas is: a gesture, a pan, or an
 * armed tool that waits for the press that starts its drag. The drag an
 * armed tool starts is a gesture again, or a pan for the hand tool.
 */
export type PointerDrag = "gesture" | "pan" | "armedTool";

/**
 * A gesture counts once it has started: its press moved past the drag
 * threshold, or a placement follows the pointer. A press below the threshold
 * does not count yet, and a pan or an armed tool never counts, so a host
 * that defers a remote import while a gesture runs never waits for one.
 */
export function countsAsGesture(drag: PointerDrag, started: boolean): boolean {
    return started && drag === "gesture";
}

/**
 * An accepted import cancels a gesture, also a press that has not reached
 * the drag threshold, whose drop would land on an element the import
 * removed. It spares a pan and an armed tool, which the import leaves
 * running (ADR ARC-8).
 */
export function endsWithImport(drag: PointerDrag): boolean {
    return drag === "gesture";
}
