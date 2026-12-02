import { describe, expect, it } from "vitest";

import { importWarnings } from "../importWarnings";

function v4Document(version: string): unknown {
    return {
        iconSet: { name: "", actors: {}, workObjects: {} },
        domainStory: {
            businessObjects: [],
            title: "",
            description: "",
            version,
        },
    };
}

describe("import warnings", () => {
    it("an EGN 4.0.0 story document imported without repair has no warning", () => {
        expect(importWarnings(v4Document("4.0.0"), [])).toEqual([]);
    });

    it("names every connection the import repair dropped", () => {
        expect(
            importWarnings(v4Document("4.0.0"), [
                "connection_1234",
                "connection_5678",
            ]),
        ).toEqual([
            "Dropped the connection connection_1234: its source or target is not in the story document.",
            "Dropped the connection connection_5678: its source or target is not in the story document.",
        ]);
    });

    it("a v4 envelope that states another version is migrated to EGN 4.0.0", () => {
        expect(importWarnings(v4Document("3.9.0"), [])).toEqual([
            "Migrated the story document from EGN 3.9.0 to EGN 4.0.0.",
        ]);
    });

    it("a legacy story document whose elements are JSON text names the version of its trailer", () => {
        const legacy = {
            domain: '{"name":"default","actors":{},"workObjects":{}}',
            dst: '[{"type":"domainStory:actorPerson","id":"shape_1"},{"info":""},{"version":"1.5.0"}]',
        };

        expect(importWarnings(legacy, [])).toEqual([
            "Migrated the story document from EGN 1.5.0 to EGN 4.0.0.",
        ]);
    });

    it("a legacy story document whose elements are objects names the version of its trailer", () => {
        const legacy = {
            domain: { name: "default", actors: {}, workObjects: {} },
            dst: [{ info: "" }, { version: "2.2.0" }],
        };

        expect(importWarnings(legacy, [])).toEqual([
            "Migrated the story document from EGN 2.2.0 to EGN 4.0.0.",
        ]);
    });

    it("a bare element array names the version it carries", () => {
        expect(
            importWarnings(
                [
                    null,
                    { type: "domainStory:actorPerson" },
                    { version: "0.3.0" },
                ],
                [],
            ),
        ).toEqual(["Migrated the story document from EGN 0.3.0 to EGN 4.0.0."]);
    });

    it.each([
        ["JSON null", null],
        ["a bare element array", [{ type: "domainStory:actorPerson" }]],
        ["a legacy story document", { domain: {}, dst: [] }],
        [
            "a legacy story document with elements as broken JSON text",
            { domain: {}, dst: "[" },
        ],
        ["a v4 envelope", { domainStory: { businessObjects: [], version: 4 } }],
    ])(
        "%s without a version is migrated from an unknown version",
        (_label, document) => {
            expect(importWarnings(document, [])).toEqual([
                "Migrated the story document from an EGN file without a version to EGN 4.0.0.",
            ]);
        },
    );

    it("reports the migration before the repairs", () => {
        expect(importWarnings(v4Document("3.9.0"), ["connection_1"])).toEqual([
            "Migrated the story document from EGN 3.9.0 to EGN 4.0.0.",
            "Dropped the connection connection_1: its source or target is not in the story document.",
        ]);
    });
});
