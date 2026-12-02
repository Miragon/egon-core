import { describe, expect, it } from "vitest";

import {
    formatStoryDocumentText,
    parseStoryDocumentText,
} from "../storyDocumentText";
import type { DomainStoryDocument } from "../DomainStoryDocument";

const SMALL_DOCUMENT: DomainStoryDocument = {
    iconSet: { name: "icons", actors: {}, workObjects: {} },
    domainStory: {
        businessObjects: [],
        title: "Title",
        description: "",
        version: "4.0.0",
    },
};

describe("story document text", () => {
    it("reads the JSON value of a story document text", () => {
        expect(
            parseStoryDocumentText('{"domainStory":{"businessObjects":[]}}'),
        ).toEqual({ domainStory: { businessObjects: [] } });
    });

    it("reads a legacy bare element array as it is", () => {
        expect(parseStoryDocumentText("[]")).toEqual([]);
    });

    it.each([
        ["an empty text", ""],
        ["a cut-off object", '{"domainStory":'],
        ["a text followed by a NUL character", "{}\u0000"],
        ["text in another notation", "<?xml version='1.0'?><definitions/>"],
    ])("rejects %s as no story document", (_label, text) => {
        expect(() => parseStoryDocumentText(text)).toThrow(
            new Error("The text is not a story document: it is not JSON"),
        );
    });

    it("writes a story document as JSON with a two-space indent", () => {
        expect(formatStoryDocumentText(SMALL_DOCUMENT)).toBe(
            [
                "{",
                '  "iconSet": {',
                '    "name": "icons",',
                '    "actors": {},',
                '    "workObjects": {}',
                "  },",
                '  "domainStory": {',
                '    "businessObjects": [],',
                '    "title": "Title",',
                '    "description": "",',
                '    "version": "4.0.0"',
                "  }",
                "}",
            ].join("\n"),
        );
    });
});
