import { ElementType } from "./elementTypes";
import {
    isActivity,
    isActor,
    isAnnotation,
    isBackground,
    isAnnotationLink,
    isGroup,
} from "./elementPredicates";
import {
    ALLOWED,
    DENIED,
    RuleVerdict,
    allowedAs,
    noOpinion,
} from "./ruleVerdict";

/**
 * The Domain Storytelling notation grammar: which elements may connect, be
 * resized, and be created where. Each `judge*` returns a {@link RuleVerdict},
 * not a boolean, so "no opinion" stays a grammar decision.
 */

/** Minimum edge length of a group, in canvas units. */
export const GROUP_MIN_SIZE = 125;

// Two members so both strict domain objects and a diagram-js `Element` are
// assignable (see elementPredicates' TypedElement).
type GrammarElement =
    | { type?: string; id?: string }
    | { type?: string; id?: string; [key: string]: unknown }
    | null
    | undefined;

export interface Bounds {
    x: number;
    y: number;
    width: number;
    height: number;
}

/**
 * Connecting to an annotation yields an annotation link, anything
 * else an activity. Never defers: a connection the grammar does not describe is
 * denied.
 */
export function judgeConnection(
    source: GrammarElement,
    target: GrammarElement,
): RuleVerdict {
    // Never connect to the background; a dragged activity can reverse direction,
    // so both ends must be checked.
    if (isBackground(target) || isBackground(source)) {
        return DENIED;
    }

    if (isGroup(target)) {
        return DENIED;
    }

    if (source === target) {
        return DENIED;
    }

    if (isActor(source) && isActor(target)) {
        return DENIED;
    }

    if (isActivity(source) || isActivity(target)) {
        return DENIED;
    }
    if (isAnnotationLink(source) || isAnnotationLink(target)) {
        return DENIED;
    }

    // An annotation is only ever the *target* of a connection: its context pad
    // cannot start one and `elementUpdateHandler` reads its annotation link as
    // `incoming[0]`, so the model cannot express an activity out of it.
    // A group only frames its members: an activity out of one would never be
    // numbered or replayed, and would vanish with the frame.
    if ((isAnnotation(source) || isGroup(source)) && !isAnnotation(target)) {
        return DENIED;
    }

    if (isAnnotation(target)) {
        return allowedAs(ElementType.ANNOTATION_LINK);
    }

    return allowedAs(ElementType.ACTIVITY);
}

/**
 * Both ends are checked because `BendpointMove` retries a denied reconnect
 * with the endpoints swapped, which would re-create the connection reversed. An
 * activity never touches an annotation; an annotation link runs from the
 * annotated element to its annotation, never out of one, whatever the source.
 */
export function isForbiddenConnectionAtAnnotation(
    source: GrammarElement,
    target: GrammarElement,
    connection: GrammarElement,
): boolean {
    if (isActivity(connection)) {
        return isAnnotation(source) || isAnnotation(target);
    }

    return (
        isAnnotationLink(connection) &&
        (isAnnotation(source) || !isAnnotation(target))
    );
}

/** A reconnect is one grammatical question, so it is answered in one call. */
export function judgeReconnect(
    source: GrammarElement,
    target: GrammarElement,
    connection: GrammarElement,
): RuleVerdict {
    if (isForbiddenConnectionAtAnnotation(source, target, connection)) {
        return DENIED;
    }

    return judgeConnection(source, target);
}

export function judgeResize(shape: GrammarElement): RuleVerdict {
    return isGroup(shape) ? ALLOWED : DENIED;
}

/**
 * Keeps a group at least {@link GROUP_MIN_SIZE}. A dragged left or upper edge
 * is recognised by its moved x or y and stops that far before the opposite
 * edge, so the corner opposite the dragged one stays where it is. Returns a
 * fresh object; the adapter writes it onto diagram-js' `newBounds` to honour
 * its in-place contract.
 */
export function clampGroupBounds(current: Bounds, requested: Bounds): Bounds {
    const result: Bounds = {
        ...requested,
        width: Math.max(requested.width, GROUP_MIN_SIZE),
        height: Math.max(requested.height, GROUP_MIN_SIZE),
    };
    if (requested.x !== current.x) {
        result.x = Math.min(
            requested.x,
            current.x + current.width - GROUP_MIN_SIZE,
        );
    }
    if (requested.y !== current.y) {
        result.y = Math.min(
            requested.y,
            current.y + current.height - GROUP_MIN_SIZE,
        );
    }
    return result;
}

/**
 * Allowed on the background, or when the shape or target is a group (groups
 * nest anything). With no hover target it defers: denying would forbid dragging
 * any non-group across the canvas.
 */
export function judgeCreation(
    shape: GrammarElement,
    target: GrammarElement,
): RuleVerdict {
    if (!target) {
        return isGroup(shape) ? ALLOWED : noOpinion("noHoverTarget");
    }

    return isBackground(target) || isGroup(shape) || isGroup(target)
        ? ALLOWED
        : DENIED;
}
