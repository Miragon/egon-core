import { describe, expect, it } from "vitest";

import { Dictionary } from "../dictionary";
import { ElementType } from "../elementTypes";
import { iconOffers } from "../iconOffers";

function iconSet(actors: string[], workObjects: string[]) {
    return {
        actors: dictionaryOf(actors),
        workObjects: dictionaryOf(workObjects),
    };
}

function dictionaryOf(names: string[]): Dictionary<string> {
    const dictionary = new Dictionary<string>();
    names.forEach((name) => dictionary.set(name, "<svg/>"));
    return dictionary;
}

describe("iconOffers", () => {
    it("offers the actor icons in the icon set's order", () => {
        expect(
            iconOffers(
                iconSet(["Person", "System", "Group"], ["Document"]),
                ElementType.ACTOR,
            ),
        ).toEqual([
            { iconName: "Person", type: "domainStory:actorPerson" },
            { iconName: "System", type: "domainStory:actorSystem" },
            { iconName: "Group", type: "domainStory:actorGroup" },
        ]);
    });

    it("offers the work-object icons in the icon set's order", () => {
        expect(
            iconOffers(
                iconSet(["Person"], ["Document", "Email"]),
                ElementType.WORK_OBJECT,
            ),
        ).toEqual([
            { iconName: "Document", type: "domainStory:workObjectDocument" },
            { iconName: "Email", type: "domainStory:workObjectEmail" },
        ]);
    });

    it.each([ElementType.ACTOR, ElementType.WORK_OBJECT] as const)(
        "offers nothing for an empty category (%s)",
        (elementType) => {
            expect(iconOffers(iconSet([], []), elementType)).toEqual([]);
        },
    );

    it("offers an icon in both categories once in each", () => {
        const both = iconSet(["Person"], ["Person"]);

        expect(iconOffers(both, ElementType.ACTOR)).toEqual([
            { iconName: "Person", type: "domainStory:actorPerson" },
        ]);
        expect(iconOffers(both, ElementType.WORK_OBJECT)).toEqual([
            { iconName: "Person", type: "domainStory:workObjectPerson" },
        ]);
    });

    it("keeps icon names verbatim", () => {
        expect(
            iconOffers(
                iconSet(
                    [],
                    ["my.icon.v2", "Sales Person", "domainStory:actor"],
                ),
                ElementType.WORK_OBJECT,
            ),
        ).toEqual([
            {
                iconName: "my.icon.v2",
                type: "domainStory:workObjectmy.icon.v2",
            },
            {
                iconName: "Sales Person",
                type: "domainStory:workObjectSales Person",
            },
            {
                iconName: "domainStory:actor",
                type: "domainStory:workObjectdomainStory:actor",
            },
        ]);
    });
});
