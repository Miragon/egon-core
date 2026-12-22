import {
    derivedIdentifier,
    type DerivedIdentifier,
} from "../../../shared/domain/derivedIdentifier";

/**
 * The id of an SVG marker, such as an activity's arrowhead. diagram-js finds
 * a marker with the selector `marker#<id>`, which the spelling keeps valid.
 */
export type MarkerId = DerivedIdentifier<"markerId">;

/** What one marker draws, and the renderer that draws it. */
export interface MarkerLook {
    readonly type: string;
    readonly fill: string;
    readonly stroke: string;
    /** Keeps the markers of two renderers on one page apart. */
    readonly rendererId: string;
}

/** One marker per look: two colors never share one (ADR ARC-12). */
export function markerId(look: MarkerLook): MarkerId {
    return derivedIdentifier("marker", [
        look.type,
        look.fill,
        look.stroke,
        look.rendererId,
    ]);
}
