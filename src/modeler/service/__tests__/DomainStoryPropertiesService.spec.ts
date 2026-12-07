import { describe, expect, it } from "vitest";
import { DomainStoryPropertiesService } from "../DomainStoryPropertiesService";
import {
    DomainPurity,
    Granularity_Grain,
    PointInTime,
} from "../../../story/domain/scope";

describe("DomainStoryPropertiesService", () => {
    it("defaults to empty metadata before any import", () => {
        const service = new DomainStoryPropertiesService();

        expect(service.getTitle()).toBe("");
        expect(service.getDescription()).toBe("");
        expect(service.getVersion()).toBe("");
        expect(service.getScope()).toBeUndefined();
    });

    it("stores and returns the properties written on import", () => {
        const service = new DomainStoryPropertiesService();
        const scope = {
            granularity: Granularity_Grain.COARSE,
            pointInTime: PointInTime.TO_BE,
            domainPurity: DomainPurity.DIGITALIZED,
        };

        service.setProperties("Title", "Description", scope, "4.0.0");

        expect(service.getTitle()).toBe("Title");
        expect(service.getDescription()).toBe("Description");
        expect(service.getScope()).toEqual(scope);
        expect(service.getVersion()).toBe("4.0.0");
    });

    it("has no unknown fields before any import", () => {
        expect(new DomainStoryPropertiesService().getUnknownFields()).toEqual({
            envelope: {},
            domainStory: {},
            scope: {},
            iconSet: {},
        });
    });

    it("keeps the unknown fields of the last import, and an import without any clears them", () => {
        const service = new DomainStoryPropertiesService();
        const unknownFields = {
            envelope: { "x-vendor-envelope": "kept" },
            domainStory: { "x-vendor-story": "kept" },
            scope: { "x-vendor-scope": "kept" },
            iconSet: { "x-vendor-icons": "kept" },
        };

        service.setProperties("A", "B", undefined, "4.0.0", unknownFields);
        expect(service.getUnknownFields()).toEqual(unknownFields);

        service.setProperties("C", "D", undefined, "4.0.0");
        expect(service.getUnknownFields()).toEqual({
            envelope: {},
            domainStory: {},
            scope: {},
            iconSet: {},
        });
    });

    it("restores the imported version and leaves the title, description, scope and unknown fields as they are (ADR ARC-8)", () => {
        const service = new DomainStoryPropertiesService();
        const scope = { pointInTime: PointInTime.AS_IS };
        const unknownFields = {
            envelope: { "x-vendor-envelope": "kept" },
            domainStory: {},
            scope: {},
            iconSet: {},
        };
        service.setProperties("A", "B", scope, "4.0.0", unknownFields);

        service.restoreVersion("3.0.0");

        expect(service.getVersion()).toBe("3.0.0");
        expect(service.getTitle()).toBe("A");
        expect(service.getDescription()).toBe("B");
        expect(service.getScope()).toEqual(scope);
        expect(service.getUnknownFields()).toEqual(unknownFields);
    });

    it("overwrites previous properties and can clear the scope", () => {
        const service = new DomainStoryPropertiesService();

        service.setProperties(
            "A",
            "B",
            { pointInTime: PointInTime.AS_IS },
            "1.0.0",
        );
        service.setProperties("C", "D", undefined, "4.0.0");

        expect(service.getTitle()).toBe("C");
        expect(service.getDescription()).toBe("D");
        expect(service.getVersion()).toBe("4.0.0");
        expect(service.getScope()).toBeUndefined();
    });
});
