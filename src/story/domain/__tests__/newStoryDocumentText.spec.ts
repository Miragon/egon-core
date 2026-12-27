import { describe, expect, it } from "vitest";

import { starterIcons } from "../../../iconSet/domain/starterIcons";
import type { DomainStoryDocument } from "../DomainStoryDocument";
import { newStoryDocumentText } from "../newStoryDocumentText";
import { assertImportable } from "../storyDocumentPreparation";
import { formatStoryDocumentText } from "../storyDocumentText";

function parsed(text: string): DomainStoryDocument {
    return JSON.parse(text) as DomainStoryDocument;
}

const PERSON = "<svg>person</svg>";

describe("the text of a new story document", () => {
    it("holds a story without elements under the title, with the given icon set", () => {
        expect(
            newStoryDocumentText("Filing an invoice", {
                name: "Office",
                actors: { Clerk: PERSON },
                workObjects: {},
            }),
        ).toBe(
            [
                "{",
                '  "iconSet": {',
                '    "name": "Office",',
                '    "actors": {',
                '      "Clerk": "<svg>person</svg>"',
                "    },",
                '    "workObjects": {}',
                "  },",
                '  "domainStory": {',
                '    "businessObjects": [],',
                '    "title": "Filing an invoice",',
                '    "description": "",',
                '    "version": "4.0.0"',
                "  }",
                "}",
                "",
            ].join("\n"),
        );
    });

    it.each([
        ["an empty title", ""],
        ["a plain title", "Buying a cinema ticket"],
        ["a title with quotes", 'The "quick" order, C:\\stories'],
        ["a title with non-ASCII letters", "Käufe im Büro für 5 €, 映画 🎬"],
        ["a title over two lines", " Buying\n\ta ticket "],
    ])("is canonical and keeps %s as given", (_what, title) => {
        const text = newStoryDocumentText(title);

        expect(formatStoryDocumentText(parsed(text))).toBe(text);
        expect(parsed(text).domainStory.title).toBe(title);
        expect(() => assertImportable(parsed(text))).not.toThrow();
    });

    it("has an empty title and the starter icons unless told otherwise", () => {
        const { iconSet, domainStory } = parsed(newStoryDocumentText());

        expect(domainStory.title).toBe("");
        expect(iconSet).toEqual(starterIcons);
    });

    it("writes an icon set without a name or a category as the import reads it", () => {
        expect(
            parsed(newStoryDocumentText("", { workObjects: { Form: PERSON } }))
                .iconSet,
        ).toEqual({ name: "", actors: {}, workObjects: { Form: PERSON } });
        expect(
            parsed(newStoryDocumentText("", { actors: { Clerk: PERSON } }))
                .iconSet,
        ).toEqual({ name: "", actors: { Clerk: PERSON }, workObjects: {} });
    });

    it("leaves out the name of an icon set without icons, as an export does", () => {
        expect(
            parsed(newStoryDocumentText("", { name: "Empty" })).iconSet,
        ).toEqual({ name: "", actors: {}, workObjects: {} });
    });

    it("takes nothing but the icon set from what it is given", () => {
        const withMore = {
            name: "Office",
            actors: { Clerk: PERSON },
            workObjects: {},
            origin: "a file",
        };

        expect(
            Object.keys(parsed(newStoryDocumentText("", withMore)).iconSet),
        ).toEqual(["name", "actors", "workObjects"]);
    });
});
