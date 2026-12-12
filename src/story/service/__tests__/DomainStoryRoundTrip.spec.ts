import { describe, expect, it } from "vitest";
import { prepareStoryDocument } from "../../domain/storyDocumentPreparation";
import { importFixture } from "../../../__tests__/helpers/importFixture";
import { DomainStoryExportService } from "../DomainStoryExportService";
import { DomainStoryPropertiesService } from "../../../modeler/service/DomainStoryPropertiesService";
import { IconDictionaryService } from "../../../iconSet/service/IconDictionaryService";
import { IconSetImportExportService } from "../../../iconSet/service/IconSetImportExportService";
import { IconStyleSheetPort } from "../../../iconSet/domain/ports/IconStyleSheetPort";
import type { ElementRegistryService } from "../../../modeler/service/ElementRegistryService";
import type { StoryGraphPort } from "../../domain/ports/StoryGraphPort";
import { passThroughIconSanitizer } from "../../../__tests__/helpers/passThroughIconSanitizer";

// This proves metadata survival, not CSS injection.
const noopStyleSheet: IconStyleSheetPort = {
    addIconStyle() {},
    clearIconStyles() {},
};

// The export keeps every icon of the icon set whether or not an element uses it.
const noUsedIcons: StoryGraphPort = {
    storyGraph: () => ({ backgroundId: "root", elements: [] }),
};

/**
 * Drives the real icon and properties services on both sides and stubs only the
 * element registry and the story graph (they need a live canvas), so metadata
 * must actually survive.
 */
describe("v4.0.0 open→save round-trip", () => {
    it("preserves title/description/scope and the icon-set name, converges on 4.0.0, and emits no trailer", () => {
        const fixture = importFixture<any>("egn_export_version_4_0_0.json");
        const { iconSet, metadata, elements, connections } =
            prepareStoryDocument(fixture, () => new Set());
        const records = [...elements, ...connections].map(
            ({ record }) => record,
        );

        // --- import side: load the icon set and remember the metadata ---
        const iconDictionaryService = new IconDictionaryService(
            noopStyleSheet,
            passThroughIconSanitizer,
        );
        const iconService = new IconSetImportExportService(
            iconDictionaryService,
        );
        iconService.loadConfiguration(
            iconService.createIconSetConfiguration(iconSet),
        );

        const properties = new DomainStoryPropertiesService();
        properties.setProperties(
            metadata.title,
            metadata.description,
            metadata.scope,
            metadata.version,
        );

        // --- export side ---
        const registry = {
            createObjectListForDSTDownload: () =>
                records.map((businessObject) => ({
                    businessObject,
                })),
        } as unknown as ElementRegistryService;

        const result = new DomainStoryExportService(
            noUsedIcons,
            registry,
            iconService,
            properties,
        ).createDocument() as any;

        expect(Object.keys(result)).toEqual(["iconSet", "domainStory"]);
        expect(result.iconSet.name).toBe("default");
        expect(Object.keys(result.iconSet.actors)).toHaveLength(3);
        expect(Object.keys(result.iconSet.workObjects)).toHaveLength(6);

        expect(result.domainStory.version).toBe("4.0.0");
        expect(result.domainStory.title).toBe(fixture.domainStory.title);
        expect(result.domainStory.description).toBe(
            fixture.domainStory.description,
        );
        expect(result.domainStory.scope).toEqual(fixture.domainStory.scope);

        expect(result.domainStory.businessObjects).toHaveLength(13);
        const ids = result.domainStory.businessObjects.map((bo: any) => bo.id);
        // The default sort compares code units, which for ASCII ids is the
        // code-point order export uses (ADR DOC-1).
        expect(ids).toEqual([...ids].sort());
        expect(
            result.domainStory.businessObjects.every((bo: any) => "type" in bo),
        ).toBe(true);
    });

    // SVG-unsafe characters are escaped only at export-to-SVG time; the JSON
    // model must keep them verbatim.
    it("round-trips a label with '--', '<', '>' through JSON export/import verbatim", () => {
        const rawLabel = "a--b <c>";
        const fixture = importFixture<any>("egn_export_version_4_0_0.json");
        const targetId = fixture.domainStory.businessObjects[0].id;
        fixture.domainStory.businessObjects[0].name = rawLabel;

        const { iconSet, metadata, elements, connections } =
            prepareStoryDocument(fixture, () => new Set());
        const records = [...elements, ...connections].map(
            ({ record }) => record,
        );

        const iconDictionaryService = new IconDictionaryService(
            noopStyleSheet,
            passThroughIconSanitizer,
        );
        const iconService = new IconSetImportExportService(
            iconDictionaryService,
        );
        iconService.loadConfiguration(
            iconService.createIconSetConfiguration(iconSet),
        );

        const properties = new DomainStoryPropertiesService();
        properties.setProperties(
            metadata.title,
            metadata.description,
            metadata.scope,
            metadata.version,
        );

        const registry = {
            createObjectListForDSTDownload: () =>
                records.map((businessObject) => ({
                    businessObject,
                })),
        } as unknown as ElementRegistryService;

        const result = new DomainStoryExportService(
            noUsedIcons,
            registry,
            iconService,
            properties,
        ).createDocument() as any;

        const exported = result.domainStory.businessObjects.find(
            (bo: any) => bo.id === targetId,
        );
        expect(exported.name).toBe(rawLabel);
    });
});
