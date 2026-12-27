import { describe, expect, it } from "vitest";

import {
    fieldsAPasteKeeps,
    iconAPasteNeeds,
    pasteKeepsArtwork,
} from "../copiedElement";

describe("fieldsAPasteKeeps", () => {
    it("keeps an actor's label and color", () => {
        expect(
            fieldsAPasteKeeps({
                type: "domainStory:actorPerson",
                name: "Alice",
                pickedColor: "#ff0000",
            }),
        ).toEqual({ name: "Alice", pickedColor: "#ff0000" });
    });

    it("keeps an annotation's text and color", () => {
        expect(
            fieldsAPasteKeeps({
                type: "domainStory:textAnnotation",
                text: "a note",
                pickedColor: "#00aa00",
            }),
        ).toEqual({ text: "a note", pickedColor: "#00aa00" });
    });

    it("gives an annotation without text an empty text, as it is drawn", () => {
        expect(
            fieldsAPasteKeeps({ type: "domainStory:textAnnotation" }),
        ).toEqual({ text: "" });
    });

    // Strict: a field present but undefined would still become a field of the
    // pasted element record.
    it("leaves out what the copied element does not have", () => {
        expect(
            fieldsAPasteKeeps({ type: "domainStory:workObjectDocument" }),
        ).toStrictEqual({});
    });

    it("keeps no text on an element other than an annotation", () => {
        expect(
            fieldsAPasteKeeps({
                type: "domainStory:actorPerson",
                text: "stray",
            }),
        ).toEqual({});
    });

    it("hands back a snapshot that later edits of the record do not reach", () => {
        const record = {
            type: "domainStory:actorPerson",
            pickedColor: "#ff0000",
        };
        const kept = fieldsAPasteKeeps(record);

        record.pickedColor = "#0000ff";

        expect(kept).toEqual({ pickedColor: "#ff0000" });
    });
});

describe("iconAPasteNeeds", () => {
    const drawnWithArtwork = (iconName: string) => iconName === "Person";

    it("needs the icon of an actor that was drawn with its artwork", () => {
        expect(
            iconAPasteNeeds(
                { type: "domainStory:actorPerson" },
                drawnWithArtwork,
            ),
        ).toBe("Person");
    });

    it("needs the icon of a work object that was drawn with its artwork", () => {
        expect(
            iconAPasteNeeds(
                { type: "domainStory:workObjectInvoice" },
                (iconName) => iconName === "Invoice",
            ),
        ).toBe("Invoice");
    });

    it("needs nothing for an actor that was drawn without artwork", () => {
        expect(
            iconAPasteNeeds(
                { type: "domainStory:actorBoss" },
                drawnWithArtwork,
            ),
        ).toBeUndefined();
    });

    it("needs nothing for an element without an icon, even one whose suffix names an icon with artwork", () => {
        expect(
            iconAPasteNeeds(
                { type: "domainStory:groupPerson" },
                drawnWithArtwork,
            ),
        ).toBeUndefined();
        expect(
            iconAPasteNeeds({ type: "domainStory:activity" }, () => true),
        ).toBeUndefined();
    });

    it("needs nothing for a bare actor type or a record without a type", () => {
        expect(
            iconAPasteNeeds({ type: "domainStory:actor" }, () => true),
        ).toBeUndefined();
        expect(iconAPasteNeeds({}, () => true)).toBeUndefined();
    });
});

describe("pasteKeepsArtwork", () => {
    const shown = (iconName: string) =>
        ["Person", "Document"].includes(iconName);

    it("keeps the artwork when the shown story draws every needed icon", () => {
        expect(pasteKeepsArtwork(["Person", "Document"], shown)).toBe(true);
    });

    it("keeps it when nothing needs an icon", () => {
        expect(pasteKeepsArtwork([], () => false)).toBe(true);
    });

    it("loses it when the shown story draws one needed icon without artwork", () => {
        expect(pasteKeepsArtwork(["Person", "Boss"], shown)).toBe(false);
        expect(pasteKeepsArtwork(["Boss", "Person"], shown)).toBe(false);
    });
});
