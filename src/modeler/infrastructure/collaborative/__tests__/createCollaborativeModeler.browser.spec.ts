import type { CollaborativeModeler } from "@miragon/modeler-api";
import { attachedHost } from "@miragon/modeler-api/conformance";
import { afterEach, describe, expect, it } from "vitest";

import { createCollaborativeModeler } from "../createCollaborativeModeler";
import { importFixture } from "../../../../__tests__/helpers/importFixture";
import buyingACinemaTicket from "./fixtures/buying-a-cinema-ticket.egn?raw";

/**
 * Browser tier: each import draws the story on a real canvas (ADR TST-2).
 * The client mounts through its production factory into a sized host, as a
 * contract host mounts it; the conformance kit covers the contract's laws,
 * this spec what the kit cannot see: the warnings an import resolves with.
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

describe("createCollaborativeModeler", () => {
    it("declares Domain Storytelling as an editable notation of contract 2.0.0", () => {
        expect(createCollaborativeModeler().meta).toEqual({
            notation: "domain-story",
            apiVersion: "2.0.0",
            editable: true,
        });
    });

    it("imports an EGN 4.0.0 story document without warnings", async () => {
        const modeler = mountClient();

        await expect(modeler.importText(buyingACinemaTicket)).resolves.toEqual({
            warnings: [],
        });
    });

    it("warns about an activity the import dropped because its target is missing", async () => {
        const modeler = mountClient();
        const document = JSON.parse(buyingACinemaTicket);
        document.domainStory.businessObjects.push({
            id: "connection_9999",
            type: "domainStory:activity",
            name: "points nowhere",
            number: 3,
            source: "shape_1001",
            target: "shape_0000",
            waypoints: [
                { x: 0, y: 0 },
                { x: 10, y: 10 },
            ],
        });

        const result = await modeler.importText(JSON.stringify(document));

        expect(result.warnings).toEqual([
            "Dropped the connection connection_9999: its source or target is not in the story document.",
        ]);
        expect(modeler.exportText()).not.toContain("connection_9999");
    });

    it("warns that an EGN 1.5.0 story document was migrated", async () => {
        const modeler = mountClient();

        const result = await modeler.importText(
            JSON.stringify(importFixture("dst_export_version_1_5_0.json")),
        );

        expect(result.warnings).toEqual([
            "Migrated the story document from EGN 1.5.0 to EGN 4.0.0.",
        ]);
        expect(JSON.parse(modeler.exportText()).domainStory.version).toBe(
            "4.0.0",
        );
    });

    it("names no migration for an EGN 4.0.0 story under a legacy dst key", async () => {
        const modeler = mountClient();
        const { iconSet, domainStory } = JSON.parse(buyingACinemaTicket);

        const result = await modeler.importText(
            JSON.stringify({ domain: iconSet, dst: domainStory }),
        );

        expect(result.warnings).toEqual([]);
    });

    it("names the version the import read when legacy elements state two", async () => {
        const modeler = mountClient();
        const legacy = {
            domain: { name: "default", actors: {}, workObjects: {} },
            dst: [{ info: "" }, { version: "1.5.0" }, { version: "2.2.0" }],
        };

        const result = await modeler.importText(JSON.stringify(legacy));

        expect(result.warnings).toEqual([
            "Migrated the story document from EGN 2.2.0 to EGN 4.0.0.",
        ]);
    });

    // The kit's foreign-content case stops at the first missing field, so it
    // cannot hold the element-level half that already survives.
    it("keeps an element record's unknown field through import and export", async () => {
        const modeler = mountClient();
        const document = JSON.parse(buyingACinemaTicket);
        document.domainStory.businessObjects.find(
            (element: { id: string }) => element.id === "shape_1001",
        )["x-vendor-element"] = "kept";

        await modeler.importText(JSON.stringify(document));

        const exported = JSON.parse(modeler.exportText());
        expect(
            exported.domainStory.businessObjects.find(
                (element: { id: string }) => element.id === "shape_1001",
            )["x-vendor-element"],
        ).toBe("kept");
    });

    it("mounts only into an HTML element", () => {
        const modeler = createCollaborativeModeler();
        const svgHost = document.createElementNS(
            "http://www.w3.org/2000/svg",
            "svg",
        );

        expect(() => modeler.attachTo(svgHost)).toThrow(
            new TypeError(
                "The collaborative client mounts into an HTML element",
            ),
        );
    });
});
