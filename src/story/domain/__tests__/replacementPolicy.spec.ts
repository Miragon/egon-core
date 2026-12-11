import { describe, expect, it } from "vitest";

import { ElementTypes } from "../elementTypes";
import {
    fieldsAChangeOfTypeKeeps,
    isReplacementEligible,
} from "../replacementPolicy";

describe("isReplacementEligible", () => {
    it.each([
        [ElementTypes.ACTOR, "Person"],
        [ElementTypes.WORKOBJECT, "Document"],
    ] as const)("excludes the exact current %s type", (family, iconName) => {
        expect(
            isReplacementEligible(`${family}${iconName}`, family, iconName),
        ).toBe(false);
    });

    it("keeps overlapping icon names eligible", () => {
        expect(
            isReplacementEligible(
                ElementTypes.ACTOR + "SalesPerson",
                ElementTypes.ACTOR,
                "Person",
            ),
        ).toBe(true);
    });

    it("preserves case sensitivity", () => {
        expect(
            isReplacementEligible(
                ElementTypes.ACTOR + "person",
                ElementTypes.ACTOR,
                "Person",
            ),
        ).toBe(true);
    });

    it("does not collide across actor and work-object prefixes", () => {
        expect(
            isReplacementEligible(
                ElementTypes.WORKOBJECT + "Person",
                ElementTypes.ACTOR,
                "Person",
            ),
        ).toBe(true);
    });

    it.each([undefined, ElementTypes.ACTOR + "Customer"])(
        "keeps candidates for an unregistered or missing current type",
        (currentType) => {
            expect(
                isReplacementEligible(
                    currentType,
                    ElementTypes.ACTOR,
                    "Person",
                ),
            ).toBe(true);
        },
    );
});

describe("fieldsAChangeOfTypeKeeps", () => {
    it("keeps the label and the color under the new type", () => {
        expect(
            fieldsAChangeOfTypeKeeps("domainStory:actorGroup", {
                name: "Alice",
                pickedColor: "#ff0000",
            }),
        ).toEqual({
            type: "domainStory:actorGroup",
            name: "Alice",
            pickedColor: "#ff0000",
        });
    });

    it("gives an element without a label an empty label and no color", () => {
        expect(
            fieldsAChangeOfTypeKeeps("domainStory:actorGroup", {}),
        ).toStrictEqual({
            type: "domainStory:actorGroup",
            name: "",
        });
    });
});
