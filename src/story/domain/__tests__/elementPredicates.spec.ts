import { describe, expect, it } from "vitest";
import { ElementTypes } from "../elementTypes";
import {
    isActivity,
    isActor,
    isAnnotation,
    isAnnotationLink,
    isBackground,
    isConnectionElement,
    isDomainStoryElement,
    isGroup,
    isWorkObject,
} from "../elementPredicates";

const SUFFIXED_ACTOR = ElementTypes.ACTOR + "Person";
const SUFFIXED_WORKOBJECT = ElementTypes.WORKOBJECT + "Document";
/**
 * The import accepts these types with a suffix and the renderer draws them by
 * their prefix, so every predicate matches by prefix, not only for actors and
 * work objects.
 */
const SUFFIXED_ACTIVITY = ElementTypes.ACTIVITY + "X";
const SUFFIXED_CONNECTION = ElementTypes.CONNECTION + "X";
const SUFFIXED_ANNOTATION = ElementTypes.TEXTANNOTATION + "X";
const SUFFIXED_GROUP = ElementTypes.GROUP + "X";

type TypePredicate = (element: { type?: string } | null | undefined) => boolean;

const TYPE_PREDICATES: ReadonlyArray<{
    name: string;
    predicate: TypePredicate;
    /** Types the predicate must accept. */
    matches: string[];
}> = [
    {
        name: "isActor",
        predicate: isActor,
        matches: [ElementTypes.ACTOR, SUFFIXED_ACTOR],
    },
    {
        name: "isWorkObject",
        predicate: isWorkObject,
        matches: [ElementTypes.WORKOBJECT, SUFFIXED_WORKOBJECT],
    },
    {
        name: "isActivity",
        predicate: isActivity,
        matches: [ElementTypes.ACTIVITY, SUFFIXED_ACTIVITY],
    },
    {
        name: "isAnnotationLink",
        predicate: isAnnotationLink,
        matches: [ElementTypes.CONNECTION, SUFFIXED_CONNECTION],
    },
    {
        name: "isConnectionElement",
        predicate: isConnectionElement,
        matches: [
            ElementTypes.ACTIVITY,
            SUFFIXED_ACTIVITY,
            ElementTypes.CONNECTION,
            SUFFIXED_CONNECTION,
        ],
    },
    {
        name: "isAnnotation",
        predicate: isAnnotation,
        matches: [ElementTypes.TEXTANNOTATION, SUFFIXED_ANNOTATION],
    },
    {
        name: "isGroup",
        predicate: isGroup,
        matches: [ElementTypes.GROUP, SUFFIXED_GROUP],
    },
    {
        name: "isDomainStoryElement",
        predicate: isDomainStoryElement,
        matches: [
            ElementTypes.ACTOR,
            SUFFIXED_ACTOR,
            ElementTypes.WORKOBJECT,
            SUFFIXED_WORKOBJECT,
            ElementTypes.ACTIVITY,
            SUFFIXED_ACTIVITY,
            ElementTypes.CONNECTION,
            SUFFIXED_CONNECTION,
            ElementTypes.TEXTANNOTATION,
            SUFFIXED_ANNOTATION,
            ElementTypes.GROUP,
            SUFFIXED_GROUP,
        ],
    },
];

const ALL_TYPES = [
    ElementTypes.ACTOR,
    SUFFIXED_ACTOR,
    ElementTypes.WORKOBJECT,
    SUFFIXED_WORKOBJECT,
    ElementTypes.ACTIVITY,
    SUFFIXED_ACTIVITY,
    ElementTypes.CONNECTION,
    SUFFIXED_CONNECTION,
    ElementTypes.TEXTANNOTATION,
    SUFFIXED_ANNOTATION,
    ElementTypes.GROUP,
    SUFFIXED_GROUP,
    "bpmn:task",
];

describe("elementPredicates", () => {
    describe.each(TYPE_PREDICATES)("$name", ({ predicate, matches }) => {
        it.each(ALL_TYPES)("classifies %s", (type) => {
            expect(predicate({ type })).toBe(matches.includes(type));
        });

        it("returns false for a foreign namespace", () => {
            expect(predicate({ type: "bpmn:task" })).toBe(false);
        });

        it("returns strict false for null, undefined, and a typeless element", () => {
            expect(predicate(null)).toBe(false);
            expect(predicate(undefined)).toBe(false);
            expect(predicate({})).toBe(false);
        });
    });

    describe("isBackground", () => {
        it("matches the diagram-js implicit-root id and its variants", () => {
            expect(isBackground({ id: "__implicitroot" })).toBe(true);
            expect(isBackground({ id: "__implicitroot_12ab" })).toBe(true);
        });

        it("rejects any other id, missing id, null, and undefined", () => {
            expect(isBackground({ id: "shape_1" })).toBe(false);
            expect(isBackground({ id: "root" })).toBe(false);
            expect(isBackground({})).toBe(false);
            expect(isBackground(null)).toBe(false);
            expect(isBackground(undefined)).toBe(false);
        });
    });
});
