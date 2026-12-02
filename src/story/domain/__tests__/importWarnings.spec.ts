import { describe, expect, it } from "vitest";

import { importWarnings } from "../importWarnings";

describe("import warnings", () => {
    it("an EGN 4.0.0 story document imported without repair has no warning", () => {
        expect(importWarnings("4.0.0", [])).toEqual([]);
    });

    it("names every connection the import repair dropped", () => {
        expect(
            importWarnings("4.0.0", ["connection_1234", "connection_5678"]),
        ).toEqual([
            "Dropped the connection connection_1234: its source or target is not in the story document.",
            "Dropped the connection connection_5678: its source or target is not in the story document.",
        ]);
    });

    it.each([["3.9.0"], ["2.2.0"], ["0.3.0"]])(
        "a story document read as EGN %s is migrated to EGN 4.0.0",
        (importedVersion) => {
            expect(importWarnings(importedVersion, [])).toEqual([
                `Migrated the story document from EGN ${importedVersion} to EGN 4.0.0.`,
            ]);
        },
    );

    it("a story document the import read no version from is migrated from an unknown version", () => {
        expect(importWarnings("?", [])).toEqual([
            "Migrated the story document from an EGN file without a version to EGN 4.0.0.",
        ]);
    });

    it("reports the migration before the repairs", () => {
        expect(importWarnings("3.9.0", ["connection_1"])).toEqual([
            "Migrated the story document from EGN 3.9.0 to EGN 4.0.0.",
            "Dropped the connection connection_1: its source or target is not in the story document.",
        ]);
    });
});
