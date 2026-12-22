import { afterEach, describe, expect, it } from "vitest";
import type Canvas from "diagram-js/lib/core/Canvas";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type EventBus from "diagram-js/lib/core/EventBus";
import type { Connection, Shape } from "diagram-js/lib/model/Types";

import {
    createTestDiagram,
    type TestDiagram,
} from "../../../__tests__/helpers/createTestDiagram";
import type {
    IconDictionaryService,
    IconSetImportExportService,
} from "../../../iconSet/service";
import type { DomainStoryPropertiesService } from "../../../modeler/service/DomainStoryPropertiesService";
import type { DomainStoryDocument } from "../../domain/DomainStoryDocument";
import { ElementType } from "../../domain/elementTypes";
import { prepareStoryDocument } from "../../domain/storyDocumentPreparation";
import type { DomainStoryImportService } from "../DomainStoryImportService";

/**
 * How the import draws a story document it has prepared: the order of the
 * drawn elements, their membership in groups, the records they keep, the
 * icon set it applies and the story metadata it stores.
 *
 * Browser tier (ADR TST-2): drawing runs `canvas.addShape` and
 * `canvas.addConnection` on the real diagram-js canvas.
 */

const PERSON =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" data-artwork="person"><circle cx="12" cy="12" r="10"/></svg>';
const DOCUMENT =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" data-artwork="document"><rect x="2" y="2" width="20" height="20"/></svg>';

type JsonRecord = Record<string, unknown>;

function storyDocument(
    businessObjects: JsonRecord[],
    domainStory: JsonRecord = {},
): DomainStoryDocument {
    return {
        iconSet: {
            name: "drawing icons",
            actors: { Person: PERSON },
            workObjects: { Document: DOCUMENT },
        },
        domainStory: {
            title: "",
            description: "",
            version: "4.0.0",
            businessObjects,
            ...domainStory,
        },
    } as unknown as DomainStoryDocument;
}

const actor = (id: string, extra: JsonRecord = {}): JsonRecord => ({
    id,
    type: `${ElementType.ACTOR}Person`,
    name: id,
    x: 100,
    y: 100,
    ...extra,
});

const workObject = (id: string, extra: JsonRecord = {}): JsonRecord => ({
    id,
    type: `${ElementType.WORK_OBJECT}Document`,
    name: id,
    x: 400,
    y: 100,
    ...extra,
});

const group = (id: string, extra: JsonRecord = {}): JsonRecord => ({
    id,
    type: ElementType.GROUP,
    name: id,
    x: 0,
    y: 0,
    width: 700,
    height: 500,
    ...extra,
});

const activity = (id: string, source: string, target: string): JsonRecord => ({
    id,
    type: ElementType.ACTIVITY,
    name: id,
    source,
    target,
    number: 1,
    waypoints: [
        { x: 175, y: 137 },
        { x: 400, y: 137 },
    ],
});

describe("DomainStoryImportService drawing a prepared story document (browser)", () => {
    const diagrams: TestDiagram[] = [];

    afterEach(() => {
        diagrams.splice(0).forEach((diagram) => diagram.cleanup());
    });

    async function aClient(): Promise<TestDiagram> {
        const diagram = await createTestDiagram();
        diagrams.push(diagram);
        return diagram;
    }

    /** Prepares a story document and draws it into the empty live session. */
    function draw(diagram: TestDiagram, document: DomainStoryDocument): void {
        const icons = diagram.services.get<IconSetImportExportService>(
            "domainStoryIconSetImportExportService",
        );
        diagram.services
            .get<DomainStoryImportService>("domainStoryImportService")
            .materialize(
                prepareStoryDocument(document, (documentIconSet) =>
                    icons.resolvableIconNames(documentIconSet),
                ),
            );
    }

    function registryOf(diagram: TestDiagram): ElementRegistry {
        return diagram.services.get<ElementRegistry>("elementRegistry");
    }

    function shape(diagram: TestDiagram, id: string): Shape {
        return registryOf(diagram).get(id) as Shape;
    }

    function record(diagram: TestDiagram, id: string): JsonRecord {
        return shape(diagram, id).businessObject as JsonRecord;
    }

    /** The ids on the root of the canvas, in the order they were added. */
    function rootChildren(diagram: TestDiagram): string[] {
        const root = diagram.services.get<Canvas>("canvas").getRootElement();
        return (root as unknown as Shape).children.map((child) => child.id);
    }

    function propertiesOf(diagram: TestDiagram): DomainStoryPropertiesService {
        return diagram.services.get<DomainStoryPropertiesService>(
            "domainStoryPropertiesService",
        );
    }

    function banner(diagram: TestDiagram): HTMLElement | null {
        return diagram.container.querySelector<HTMLElement>(
            '[data-version-banner-mount="true"]',
        );
    }

    it("draws the groups first, then the other elements, then the connections", async () => {
        const diagram = await aClient();

        draw(
            diagram,
            storyDocument([
                activity("activity_1", "alice", "invoice"),
                actor("alice"),
                group("office"),
                workObject("invoice"),
            ]),
        );

        expect(rootChildren(diagram)).toEqual([
            "office",
            "alice",
            "invoice",
            "activity_1",
        ]);
    });

    it("adds each member to its live group shape in the order drawn, with no index", async () => {
        const diagram = await aClient();

        // Ids with digits: an index read from them would put the members
        // in another order.
        draw(
            diagram,
            storyDocument([
                group("shape_9000"),
                actor("shape_1683", { parent: "shape_9000" }),
                workObject("shape_0042", { parent: "shape_9000" }),
                actor("shape_0007", { parent: "shape_9000", x: 250 }),
            ]),
        );

        const office = shape(diagram, "shape_9000");
        expect(office.children.map((child) => child.id)).toEqual([
            "shape_1683",
            "shape_0042",
            "shape_0007",
        ]);
        expect(shape(diagram, "shape_1683").parent).toBe(office);
        expect(rootChildren(diagram)).toEqual(["shape_9000"]);
    });

    it("nests a group in the group it lies in, even when the story document lists it first", async () => {
        const diagram = await aClient();

        draw(
            diagram,
            storyDocument([
                group("inner", { parent: "outer", width: 300, height: 200 }),
                actor("alice", { parent: "inner" }),
                group("outer"),
                workObject("invoice", { parent: "outer" }),
            ]),
        );

        expect(shape(diagram, "inner").parent).toBe(shape(diagram, "outer"));
        expect(shape(diagram, "alice").parent).toBe(shape(diagram, "inner"));
        expect(shape(diagram, "invoice").parent).toBe(shape(diagram, "outer"));
        expect(rootChildren(diagram)).toEqual(["outer"]);
    });

    it("keeps `parent` on a record only where the element lies in a group, and no `children`", async () => {
        const diagram = await aClient();

        draw(
            diagram,
            storyDocument([
                group("office", { children: ["alice"] }),
                actor("alice", { parent: "office" }),
                actor("bob", { parent: "gone", x: 250 }),
                workObject("invoice", { parent: "bob" }),
            ]),
        );

        expect(record(diagram, "alice")["parent"]).toBe("office");
        expect("parent" in record(diagram, "bob")).toBe(false);
        expect("parent" in record(diagram, "invoice")).toBe(false);
        expect("children" in record(diagram, "office")).toBe(false);
        expect(shape(diagram, "bob").parent).toBe(
            diagram.services.get<Canvas>("canvas").getRootElement(),
        );
    });

    it("connects each connection to the drawn elements the element registry holds", async () => {
        const diagram = await aClient();

        draw(
            diagram,
            storyDocument([
                activity("activity_1", "alice", "invoice"),
                actor("alice"),
                workObject("invoice"),
            ]),
        );

        const connection = registryOf(diagram).get("activity_1") as Connection;
        expect(connection.source).toBe(shape(diagram, "alice"));
        expect(connection.target).toBe(shape(diagram, "invoice"));
        expect(connection.waypoints.map(({ x, y }) => ({ x, y }))).toEqual([
            { x: 175, y: 137 },
            { x: 400, y: 137 },
        ]);
    });

    it("applies the icon set of the story document, and leaves announcing it and a repair to the client", async () => {
        const diagram = await aClient();
        const fired: string[] = [];
        const eventBus = diagram.services.get<EventBus>("eventBus");
        eventBus.on("dst.config.changed", () => {
            fired.push("icon set");
        });
        eventBus.on("dst.import.repaired", () => {
            fired.push("repaired");
        });

        draw(
            diagram,
            storyDocument([
                actor("alice"),
                activity("activity_1", "alice", "gone"),
            ]),
        );

        expect(
            diagram.services
                .get<IconDictionaryService>("domainStoryIconDictionaryService")
                .getIconSetName(),
        ).toBe("drawing icons");
        expect(fired).toEqual([]);
        expect(rootChildren(diagram)).toEqual(["alice"]);
    });

    it("shows the version on the banner and stores the story metadata", async () => {
        const diagram = await aClient();
        const scope = {
            granularity: "coarse-grained",
            pointInTime: "to-be",
            domainPurity: "digitalized",
        };

        draw(
            diagram,
            storyDocument([actor("alice")], {
                title: "Invoicing",
                description: "How an invoice is paid",
                version: "3.1.0",
                scope,
                reviewer: "Ada",
            }),
        );

        expect(banner(diagram)?.textContent).toContain("3.1.0");
        const properties = propertiesOf(diagram);
        expect(properties.getTitle()).toBe("Invoicing");
        expect(properties.getDescription()).toBe("How an invoice is paid");
        expect(properties.getScope()).toEqual(scope);
        expect(properties.getVersion()).toBe("3.1.0");
        expect(properties.getUnknownFields().domainStory).toEqual({
            reviewer: "Ada",
        });
    });

    describe("restoring the imported version (ADR ARC-8)", () => {
        it("shows the restored version on the banner and stores it", async () => {
            const diagram = await aClient();
            draw(diagram, storyDocument([actor("alice")]));
            const importService =
                diagram.services.get<DomainStoryImportService>(
                    "domainStoryImportService",
                );

            importService.restoreImportedVersion("3.0.0");

            expect(banner(diagram)?.textContent).toContain("3.0.0");
            expect(banner(diagram)?.textContent).not.toContain("4.0.0");
            expect(propertiesOf(diagram).getVersion()).toBe("3.0.0");
        });

        it("hides the banner again when the session had imported no story document", async () => {
            const diagram = await aClient();
            draw(diagram, storyDocument([actor("alice")]));
            const importService =
                diagram.services.get<DomainStoryImportService>(
                    "domainStoryImportService",
                );

            importService.restoreImportedVersion("");

            expect(banner(diagram)).toBeNull();
            expect(propertiesOf(diagram).getVersion()).toBe("");
        });
    });

    describe("repeated imports", () => {
        /** Each element on the canvas with the id of the shape it lies in. */
        function placement(diagram: TestDiagram): string[] {
            const root = diagram.services
                .get<Canvas>("canvas")
                .getRootElement();
            return (registryOf(diagram).getAll() as Shape[])
                .filter((element) => element !== root)
                .map(
                    ({ id, parent }) =>
                        `${id} in ${parent === root ? "the root" : parent?.id}`,
                );
        }

        it("never nests an element in a group an earlier import drew", async () => {
            const withGroup = storyDocument([
                group("office"),
                actor("alice", { parent: "office" }),
            ]);
            const danglingParent = storyDocument([
                actor("alice", { parent: "office" }),
            ]);
            const reused = await aClient();
            reused.client.import(withGroup);

            reused.client.import(danglingParent);

            const fresh = await aClient();
            fresh.client.import(structuredClone(danglingParent));
            expect(placement(reused)).toEqual(["alice in the root"]);
            expect(placement(reused)).toEqual(placement(fresh));
            expect("parent" in record(reused, "alice")).toBe(false);
        });

        it("draws the same story document the same way twice", async () => {
            const document = () =>
                storyDocument([
                    group("office"),
                    actor("alice", { parent: "office" }),
                    workObject("invoice"),
                    activity("activity_1", "alice", "invoice"),
                ]);
            const diagram = await aClient();
            diagram.client.import(document());
            const first = placement(diagram);

            diagram.client.import(document());

            expect(placement(diagram)).toEqual(first);
            expect(first).toEqual([
                "office in the root",
                "alice in office",
                "invoice in the root",
                "activity_1 in the root",
            ]);
        });
    });
});
