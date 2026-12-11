import { afterEach, describe, expect, it } from "vitest";

import {
    createTestDiagram,
    type TestDiagram,
} from "../../../__tests__/helpers/createTestDiagram";
import { importFixture } from "../../../__tests__/helpers/importFixture";
import { aStory } from "../../../__tests__/builders/aStory";
import type { DomainStoryDocument } from "../../domain/DomainStoryDocument";
import { PointInTime } from "../../domain/scope";

/**
 * What an import accepts and repairs in the story metadata, and which
 * element ids it rejects with an error that names the cause (ADR DOC-2,
 * DOC-4).
 *
 * Browser tier (ADR TST-2): `client.import` reaches `canvas.addShape`.
 */

const ICONS = importFixture<any>("egn_export_version_4_0_0.json").iconSet;

/** Alice writes an invoice, framed as a to-be story. */
function invoicing(): any {
    return aStory()
        .titled("Invoicing")
        .described("How an invoice is paid")
        .scoped({ pointInTime: PointInTime.TO_BE })
        .actor("alice", { label: "Alice", at: { x: 100, y: 100 } })
        .workObject("invoice", { label: "Invoice", at: { x: 400, y: 100 } })
        .activity("alice", "invoice", { label: "writes", number: 1 })
        .toDocument(ICONS);
}

describe("import acceptance (browser)", () => {
    let diagram: TestDiagram | undefined;

    afterEach(() => {
        diagram?.cleanup();
        diagram = undefined;
    });

    async function importWithoutReportedRepair(
        document: unknown,
    ): Promise<any> {
        diagram = await createTestDiagram();
        const booted = diagram;
        await booted.events.none("import.repaired", () =>
            booted.client.import(document as DomainStoryDocument),
        );
        return booted.client.export();
    }

    describe("story metadata stated as null", () => {
        it("reads a null title and description as empty ones and reports no repair", async () => {
            const document = invoicing();
            document.domainStory.title = null;
            document.domainStory.description = null;

            const exported = await importWithoutReportedRepair(document);

            expect(exported.domainStory.title).toBe("");
            expect(exported.domainStory.description).toBe("");
            expect(exported.domainStory.businessObjects).toHaveLength(3);
        });

        it("reads a null scope as no scope and reports no repair", async () => {
            const document = invoicing();
            document.domainStory.scope = null;

            const exported = await importWithoutReportedRepair(document);

            expect("scope" in exported.domainStory).toBe(false);
        });

        it("reads a null scope value as no value and keeps the scope's unknown fields", async () => {
            const document = invoicing();
            document.domainStory.scope = {
                granularity: null,
                pointInTime: "to-be",
                "x-vendor-scope": "kept",
            };

            const exported = await importWithoutReportedRepair(document);

            expect(exported.domainStory.scope).toEqual({
                pointInTime: "to-be",
                "x-vendor-scope": "kept",
            });
        });
    });

    describe("a scope value the core does not know", () => {
        it("keeps it as it stands from import to export and reports no repair", async () => {
            const document = invoicing();
            document.domainStory.scope = {
                granularity: "space-level",
                pointInTime: "as-was",
                domainPurity: "hybrid",
            };

            const exported = await importWithoutReportedRepair(document);

            expect(exported.domainStory.scope).toEqual({
                granularity: "space-level",
                pointInTime: "as-was",
                domainPurity: "hybrid",
            });
        });
    });

    describe("an element id that every JavaScript object has as a property", () => {
        it.each(["toString", "__proto__", "constructor"])(
            "rejects %s with an error that names it and keeps the story shown",
            async (id) => {
                diagram = await createTestDiagram();
                diagram.client.import(invoicing());
                const shown = diagram.client.export();
                const document = JSON.parse(
                    JSON.stringify(invoicing()).replaceAll(
                        '"invoice"',
                        JSON.stringify(id),
                    ),
                );

                expect(() => diagram!.client.import(document)).toThrow(
                    `reserved element id ${JSON.stringify(id)}, a name every JavaScript object already has`,
                );
                expect(diagram.client.export()).toEqual(shown);
            },
        );
    });
});
