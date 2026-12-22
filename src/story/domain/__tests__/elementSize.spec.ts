import { describe, expect, it } from "vitest";

import { defaultSizeOf } from "../elementSize";

describe("defaultSizeOf", () => {
    it("a group is 300 × 200", () => {
        expect(defaultSizeOf("domainStory:group")).toEqual({
            width: 300,
            height: 200,
        });
    });

    it("a group whose element type carries a suffix is 300 × 200", () => {
        expect(defaultSizeOf("domainStory:groupX")).toEqual({
            width: 300,
            height: 200,
        });
    });

    it("an annotation is 100 × 30", () => {
        expect(defaultSizeOf("domainStory:textAnnotation")).toEqual({
            width: 100,
            height: 30,
        });
    });

    it("an annotation whose element type carries a suffix is 100 × 30", () => {
        expect(defaultSizeOf("domainStory:textAnnotationNote")).toEqual({
            width: 100,
            height: 30,
        });
    });

    it("an actor is 75 × 75", () => {
        expect(defaultSizeOf("domainStory:actorPerson")).toEqual({
            width: 75,
            height: 75,
        });
    });

    it("a work object is 75 × 75", () => {
        expect(defaultSizeOf("domainStory:workObjectDocument")).toEqual({
            width: 75,
            height: 75,
        });
    });

    it("a type no element type prefixes is 75 × 75", () => {
        expect(defaultSizeOf("group")).toEqual({ width: 75, height: 75 });
    });

    it("hands out a size no caller can change for the next one", () => {
        const size = defaultSizeOf("domainStory:group");

        expect(Object.isFrozen(size)).toBe(true);
    });
});
