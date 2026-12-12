import { describe, expect, it, vi } from "vitest";
import { DomainStoryExportService } from "../DomainStoryExportService";
import { DomainStoryPropertiesService } from "../../../modeler/service/DomainStoryPropertiesService";
import type { IconSetImportExportService } from "../../../iconSet/service/IconSetImportExportService";
import type { ElementRecordsPort } from "../../domain/ports/ElementRecordsPort";
import type { StoryGraphPort } from "../../domain/ports/StoryGraphPort";

function elementRecordsOf(records: any[]): ElementRecordsPort {
    return { elementRecords: () => records };
}

function storyGraphOf(
    ...elements: { id: string; type: string }[]
): StoryGraphPort {
    return {
        storyGraph: () => ({
            backgroundId: "root",
            elements: elements.map(({ id, type }) => ({
                id,
                type,
                label: undefined,
                containerId: "root",
                stackIndex: 0,
                bounds: { x: 0, y: 0, width: 50, height: 50 },
            })),
        }),
    };
}

function makeIconService(config: any): IconSetImportExportService {
    return {
        getConfigurationForStoryExport: () => config,
    } as unknown as IconSetImportExportService;
}

describe("DomainStoryExportService", () => {
    it("emits the v4.0.0 envelope with metadata, icon-set name, sorted objects, and no trailer", () => {
        const properties = new DomainStoryPropertiesService();
        const scope = {
            granularity: "coarse-grained",
            pointInTime: "to-be",
            domainPurity: "digitalized",
        };
        // deliberately import version 1.5.0 to prove export forces 4.0.0
        properties.setProperties("My Title", "My Description", scope, "1.5.0");

        const elementRecords = elementRecordsOf([
            { id: "shape_2", type: "domainStory:actorPerson" },
            { id: "connection_9", type: "domainStory:activity" },
            { id: "shape_1", type: "domainStory:workObjectDocument" },
        ]);
        const iconService = makeIconService({
            name: "myset",
            actors: { Person: "<svg/>" },
            workObjects: {},
        });

        const result = new DomainStoryExportService(
            storyGraphOf(),
            elementRecords,
            iconService,
            properties,
        ).createDocument() as any;

        expect(Object.keys(result)).toEqual(["iconSet", "domainStory"]);
        expect(result.iconSet).toEqual({
            name: "myset",
            actors: { Person: "<svg/>" },
            workObjects: {},
        });
        expect(result.domainStory.version).toBe("4.0.0");
        expect(result.domainStory.title).toBe("My Title");
        expect(result.domainStory.description).toBe("My Description");
        expect(result.domainStory.scope).toEqual(scope);

        // sorted by id, and no {info}/{version} trailer objects
        expect(
            result.domainStory.businessObjects.map((bo: any) => bo.id),
        ).toEqual(["connection_9", "shape_1", "shape_2"]);
        expect(
            result.domainStory.businessObjects.every((bo: any) => "type" in bo),
        ).toBe(true);
    });

    it("sorts element records by the code-point order of their ids, whatever the locale", () => {
        const elementRecords = elementRecordsOf([
            { id: "shape_ky", type: "domainStory:actorPerson" },
            { id: "shape_a", type: "domainStory:actorPerson" },
            { id: "shape_kj", type: "domainStory:actorPerson" },
            { id: "shape_B", type: "domainStory:actorPerson" },
        ]);

        const result = new DomainStoryExportService(
            storyGraphOf(),
            elementRecords,
            makeIconService(undefined),
            new DomainStoryPropertiesService(),
        ).createDocument();

        // localeCompare() puts "shape_a" before "shape_B" in English, and
        // "shape_ky" before "shape_kj" in Lithuanian.
        expect(
            result.domainStory.businessObjects.map(
                (element) => (element as { id: string }).id,
            ),
        ).toEqual(["shape_B", "shape_a", "shape_kj", "shape_ky"]);
    });

    it("writes the same document whatever order the element records come in", () => {
        const records = [
            { id: "shape_2", type: "domainStory:actorPerson" },
            { id: "connection_9", type: "domainStory:activity" },
            { id: "shape_1", type: "domainStory:group" },
        ];
        const exportOf = (inOrder: any[]) =>
            JSON.stringify(
                new DomainStoryExportService(
                    storyGraphOf(),
                    elementRecordsOf(inOrder),
                    makeIconService(undefined),
                    new DomainStoryPropertiesService(),
                ).createDocument(),
            );

        expect(exportOf([...records].reverse())).toBe(exportOf(records));
        expect(exportOf([records[1], records[2], records[0]])).toBe(
            exportOf(records),
        );
    });

    it("hands out a plain document that shares nothing with the live story", () => {
        const waypoints = [{ x: 1, y: 2, original: { x: 1, y: 2 } }];
        const live = {
            id: "connection_1",
            type: "domainStory:activity",
            waypoints,
            pickedColor: undefined,
        };
        const actors = { Person: "<svg/>" };
        const service = new DomainStoryExportService(
            storyGraphOf(),
            elementRecordsOf([live]),
            makeIconService({ name: "set", actors, workObjects: {} }),
            new DomainStoryPropertiesService(),
        );

        const document = service.createDocument() as any;
        document.domainStory.businessObjects[0].waypoints[0].original.x = 99;
        document.iconSet.actors.Person = "<changed/>";

        expect(Object.getPrototypeOf(document)).toBe(Object.prototype);
        expect(document.domainStory.businessObjects[0]).toEqual({
            id: "connection_1",
            type: "domainStory:activity",
            waypoints: [{ x: 1, y: 2, original: { x: 99, y: 2 } }],
        });
        expect("pickedColor" in document.domainStory.businessObjects[0]).toBe(
            false,
        );
        expect(waypoints[0]!.original.x).toBe(1);
        expect(actors.Person).toBe("<svg/>");
    });

    it("writes back the unknown fields the import kept on each level", () => {
        const properties = new DomainStoryPropertiesService();
        properties.setProperties(
            "Title",
            "",
            { pointInTime: "to-be" },
            "4.0.0",
            {
                envelope: { "x-vendor-envelope": "kept" },
                domainStory: { "x-vendor-story": "kept" },
                scope: { "x-vendor-scope": "kept" },
                iconSet: { "x-vendor-icons": "kept" },
            },
        );

        const result = new DomainStoryExportService(
            storyGraphOf(),
            elementRecordsOf([
                {
                    id: "shape_1",
                    type: "domainStory:actorPerson",
                    "x-vendor-element": "kept",
                },
            ]),
            makeIconService({ name: "set", actors: {}, workObjects: {} }),
            properties,
        ).createDocument() as any;

        expect(result).toEqual({
            iconSet: {
                name: "set",
                actors: {},
                workObjects: {},
                "x-vendor-icons": "kept",
            },
            domainStory: {
                businessObjects: [
                    {
                        id: "shape_1",
                        type: "domainStory:actorPerson",
                        "x-vendor-element": "kept",
                    },
                ],
                title: "Title",
                description: "",
                version: "4.0.0",
                scope: { pointInTime: "to-be", "x-vendor-scope": "kept" },
                "x-vendor-story": "kept",
            },
            "x-vendor-envelope": "kept",
        });
    });

    it("writes the unknown icon set fields on the empty icon set of a story without icons", () => {
        const properties = new DomainStoryPropertiesService();
        properties.setProperties("", "", undefined, "4.0.0", {
            envelope: {},
            domainStory: {},
            scope: {},
            iconSet: { "x-vendor-icons": "kept" },
        });

        const result = new DomainStoryExportService(
            storyGraphOf(),
            elementRecordsOf([]),
            makeIconService(undefined),
            properties,
        ).createDocument() as any;

        expect(result.iconSet).toEqual({
            name: "",
            actors: {},
            workObjects: {},
            "x-vendor-icons": "kept",
        });
    });

    it("omits scope when none was set and defaults to an empty icon set", () => {
        const result = new DomainStoryExportService(
            storyGraphOf(),
            elementRecordsOf([]),
            makeIconService(undefined),
            new DomainStoryPropertiesService(),
        ).createDocument() as any;

        expect(result.iconSet).toEqual({
            name: "",
            actors: {},
            workObjects: {},
        });
        expect(result.domainStory.businessObjects).toEqual([]);
        expect("scope" in result.domainStory).toBe(false);
    });

    it("hands the icon export builder the icons the story graph uses", () => {
        const graph = storyGraphOf(
            { id: "shape_1", type: "domainStory:actorPerson" },
            { id: "connection_1", type: "domainStory:activity" },
            { id: "shape_2", type: "domainStory:workObjectDocument" },
        );
        const getConfigurationForStoryExport = vi.fn((usedIcons: any) => ({
            name: "retained",
            actors: { [usedIcons.actors[0]]: "<actor/>" },
            workObjects: { [usedIcons.workObjects[0]]: "<object/>" },
        }));
        const iconService = {
            getConfigurationForStoryExport,
        } as unknown as IconSetImportExportService;

        const result = new DomainStoryExportService(
            graph,
            elementRecordsOf([]),
            iconService,
            new DomainStoryPropertiesService(),
        ).createDocument() as any;

        expect(result.iconSet).toEqual({
            name: "retained",
            actors: { Person: "<actor/>" },
            workObjects: { Document: "<object/>" },
        });
        expect(getConfigurationForStoryExport).toHaveBeenCalledWith({
            actors: ["Person"],
            workObjects: ["Document"],
        });
    });
});
