import { isActivity, isBackground } from "./elementPredicates";
import { semanticLabelField } from "./labelPolicy";

/**
 * The interaction in which the user edits an element: the activity popup for
 * an activity, the label editor for any other element with a label
 * (ADR EDT-8). `none` is named rather than left `undefined`, so a caller's
 * `switch` over it stays exhaustive (ADR ARC-3).
 */
export type ElementInteraction = "labelEditor" | "activityPopup" | "none";

type CanvasIdentity =
    { id?: string; [key: string]: unknown } | null | undefined;

type TypedSemanticObject =
    { type?: string; [key: string]: unknown } | null | undefined;

/**
 * Takes the canvas element separately because diagram-js backgrounds are
 * identified by id and have no semantic type.
 */
export function interactionFor(
    canvasElement: CanvasIdentity,
    semanticObject: TypedSemanticObject,
): ElementInteraction {
    if (isBackground(canvasElement)) {
        return "none";
    }
    if (isActivity(semanticObject)) {
        return "activityPopup";
    }
    return semanticLabelField(semanticObject) === undefined
        ? "none"
        : "labelEditor";
}
