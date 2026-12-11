import { describe, expect, it } from "vitest";

import { fieldsAPasteKeeps } from "../copiedElement";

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
