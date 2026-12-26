import type { CollaborativeModeler } from "@miragon/modeler-api";
import { attachedHost } from "@miragon/modeler-api/conformance";
import { afterEach, describe, expect, it } from "vitest";

import { createCollaborativeModeler } from "../createCollaborativeModeler";
import {
    importFixture,
    type FixtureName,
} from "../../../../__tests__/helpers/importFixture";
import { aNestedValue } from "../../../../__tests__/builders/largeStories";
import egonIoStoryText from "../../../../__tests__/fixtures/egn_export_version_4_0_0.json?raw";
import filingAnInvoice from "./fixtures/filing-an-invoice.egn?raw";

/**
 * Browser tier: each import draws the story on a real canvas (ADR TST-2).
 * Law L2 of the collaborative-modeler contract through the production
 * factory: the exported text is canonical (ADR DOC-5), so importing it and
 * exporting again returns the same bytes, for every EGN version the core
 * reads (ADR DOC-1).
 */

const mounted: { modeler: CollaborativeModeler; host: HTMLElement }[] = [];

function mountClient(): CollaborativeModeler {
    const modeler = createCollaborativeModeler();
    const host = attachedHost();
    modeler.attachTo(host);
    mounted.push({ modeler, host });
    return modeler;
}

afterEach(() => {
    mounted.splice(0).forEach(({ modeler, host }) => {
        modeler.destroy();
        host.parentElement?.remove();
    });
});

async function exportAfterImport(
    modeler: CollaborativeModeler,
    text: string,
): Promise<string> {
    await modeler.importText(text);
    return modeler.exportText();
}

function elementIdsOf(text: string): string[] {
    return (
        JSON.parse(text) as {
            domainStory: { businessObjects: { id: string }[] };
        }
    ).domainStory.businessObjects.map(({ id }) => id);
}

// Their key order is the palette's, which the text keeps (ADR ICO-3).
const PALETTE_DICTIONARIES = ["actors", "workObjects"];
// Legacy formats carry these levels as JSON text inside the envelope.
const LEVELS_WRITTEN_AS_TEXT = ["domain", "dst"];

function withKeysReversed(value: unknown, fieldName = ""): unknown {
    if (
        typeof value === "string" &&
        LEVELS_WRITTEN_AS_TEXT.includes(fieldName)
    ) {
        return JSON.stringify(withKeysReversed(JSON.parse(value)));
    }
    if (Array.isArray(value))
        return value.map((item) => withKeysReversed(item));
    if (typeof value !== "object" || value === null) return value;
    const names = Object.keys(value);
    const orderedNames = PALETTE_DICTIONARIES.includes(fieldName)
        ? names
        : names.reverse();
    return Object.fromEntries(
        orderedNames.map((name) => [
            name,
            withKeysReversed((value as Record<string, unknown>)[name], name),
        ]),
    );
}

const FIXTURES: readonly FixtureName[] = [
    "dst_export_version_1_0_0.json",
    "dst_export_version_1_1_0.json",
    "dst_export_version_1_2_0.json",
    "dst_export_version_1_3_0.json",
    "dst_export_version_1_4_0.json",
    "dst_export_version_1_5_0.json",
    "dst_export_version_2_2_0.json",
    "egn_export_version_4_0_0.json",
    "egn_cinema_story.egn.json",
];

describe("the canonical text of the collaborative client", () => {
    it.each(FIXTURES)(
        "exports %s as a text that imports and exports to the same bytes",
        async (fixture) => {
            const modeler = mountClient();
            const canonical = await exportAfterImport(
                modeler,
                JSON.stringify(importFixture(fixture)),
            );

            expect(canonical.endsWith("}\n")).toBe(true);
            expect(await exportAfterImport(modeler, canonical)).toBe(canonical);
        },
    );

    it.each(FIXTURES)(
        "exports %s with its keys reversed at every level as the same bytes",
        async (fixture) => {
            const modeler = mountClient();
            const canonical = await exportAfterImport(
                modeler,
                JSON.stringify(importFixture(fixture)),
            );

            const fromReversedKeys = await exportAfterImport(
                modeler,
                JSON.stringify(withKeysReversed(importFixture(fixture))),
            );

            expect(fromReversedKeys).toBe(canonical);
        },
    );

    it("gives a story document from egon.io new bytes once and keeps them afterwards", async () => {
        const modeler = mountClient();

        const firstExport = await exportAfterImport(modeler, egonIoStoryText);
        const secondExport = await exportAfterImport(modeler, firstExport);

        expect(firstExport).not.toBe(egonIoStoryText);
        expect(secondExport).toBe(firstExport);
        // egon.io writes an element's type and label before its id.
        expect(firstExport).toContain(
            [
                "      {",
                '        "id": "connection_5930",',
                '        "type": "domainStory:activity",',
            ].join("\n"),
        );
    });

    it("reorders the elements of a story document from egon.io once where its locale order differs from the code point order", async () => {
        const iconSet = JSON.parse(filingAnInvoice).iconSet;
        // egon.io sorts with localeCompare(), which puts "a" before "B".
        const egonIoText = JSON.stringify(
            {
                iconSet,
                domainStory: {
                    businessObjects: [
                        {
                            type: "domainStory:activity",
                            name: "files",
                            id: "connection_c",
                            number: 1,
                            waypoints: [
                                { x: 275, y: 188 },
                                { x: 450, y: 188 },
                            ],
                            source: "shape_a1",
                            target: "shape_B1",
                        },
                        {
                            type: "domainStory:actorPerson",
                            name: "Clerk",
                            id: "shape_a1",
                            x: 200,
                            y: 150,
                        },
                        {
                            type: "domainStory:workObjectDocument",
                            name: "Invoice",
                            id: "shape_B1",
                            x: 450,
                            y: 150,
                        },
                    ],
                    description: "",
                    version: "4.0.0",
                    title: "Filing an invoice",
                },
            },
            null,
            2,
        );
        const modeler = mountClient();

        const firstExport = await exportAfterImport(modeler, egonIoText);
        const secondExport = await exportAfterImport(modeler, firstExport);

        expect(elementIdsOf(egonIoText)).toEqual([
            "connection_c",
            "shape_a1",
            "shape_B1",
        ]);
        expect(elementIdsOf(firstExport)).toEqual([
            "connection_c",
            "shape_B1",
            "shape_a1",
        ]);
        expect(secondExport).toBe(firstExport);
    });

    it("writes the unknown fields of every level after the known ones, in code point order", async () => {
        const document = JSON.parse(filingAnInvoice);
        const activity = document.domainStory.businessObjects[0];
        const reordered = {
            "x-vendor": { b: 2, a: 1 },
            "10": "envelope",
            domainStory: {
                "x-vendor": "story",
                ...document.domainStory,
                businessObjects: [
                    document.domainStory.businessObjects[2],
                    {
                        "x-vendor": "element",
                        ...activity,
                        waypoints: [
                            { "x-vendor": "point", y: 188, x: 275 },
                            activity.waypoints[1],
                        ],
                        Zeta: "element",
                    },
                    document.domainStory.businessObjects[1],
                ],
                scope: {
                    "x-vendor": "scope",
                    domainPurity: "digitalized",
                    granularity: "coarse-grained",
                    pointInTime: "to-be",
                },
            },
            iconSet: { ...document.iconSet, "x-vendor": "icons" },
        };
        const modeler = mountClient();

        const exported = await exportAfterImport(
            modeler,
            JSON.stringify(reordered),
        );

        expect(exported).toBe(
            [
                "{",
                '  "iconSet": {',
                '    "name": "conformance",',
                '    "actors": {',
                `      "Person": ${JSON.stringify(document.iconSet.actors.Person)}`,
                "    },",
                '    "workObjects": {',
                `      "Document": ${JSON.stringify(document.iconSet.workObjects.Document)}`,
                "    },",
                '    "x-vendor": "icons"',
                "  },",
                '  "domainStory": {',
                '    "businessObjects": [',
                "      {",
                '        "id": "connection_4001",',
                '        "type": "domainStory:activity",',
                '        "name": "files",',
                '        "number": 1,',
                '        "source": "shape_3001",',
                '        "target": "shape_3002",',
                '        "waypoints": [',
                "          {",
                '            "x": 275,',
                '            "y": 188,',
                '            "x-vendor": "point"',
                "          },",
                "          {",
                '            "x": 450,',
                '            "y": 188',
                "          }",
                "        ],",
                '        "Zeta": "element",',
                '        "x-vendor": "element"',
                "      },",
                "      {",
                '        "id": "shape_3001",',
                '        "type": "domainStory:actorPerson",',
                '        "name": "Clerk",',
                '        "x": 200,',
                '        "y": 150',
                "      },",
                "      {",
                '        "id": "shape_3002",',
                '        "type": "domainStory:workObjectDocument",',
                '        "name": "Invoice",',
                '        "x": 450,',
                '        "y": 150',
                "      }",
                "    ],",
                '    "title": "Filing an invoice",',
                '    "description": "",',
                '    "version": "4.0.0",',
                '    "scope": {',
                '      "granularity": "coarse-grained",',
                '      "pointInTime": "to-be",',
                '      "domainPurity": "digitalized",',
                '      "x-vendor": "scope"',
                "    },",
                '    "x-vendor": "story"',
                "  },",
                '  "10": "envelope",',
                '  "x-vendor": {',
                '    "a": 1,',
                '    "b": 2',
                "  }",
                "}",
                "",
            ].join("\n"),
        );
    });
});

/**
 * A legacy format holds an element record one or two levels higher than the
 * EGN 4 text an export writes, so the import counts the levels of that text
 * (ADR DOC-4). There the record lies at level 4 and its `notes` start at
 * level 5, so 996 levels of notes reach the bound of 1,000.
 */
describe("the client's own export of a story document at the nesting bound", () => {
    const alice = (notesLevels: number) => ({
        id: "shape_1",
        type: "domainStory:actorPerson",
        name: "Alice",
        x: 100,
        y: 100,
        notes: aNestedValue(notesLevels),
    });
    const iconSet = (extra: object = {}) => ({
        name: "",
        actors: {},
        workObjects: {},
        ...extra,
    });

    const ELEMENT_FORMATS: readonly (readonly [
        string,
        (levels: number) => unknown,
    ])[] = [
        ["a bare element array", (n) => [alice(n), { version: "1.0.0" }]],
        ["a legacy dst array", (n) => ({ domain: iconSet(), dst: [alice(n)] })],
        [
            "a legacy dst array written as JSON text",
            (n) => ({ dst: JSON.stringify([alice(n), { version: "1.5.0" }]) }),
        ],
        [
            "an EGN 4 document",
            (n) => ({
                iconSet: iconSet(),
                domainStory: { businessObjects: [alice(n)], version: "4.0.0" },
            }),
        ],
    ];

    it.each([
        ...ELEMENT_FORMATS.map(
            ([format, write]) =>
                [
                    `an unknown field of an element in ${format}`,
                    write(996),
                ] as const,
        ),
        [
            "an unknown field of a legacy envelope",
            { dst: [alice(1)], origin: aNestedValue(999) },
        ],
        [
            "an unknown field of a legacy icon set",
            { domain: iconSet({ extra: aNestedValue(998) }), dst: [alice(1)] },
        ],
        [
            "an unknown field of a legacy icon set written as JSON text",
            {
                domain: JSON.stringify(iconSet({ extra: aNestedValue(998) })),
                dst: "[]",
            },
        ],
    ] as const)("imports again: %s", async (_what, document) => {
        const modeler = mountClient();
        const exported = await exportAfterImport(
            modeler,
            JSON.stringify(document),
        );

        expect(await exportAfterImport(modeler, exported)).toBe(exported);
    });

    it.each(ELEMENT_FORMATS)(
        "would lie past the bound, so the import refuses %s one level deeper",
        async (_format, write) => {
            const modeler = mountClient();

            await expect(
                modeler.importText(JSON.stringify(write(997))),
            ).rejects.toThrow("a value nested more than 1000 levels deep");
        },
    );
});
