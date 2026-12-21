import { describe, expect, it } from "vitest";

import {
    fieldsAChangeOfTypeKeeps,
    replacementOffers,
} from "../replacementPolicy";

const PERSON = { iconName: "Person", type: "domainStory:actorPerson" };
const SALES_PERSON = {
    iconName: "SalesPerson",
    type: "domainStory:actorSalesPerson",
};
const SYSTEM = { iconName: "System", type: "domainStory:actorSystem" };
const DOCUMENT = {
    iconName: "Document",
    type: "domainStory:workObjectDocument",
};
const EMAIL = { iconName: "Email", type: "domainStory:workObjectEmail" };

describe("replacementOffers", () => {
    it("leaves out only the actor's own type and keeps the order", () => {
        expect(
            replacementOffers(
                [PERSON, SYSTEM, SALES_PERSON],
                "domainStory:actorSystem",
            ),
        ).toEqual([PERSON, SALES_PERSON]);
    });

    it("leaves out only the work object's own type and keeps the order", () => {
        expect(
            replacementOffers(
                [DOCUMENT, EMAIL],
                "domainStory:workObjectDocument",
            ),
        ).toEqual([EMAIL]);
    });

    it("keeps an icon whose name overlaps the element's own", () => {
        expect(
            replacementOffers(
                [PERSON, SALES_PERSON, SYSTEM],
                "domainStory:actorSalesPerson",
            ),
        ).toEqual([PERSON, SYSTEM]);
        expect(
            replacementOffers(
                [PERSON, SALES_PERSON, SYSTEM],
                "domainStory:actorPerson",
            ),
        ).toEqual([SALES_PERSON, SYSTEM]);
    });

    it("keeps an actor icon of the name a work object carries", () => {
        expect(
            replacementOffers([PERSON, SYSTEM], "domainStory:workObjectPerson"),
        ).toEqual([PERSON, SYSTEM]);
    });

    it("compares the type case-sensitively", () => {
        expect(
            replacementOffers([PERSON, SYSTEM], "domainStory:actorperson"),
        ).toEqual([PERSON, SYSTEM]);
    });

    it.each([undefined, "domainStory:actorCustomer"])(
        "keeps every offer for an element of a type not offered (%s)",
        (currentType) => {
            expect(replacementOffers([PERSON, SYSTEM], currentType)).toEqual([
                PERSON,
                SYSTEM,
            ]);
        },
    );

    it("offers nothing when nothing is offered", () => {
        expect(replacementOffers([], "domainStory:actorPerson")).toEqual([]);
    });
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
