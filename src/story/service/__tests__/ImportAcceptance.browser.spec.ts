import { afterEach, describe, expect, it } from "vitest";

import { aRefusal } from "../../../__tests__/helpers/aRefusal";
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
 * element ids and positions it rejects with an error that names the cause
 * (ADR DOC-2, DOC-4).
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

    /**
     * Drawing hands a position to SVG as 32-bit floats, and the largest one
     * is 3.4028234663852886e38. Chromium throws for every number past it,
     * also for the next larger double, which `Math.fround` rounds down to it.
     */
    describe("an element position past the 32-bit float range", () => {
        const LARGEST_FLOAT = 3.4028234663852886e38;
        const PAST_IT = 3.402823466385289e38;

        function placed(type: string, fields: object): any {
            const document = invoicing();
            document.domainStory.businessObjects = [
                {
                    id: "far",
                    type,
                    name: "",
                    x: 100,
                    y: 100,
                    width: 200,
                    height: 100,
                    ...fields,
                },
            ];
            return document;
        }

        const ELEMENT_TYPES = [
            ["an actor", "domainStory:actorPerson"],
            ["a group", "domainStory:group"],
        ] as const;

        describe.each(ELEMENT_TYPES)("of %s", (_what, type) => {
            it.each([
                ["x", PAST_IT],
                ["x", -PAST_IT],
                ["y", PAST_IT],
                ["y", 1e308],
            ])(
                "rejects %s = %s with an error that names the field and keeps the story shown",
                async (axis, value) => {
                    diagram = await createTestDiagram();
                    diagram.client.import(invoicing());
                    const shown = diagram.client.export();

                    expect(() =>
                        diagram!.client.import(placed(type, { [axis]: value })),
                    ).toThrow(
                        aRefusal(
                            `domainStory.businessObjects[0] (element "far").${axis}: expected a number from -3.4028234663852886e+38 to 3.4028234663852886e+38`,
                        ),
                    );
                    expect(diagram.client.export()).toEqual(shown);
                },
            );

            it("imports the largest float itself, and a size past it", async () => {
                const exported = await importWithoutReportedRepair(
                    placed(type, {
                        x: LARGEST_FLOAT,
                        y: -LARGEST_FLOAT,
                        width: 1e308,
                        height: 1e308,
                    }),
                );

                expect(exported.domainStory.businessObjects[0]).toMatchObject({
                    x: LARGEST_FLOAT,
                    y: -LARGEST_FLOAT,
                    width: 1e308,
                    height: 1e308,
                });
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
