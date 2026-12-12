import { describe, expect, it } from "vitest";
import { Injector } from "didi";

import ImportModule from "../importModule";
import type { DomainStoryImportService } from "../DomainStoryImportService";
import type { IconSetImportExportService } from "../../../iconSet/service";
import type { DomainStoryPropertiesService } from "../../../modeler/service/DomainStoryPropertiesService";
import type { DomainStoryDocument } from "../../domain/DomainStoryDocument";
import { ElementTypes } from "../../domain/elementTypes";
import type {
    StoryDrawing,
    StoryDrawingPort,
} from "../../domain/ports/StoryDrawingPort";
import type { VersionBannerPort } from "../../domain/ports/VersionBannerPort";
import { prepareStoryDocument } from "../../domain/storyDocumentPreparation";

/**
 * What the import does around drawing a prepared story document: it hands
 * the elements to the drawing port with the icon set it imported, then
 * shows the version and keeps the story metadata. Unit tier (ADR TST-2):
 * the canvas sits behind the drawing port, which a recording double
 * replaces here.
 */

const PERSON =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/></svg>';

const storyDocument = {
    iconSet: {
        name: "drawing icons",
        actors: { Person: PERSON },
        workObjects: {},
    },
    domainStory: {
        title: "Ordering lunch",
        description: "As it is done today",
        version: "4.0.0",
        businessObjects: [
            {
                id: "actor_1",
                type: `${ElementTypes.ACTOR}Person`,
                name: "Guest",
                x: 100,
                y: 100,
            },
            {
                id: "actor_2",
                type: `${ElementTypes.ACTOR}Person`,
                name: "Waiter",
                x: 400,
                y: 100,
            },
            {
                id: "activity_1",
                type: ElementTypes.ACTIVITY,
                name: "orders from",
                source: "actor_1",
                target: "actor_2",
                number: 1,
                waypoints: [
                    { x: 150, y: 137 },
                    { x: 400, y: 137 },
                ],
            },
        ],
    },
} as unknown as DomainStoryDocument;

class RecordingDrawer implements StoryDrawingPort {
    readonly drawings: StoryDrawing[] = [];

    draw(drawing: StoryDrawing): void {
        this.drawings.push(drawing);
    }
}

class RecordingBanner implements VersionBannerPort {
    shown: string[] = [];

    show(version: string): void {
        this.shown.push(version);
    }

    hide(): void {
        this.shown = [];
    }
}

function anImport() {
    const drawer = new RecordingDrawer();
    const banner = new RecordingBanner();
    const injector = new Injector([
        ImportModule,
        {
            domainStoryDrawer: ["value", drawer],
            domainStoryVersionBanner: ["value", banner],
            // diagram-js always registers `config`; the icon set services
            // read the icon style sheet from it.
            config: ["value", {}],
        },
    ]);
    const icons = injector.get<IconSetImportExportService>(
        "domainStoryIconSetImportExportService",
    );
    return {
        drawer,
        banner,
        prepared: () =>
            prepareStoryDocument(storyDocument, (documentIconSet) =>
                icons.resolvableIconNames(documentIconSet),
            ),
        service: injector.get<DomainStoryImportService>(
            "domainStoryImportService",
        ),
        properties: injector.get<DomainStoryPropertiesService>(
            "domainStoryPropertiesService",
        ),
    };
}

describe("DomainStoryImportService", () => {
    it("hands the prepared elements to the drawing port with the icon set of the story document", () => {
        const { service, drawer, prepared } = anImport();

        service.materialize(prepared());

        expect(drawer.drawings).toHaveLength(1);
        const [drawing] = drawer.drawings;
        expect(drawing.iconSet.name).toBe("drawing icons");
        expect(drawing.iconSet.actors.has("Person")).toBe(true);
        expect(drawing.elements.map((element) => element.id)).toEqual([
            "actor_1",
            "actor_2",
        ]);
        expect(
            drawing.connections.map((connection) => [
                connection.id,
                connection.sourceId,
                connection.targetId,
            ]),
        ).toEqual([["activity_1", "actor_1", "actor_2"]]);
    });

    it("shows the version and keeps the metadata of the drawn story", () => {
        const { service, banner, properties, prepared } = anImport();

        service.materialize(prepared());

        expect(banner.shown).toEqual(["4.0.0"]);
        expect(properties.getTitle()).toBe("Ordering lunch");
        expect(properties.getDescription()).toBe("As it is done today");
        expect(properties.getVersion()).toBe("4.0.0");
    });
});
