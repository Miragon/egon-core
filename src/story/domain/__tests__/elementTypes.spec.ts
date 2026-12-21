import { describe, expect, it } from "vitest";
import {
    composeType,
    elementTypeOf,
    ElementTypes,
    iconNameOf,
    refersToIcon,
} from "../elementTypes";

describe("composeType", () => {
    it("puts the icon name after the actor prefix", () => {
        expect(composeType(ElementTypes.ACTOR, "Person")).toBe(
            "domainStory:actorPerson",
        );
    });

    it("answers the bare work object prefix for an empty icon name", () => {
        expect(composeType(ElementTypes.WORKOBJECT, "")).toBe(
            "domainStory:workObject",
        );
    });

    it("keeps an icon name that contains a prefix text verbatim", () => {
        expect(
            composeType(ElementTypes.WORKOBJECT, "domainStory:actorPerson"),
        ).toBe("domainStory:workObjectdomainStory:actorPerson");
    });
});

describe("elementTypeOf", () => {
    it.each([
        ["domainStory:actor", ElementTypes.ACTOR],
        ["domainStory:workObject", ElementTypes.WORKOBJECT],
        ["domainStory:activity", ElementTypes.ACTIVITY],
        ["domainStory:connection", ElementTypes.CONNECTION],
        ["domainStory:group", ElementTypes.GROUP],
        ["domainStory:textAnnotation", ElementTypes.TEXTANNOTATION],
    ])("names the element type of the bare prefix %j", (type, expected) => {
        expect(elementTypeOf(type)).toBe(expected);
    });

    it.each([
        ["domainStory:actorPerson", ElementTypes.ACTOR],
        ["domainStory:workObjectDocument", ElementTypes.WORKOBJECT],
        ["domainStory:activityLegacy", ElementTypes.ACTIVITY],
        ["domainStory:connectionLegacy", ElementTypes.CONNECTION],
        ["domainStory:groupLegacy", ElementTypes.GROUP],
        ["domainStory:textAnnotationLegacy", ElementTypes.TEXTANNOTATION],
    ])("names the element type of %j by its prefix", (type, expected) => {
        expect(elementTypeOf(type)).toBe(expected);
    });

    it.each([["domainStory:"], ["something:else"], [""], [undefined]])(
        "names no element type for %j",
        (type) => {
            expect(elementTypeOf(type)).toBeUndefined();
        },
    );
});

/**
 * A wrong answer renders elements blank, because `IconDictionaryService`
 * answers `""` for an unknown name instead of throwing. `""` itself means "no
 * icon".
 */
describe("iconNameOf", () => {
    it("strips the actor prefix", () => {
        expect(iconNameOf(ElementTypes.ACTOR + "Person")).toBe("Person");
    });

    it("strips the work object prefix", () => {
        expect(iconNameOf(ElementTypes.WORKOBJECT + "Document")).toBe(
            "Document",
        );
    });

    it("answers empty for a type that carries no icon", () => {
        for (const type of [
            ElementTypes.ACTIVITY,
            ElementTypes.CONNECTION,
            ElementTypes.GROUP,
            ElementTypes.TEXTANNOTATION,
        ]) {
            expect(iconNameOf(type)).toBe("");
        }
    });

    it("answers empty for a bare prefix and for an unrelated string", () => {
        expect(iconNameOf(ElementTypes.ACTOR)).toBe("");
        expect(iconNameOf("something:else")).toBe("");
    });

    it("keeps an icon name that itself contains the prefix text", () => {
        // Only the leading prefix is stripped.
        expect(iconNameOf(ElementTypes.ACTOR + "actorLike")).toBe("actorLike");
    });
});

describe("refersToIcon", () => {
    it.each([
        ["domainStory:actorPerson", "Person"],
        ["domainStory:workObjectDocument", "Document"],
        ["domainStory:actor", ""],
        ["domainStory:workObject", ""],
    ])("is true for %j and the icon name %j", (type, iconName) => {
        expect(refersToIcon(type, iconName)).toBe(true);
    });

    it.each([
        ["domainStory:actorPerson", "Document"],
        ["domainStory:workObjectDocument", "Person"],
        ["domainStory:actorPerson", ""],
        ["domainStory:actor", "Person"],
    ])("is false for %j and the icon name %j", (type, iconName) => {
        expect(refersToIcon(type, iconName)).toBe(false);
    });

    it.each([
        ["domainStory:group"],
        ["domainStory:textAnnotation"],
        ["domainStory:activity"],
        ["domainStory:connection"],
        ["something:else"],
    ])(
        "is false for %j, which refers to no icon, even with an empty name",
        (type) => {
            expect(refersToIcon(type, "")).toBe(false);
        },
    );
});
