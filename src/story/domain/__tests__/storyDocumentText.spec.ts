import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { aRefusal } from "../../../__tests__/helpers/aRefusal";
import {
    formatStoryDocumentText,
    parseStoryDocumentText,
} from "../storyDocumentText";
import type { DomainStoryDocument } from "../DomainStoryDocument";
import { aStory } from "../../../__tests__/builders/aStory";
import { aNestedValue } from "../../../__tests__/builders/largeStories";
import {
    importFixture,
    type FixtureName,
} from "../../../__tests__/helpers/importFixture";

function linesEndingInNewline(...lines: string[]): string {
    return `${lines.join("\n")}\n`;
}

/** Hand-written documents may carry fields the public type does not name. */
function document(value: unknown): DomainStoryDocument {
    return value as DomainStoryDocument;
}

const EMPTY_ICON_SET = { name: "", actors: {}, workObjects: {} };

function storyOf(businessObjects: unknown[]): DomainStoryDocument {
    return document({
        iconSet: EMPTY_ICON_SET,
        domainStory: {
            businessObjects,
            title: "",
            description: "",
            version: "4.0.0",
        },
    });
}

function elementIdsInTextOrder(written: string): string[] {
    return [...written.matchAll(/^ {8}"id": "(.*)",?$/gmu)].map(
        ([, id]) => JSON.parse(`"${id}"`) as string,
    );
}

/**
 * The SHA-256 of each fixture's canonical text, recorded from the recursive
 * writer before the iterative one replaced it: the bytes may not change
 * (ADR DOC-5).
 */
const RECORDED_TEXT_DIGESTS: Readonly<Record<FixtureName, string>> = {
    "dst_export_version_1_0_0.json":
        "d345447309380f62b9b5fdb3cc93d7d37637aa3b6a429168131d6ac1de6d045f",
    "dst_export_version_1_1_0.json":
        "54a86d264135571c9564526e2291262d2a9b1c87310cdddbc1979e1e6398c678",
    "dst_export_version_1_2_0.json":
        "bd6de9d6c754195611265a6df42e13a3c17780c66e95cf3ea41267e04326542f",
    "dst_export_version_1_3_0.json":
        "b9c5569953c311db3459d911d586e40a8b4a048306c29b011a5d09f8e6475cca",
    "dst_export_version_1_4_0.json":
        "6b7d81ebc1eb6b5479cff853a5d21ccd843f823b30386af907ed1cb63cb25f0b",
    "dst_export_version_1_5_0.json":
        "1a9051f544ab4dd700e277089b0c021747398e1d427b3e1d64ed78beff5c92d6",
    "dst_export_version_2_2_0.json":
        "34d87d770c22d289769a741cbb31daa203115892bdb366c7fd530e964395217e",
    "egn_export_version_4_0_0.json":
        "e3eb08b1af0f3e8d471001fb53caace37e9add761ce35f7a3aaa874e57e7f2d6",
    "egn_cinema_story.egn.json":
        "46c96353f5f12ee4ec693adeafebc5c3097aec95083d383e739d106d9dc551bb",
    "egonio_annotations_and_nested_groups.egn":
        "40d3b723634346d41cd34f0cb771bfa1618d247e7ae571beac11b3a516232824",
    "egonio_parallel_activities_without_scope.egn":
        "634846f8afa229b6a1ae8fb9231e19e0d75c82f92614d3d4f4bcecb6a0efb656",
    "egonio_uploaded_icons.egn":
        "5a10f13006f17dd7235b757614a2e08461d56a3464b6488bde3b19a0d5a1a48a",
};

/** The canonical texts of the conformance kit and of the text merge. */
const CANONICAL_TEXT_FOLDER = resolve(
    __dirname,
    "../../../modeler/infrastructure/collaborative/__tests__/fixtures",
);

function canonicalTextFiles(): string[] {
    return readdirSync(CANONICAL_TEXT_FOLDER, { recursive: true })
        .map(String)
        .filter((file) => file.endsWith(".egn"))
        .sort();
}

/**
 * The canonical text of `{ "deep": aNestedValue(levels) }`, line by line,
 * from the layout of JSON with a two-space indent.
 */
function textOfDeepField(levels: number): string {
    const opening = ["{", '  "deep": {'];
    const closing = ["}", ""];
    for (let level = 2; level <= levels; level++) {
        opening.push(`${"  ".repeat(level)}"a": {`);
    }
    opening[opening.length - 1] = opening[opening.length - 1] + "}";
    for (let level = 1; level < levels; level++) {
        closing.unshift(`${"  ".repeat(level)}}`);
    }
    return [...opening, ...closing].join("\n");
}

describe("story document text", () => {
    describe("reading", () => {
        it("reads the JSON value of a story document text", () => {
            expect(
                parseStoryDocumentText(
                    '{"domainStory":{"businessObjects":[]}}',
                ),
            ).toEqual({ domainStory: { businessObjects: [] } });
        });

        it("reads a legacy bare element array as it is", () => {
            expect(parseStoryDocumentText("[]")).toEqual([]);
        });

        it.each([
            ["an empty text", ""],
            ["a text of white space", " \n\t"],
            ["a cut-off object", '{"domainStory":'],
            ["a text followed by a NUL character", "{}\u0000"],
            ["text in another notation", "<?xml version='1.0'?><definitions/>"],
        ])("rejects %s as no story document", (_label, input) => {
            expect(() => parseStoryDocumentText(input)).toThrow(
                aRefusal("The text is not a story document: it is not JSON"),
            );
        });
    });

    describe("writing the canonical text (ADR DOC-5)", () => {
        it("writes an empty story as JSON with a two-space indent and one trailing newline", () => {
            expect(formatStoryDocumentText(storyOf([]))).toBe(
                linesEndingInNewline(
                    "{",
                    '  "iconSet": {',
                    '    "name": "",',
                    '    "actors": {},',
                    '    "workObjects": {}',
                    "  },",
                    '  "domainStory": {',
                    '    "businessObjects": [],',
                    '    "title": "",',
                    '    "description": "",',
                    '    "version": "4.0.0"',
                    "  }",
                    "}",
                ),
            );
        });

        it("writes the envelope, the domain story, the scope and the icon set with their known fields in a fixed order", () => {
            const story = aStory()
                .titled("Filing an invoice")
                .described("A clerk files an invoice.")
                .toDocument({ name: "office" });
            const reordered = document({
                domainStory: {
                    ...story.domainStory,
                    scope: {
                        domainPurity: "pure",
                        pointInTime: "as-is",
                        granularity: "fine-grained",
                    },
                },
                iconSet: { workObjects: {}, actors: {}, name: "office" },
            });

            expect(formatStoryDocumentText(reordered)).toBe(
                linesEndingInNewline(
                    "{",
                    '  "iconSet": {',
                    '    "name": "office",',
                    '    "actors": {},',
                    '    "workObjects": {}',
                    "  },",
                    '  "domainStory": {',
                    '    "businessObjects": [],',
                    '    "title": "Filing an invoice",',
                    '    "description": "A clerk files an invoice.",',
                    '    "version": "4.0.0",',
                    '    "scope": {',
                    '      "granularity": "fine-grained",',
                    '      "pointInTime": "as-is",',
                    '      "domainPurity": "pure"',
                    "    }",
                    "  }",
                    "}",
                ),
            );
        });

        it("writes the known fields of an element and of its waypoints in a fixed order, whatever order the record has", () => {
            const activity = {
                waypoints: [
                    { original: { y: 2, x: 1 }, y: 20, x: 10 },
                    { y: 40, x: 30 },
                ],
                parent: "shape_group",
                pickedColor: "#ff0000",
                height: 4,
                width: 3,
                y: 2,
                x: 1,
                target: "shape_b",
                source: "shape_a",
                multipleNumberAllowed: false,
                number: 1,
                text: "a note",
                name: "files",
                type: "domainStory:activity",
                id: "connection_1",
            };

            expect(formatStoryDocumentText(storyOf([activity]))).toContain(
                [
                    "      {",
                    '        "id": "connection_1",',
                    '        "type": "domainStory:activity",',
                    '        "name": "files",',
                    '        "text": "a note",',
                    '        "number": 1,',
                    '        "multipleNumberAllowed": false,',
                    '        "source": "shape_a",',
                    '        "target": "shape_b",',
                    '        "waypoints": [',
                    "          {",
                    '            "x": 10,',
                    '            "y": 20,',
                    '            "original": {',
                    '              "x": 1,',
                    '              "y": 2',
                    "            }",
                    "          },",
                    "          {",
                    '            "x": 30,',
                    '            "y": 40',
                    "          }",
                    "        ],",
                    '        "x": 1,',
                    '        "y": 2,',
                    '        "width": 3,',
                    '        "height": 4,',
                    '        "pickedColor": "#ff0000",',
                    '        "parent": "shape_group"',
                    "      }",
                ].join("\n"),
            );
        });

        it("writes an activity that carries no sequence number with a null number", () => {
            expect(
                formatStoryDocumentText(
                    storyOf([{ id: "connection_1", number: null }]),
                ),
            ).toContain('"number": null');
        });

        it("sorts the elements by the code point order of their ids", () => {
            const ids = [
                "shape_\u{1F600}",
                "shape_ä",
                "shape_z",
                "shape_�",
                "shape_a",
                "shape_B",
                "connection_9",
                "shape_10",
                "shape_9",
            ];

            expect(
                elementIdsInTextOrder(
                    formatStoryDocumentText(storyOf(ids.map((id) => ({ id })))),
                ),
            ).toEqual([
                "connection_9",
                "shape_10",
                "shape_9",
                "shape_B",
                "shape_a",
                "shape_z",
                "shape_ä",
                "shape_�",
                "shape_\u{1F600}",
            ]);
        });

        it("writes the unknown fields of every level after the known ones, in code point order", () => {
            // JavaScript lists integer-like keys first and in numeric order,
            // so "9" before "10" here, and "10" before "9" in the text.
            const unknown = () => ({
                "\u{1F600}": 6,
                alpha: 3,
                "9": 1,
                ä: 4,
                Zeta: 2,
                "10": 0,
                "�": 5,
            });
            const unknownLines = (indent: string, last: boolean) => [
                `${indent}"10": 0,`,
                `${indent}"9": 1,`,
                `${indent}"Zeta": 2,`,
                `${indent}"alpha": 3,`,
                `${indent}"ä": 4,`,
                `${indent}"�": 5,`,
                `${indent}"\u{1F600}": 6${last ? "" : ","}`,
            ];

            const written = formatStoryDocumentText(
                document({
                    ...unknown(),
                    iconSet: { ...unknown(), ...EMPTY_ICON_SET },
                    domainStory: {
                        ...unknown(),
                        businessObjects: [
                            {
                                ...unknown(),
                                id: "connection_1",
                                waypoints: [
                                    {
                                        ...unknown(),
                                        original: { ...unknown(), x: 1, y: 2 },
                                        x: 3,
                                        y: 4,
                                    },
                                ],
                            },
                        ],
                        title: "",
                        description: "",
                        version: "4.0.0",
                        scope: { ...unknown(), granularity: "coarse-grained" },
                    },
                }),
            );

            expect(written).toBe(
                linesEndingInNewline(
                    "{",
                    '  "iconSet": {',
                    '    "name": "",',
                    '    "actors": {},',
                    '    "workObjects": {},',
                    ...unknownLines("    ", true),
                    "  },",
                    '  "domainStory": {',
                    '    "businessObjects": [',
                    "      {",
                    '        "id": "connection_1",',
                    '        "waypoints": [',
                    "          {",
                    '            "x": 3,',
                    '            "y": 4,',
                    '            "original": {',
                    '              "x": 1,',
                    '              "y": 2,',
                    ...unknownLines("              ", true),
                    "            },",
                    ...unknownLines("            ", true),
                    "          }",
                    "        ],",
                    ...unknownLines("        ", true),
                    "      }",
                    "    ],",
                    '    "title": "",',
                    '    "description": "",',
                    '    "version": "4.0.0",',
                    '    "scope": {',
                    '      "granularity": "coarse-grained",',
                    ...unknownLines("      ", true),
                    "    },",
                    ...unknownLines("    ", true),
                    "  },",
                    ...unknownLines("  ", true),
                    "}",
                ),
            );
        });

        it("sorts the keys inside the value of an unknown field at every depth and keeps the order of its lists", () => {
            const written = formatStoryDocumentText(
                document({
                    iconSet: EMPTY_ICON_SET,
                    domainStory: {
                        businessObjects: [],
                        title: "",
                        description: "",
                        version: "4.0.0",
                        "x-review": {
                            reviewers: [{ role: "owner", name: "Ada" }, 3, []],
                            approved: true,
                            notes: {},
                        },
                    },
                }),
            );

            expect(written).toContain(
                [
                    '    "x-review": {',
                    '      "approved": true,',
                    '      "notes": {},',
                    '      "reviewers": [',
                    "        {",
                    '          "name": "Ada",',
                    '          "role": "owner"',
                    "        },",
                    "        3,",
                    "        []",
                    "      ]",
                    "    }",
                ].join("\n"),
            );
        });

        it("keeps the palette order of the actor and the work object icons", () => {
            const written = formatStoryDocumentText(
                document({
                    iconSet: {
                        name: "office",
                        actors: { Zebra: "<svg/>", Ant: "<svg/>" },
                        workObjects: { Pen: "<svg/>", Folder: "<svg/>" },
                    },
                    domainStory: storyOf([]).domainStory,
                }),
            );

            expect(written).toContain(
                [
                    '    "actors": {',
                    '      "Zebra": "<svg/>",',
                    '      "Ant": "<svg/>"',
                    "    },",
                    '    "workObjects": {',
                    '      "Pen": "<svg/>",',
                    '      "Folder": "<svg/>"',
                    "    }",
                ].join("\n"),
            );
        });

        it("writes non-ASCII labels and ids as they are", () => {
            const written = formatStoryDocumentText(
                storyOf([{ id: "shape_ä\u{1F600}", name: "Kündigung 📄" }]),
            );

            expect(written).toContain('"id": "shape_ä\u{1F600}"');
            expect(written).toContain('"name": "Kündigung 📄"');
        });

        it("leaves out a field without a value", () => {
            const written = formatStoryDocumentText(
                document({
                    iconSet: EMPTY_ICON_SET,
                    domainStory: {
                        ...storyOf([]).domainStory,
                        scope: undefined,
                    },
                }),
            );

            expect(written).not.toContain("scope");
        });

        it("writes unknown fields named like members of every object as plain values", () => {
            const element = parseStoryDocumentText(
                '{"id":"shape_1","constructor":"kept","__proto__":{"b":1,"a":2}}',
            );

            expect(formatStoryDocumentText(storyOf([element]))).toContain(
                [
                    "      {",
                    '        "id": "shape_1",',
                    '        "__proto__": {',
                    '          "a": 2,',
                    '          "b": 1',
                    "        },",
                    '        "constructor": "kept"',
                    "      }",
                ].join("\n"),
            );
        });

        it("writes a list item without a value as null", () => {
            expect(
                formatStoryDocumentText(
                    storyOf([{ id: "shape_1", "x-marks": [undefined, 1] }]),
                ),
            ).toContain(
                [
                    '        "x-marks": [',
                    "          null,",
                    "          1",
                    "        ]",
                ].join("\n"),
            );
        });

        it("writes an element whose id is missing or no text before every element with an id", () => {
            const written = formatStoryDocumentText(
                storyOf([{ id: "0" }, { name: "no id" }, { id: 7 }]),
            );

            expect(
                (
                    JSON.parse(written) as {
                        domainStory: { businessObjects: unknown[] };
                    }
                ).domainStory.businessObjects,
            ).toEqual([{ name: "no id" }, { id: 7 }, { id: "0" }]);
        });

        it("writes a known field that holds no record or list where one belongs as its plain value", () => {
            const written = formatStoryDocumentText(
                document({
                    iconSet: { name: "", actors: [], workObjects: "none" },
                    domainStory: {
                        businessObjects: [
                            "a stray value",
                            { id: "connection_1", waypoints: { x: 1 } },
                            { id: "connection_2", waypoints: ["a point"] },
                        ],
                        title: "",
                        description: "",
                        version: "4.0.0",
                        scope: "pure",
                    },
                }),
            );

            expect(written).toBe(
                linesEndingInNewline(
                    "{",
                    '  "iconSet": {',
                    '    "name": "",',
                    '    "actors": [],',
                    '    "workObjects": "none"',
                    "  },",
                    '  "domainStory": {',
                    '    "businessObjects": [',
                    '      "a stray value",',
                    "      {",
                    '        "id": "connection_1",',
                    '        "waypoints": {',
                    '          "x": 1',
                    "        }",
                    "      },",
                    "      {",
                    '        "id": "connection_2",',
                    '        "waypoints": [',
                    '          "a point"',
                    "        ]",
                    "      }",
                    "    ],",
                    '    "title": "",',
                    '    "description": "",',
                    '    "version": "4.0.0",',
                    '    "scope": "pure"',
                    "  }",
                    "}",
                ),
            );
        });

        it("writes elements in a value that is no list as that value", () => {
            expect(
                formatStoryDocumentText(
                    document({
                        iconSet: EMPTY_ICON_SET,
                        domainStory: { businessObjects: { b: 1, a: 2 } },
                    }),
                ),
            ).toContain(
                [
                    '    "businessObjects": {',
                    '      "a": 2,',
                    '      "b": 1',
                    "    }",
                ].join("\n"),
            );
        });

        // Five times the depth an import accepts, and past where a writer
        // that recursed once per level overflowed. The indent makes the text
        // grow with the square of the depth, so 20,000 levels would outgrow
        // the longest string an engine holds.
        it("writes a 5,000-deep unknown field", () => {
            expect(
                formatStoryDocumentText(document({ deep: aNestedValue(5000) })),
            ).toBe(textOfDeepField(5000));
        });

        it.each(Object.keys(RECORDED_TEXT_DIGESTS) as FixtureName[])(
            "writes %s with the bytes it had",
            (name) => {
                const written = formatStoryDocumentText(
                    importFixture<DomainStoryDocument>(name),
                );

                expect(createHash("sha256").update(written).digest("hex")).toBe(
                    RECORDED_TEXT_DIGESTS[name],
                );
            },
        );

        it("finds the canonical texts of the conformance kit and of the text merge", () => {
            expect(canonicalTextFiles()).toHaveLength(41);
        });

        it.each(canonicalTextFiles())(
            "writes the canonical text %s again byte for byte",
            (file) => {
                const text = readFileSync(
                    join(CANONICAL_TEXT_FOLDER, file),
                    "utf8",
                );

                expect(
                    formatStoryDocumentText(
                        parseStoryDocumentText(text) as DomainStoryDocument,
                    ),
                ).toBe(text);
            },
        );

        it("writes the same text again for the story document read from its text", () => {
            const written = formatStoryDocumentText(
                document({
                    "x-envelope": { "2": "b", "1": "a", z: [{ b: 1, a: 2 }] },
                    iconSet: {
                        name: "office",
                        actors: { Zebra: "<svg/>", Ant: "<svg/>" },
                        workObjects: {},
                        "\u{1F600}": true,
                    },
                    domainStory: {
                        businessObjects: [
                            { id: "shape_ä", name: "Ä", "10": 1, "9": 2 },
                            {
                                id: "connection_\u{1F600}",
                                waypoints: [{ x: 1, y: 2, w: { b: 1, a: 0 } }],
                            },
                        ],
                        version: "4.0.0",
                        title: "Title",
                        description: "",
                    },
                }),
            );

            expect(
                formatStoryDocumentText(
                    parseStoryDocumentText(written) as DomainStoryDocument,
                ),
            ).toBe(written);
        });
    });
});
