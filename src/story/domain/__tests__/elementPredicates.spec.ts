import { describe, expect, it } from "vitest";
import { ElementType } from "../elementTypes";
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

const SUFFIXED_ACTOR = ElementType.ACTOR + "Person";
const SUFFIXED_WORK_OBJECT = ElementType.WORK_OBJECT + "Document";
/**
 * The import accepts these types with a suffix and the renderer draws them by
 * their prefix, so every predicate matches by prefix, not only for actors and
 * work objects.
 */
const SUFFIXED_ACTIVITY = ElementType.ACTIVITY + "X";
const SUFFIXED_CONNECTION = ElementType.ANNOTATION_LINK + "X";
const SUFFIXED_ANNOTATION = ElementType.ANNOTATION + "X";
const SUFFIXED_GROUP = ElementType.GROUP + "X";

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
        matches: [ElementType.ACTOR, SUFFIXED_ACTOR],
    },
    {
        name: "isWorkObject",
        predicate: isWorkObject,
        matches: [ElementType.WORK_OBJECT, SUFFIXED_WORK_OBJECT],
    },
    {
        name: "isActivity",
        predicate: isActivity,
        matches: [ElementType.ACTIVITY, SUFFIXED_ACTIVITY],
    },
    {
        name: "isAnnotationLink",
        predicate: isAnnotationLink,
        matches: [ElementType.ANNOTATION_LINK, SUFFIXED_CONNECTION],
    },
    {
        name: "isConnectionElement",
        predicate: isConnectionElement,
        matches: [
            ElementType.ACTIVITY,
            SUFFIXED_ACTIVITY,
            ElementType.ANNOTATION_LINK,
            SUFFIXED_CONNECTION,
        ],
    },
    {
        name: "isAnnotation",
        predicate: isAnnotation,
        matches: [ElementType.ANNOTATION, SUFFIXED_ANNOTATION],
    },
    {
        name: "isGroup",
        predicate: isGroup,
        matches: [ElementType.GROUP, SUFFIXED_GROUP],
    },
    {
        name: "isDomainStoryElement",
        predicate: isDomainStoryElement,
        matches: [
            ElementType.ACTOR,
            SUFFIXED_ACTOR,
            ElementType.WORK_OBJECT,
            SUFFIXED_WORK_OBJECT,
            ElementType.ACTIVITY,
            SUFFIXED_ACTIVITY,
            ElementType.ANNOTATION_LINK,
            SUFFIXED_CONNECTION,
            ElementType.ANNOTATION,
            SUFFIXED_ANNOTATION,
            ElementType.GROUP,
            SUFFIXED_GROUP,
        ],
    },
];

const ALL_TYPES = [
    ElementType.ACTOR,
    SUFFIXED_ACTOR,
    ElementType.WORK_OBJECT,
    SUFFIXED_WORK_OBJECT,
    ElementType.ACTIVITY,
    SUFFIXED_ACTIVITY,
    ElementType.ANNOTATION_LINK,
    SUFFIXED_CONNECTION,
    ElementType.ANNOTATION,
    SUFFIXED_ANNOTATION,
    ElementType.GROUP,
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
