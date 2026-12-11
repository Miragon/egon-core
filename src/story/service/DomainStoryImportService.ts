import Canvas from "diagram-js/lib/core/Canvas";
import {
    Connection,
    Label,
    Root,
    Shape,
    ShapeLike,
} from "diagram-js/lib/model/Types";
import EventBus from "diagram-js/lib/core/EventBus";
import ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import ElementFactory from "diagram-js/lib/core/ElementFactory";
import { NO_IMPORTED_VERSION } from "../domain/domainStory";
import { VersionBannerPort } from "../domain/ports/VersionBannerPort";
import type {
    PreparedConnection,
    PreparedElement,
    PreparedStoryDocument,
} from "../domain/storyDocumentPreparation";
import { IconSetImportExportService } from "../../iconSet/service";
import { IconSet } from "../domain/iconSet";
import { DomainStoryPropertiesService } from "../../modeler/service";

/**
 * Draws a story document that `prepareStoryDocument` has prepared. Parsing,
 * validation, import repair and group nesting all happen there, so this
 * service only puts the result on the canvas.
 */
export class DomainStoryImportService {
    static $inject: string[] = [
        "eventBus",
        "canvas",
        "elementRegistry",
        "elementFactory",
        "domainStoryIconSetImportExportService",
        "domainStoryPropertiesService",
        "domainStoryVersionBanner",
    ];

    constructor(
        private readonly eventBus: EventBus,
        private readonly canvas: Canvas,
        private readonly elementRegistry: ElementRegistry,
        // Typed as the base diagram-js factory so story does not depend on
        // modeler infrastructure, which the architecture tests forbid.
        private readonly elementFactory: ElementFactory<
            Connection,
            Label,
            Root,
            Shape
        >,
        private readonly iconSetImportExportService: IconSetImportExportService,
        private readonly propertiesService: DomainStoryPropertiesService,
        private readonly versionBanner: VersionBannerPort,
    ) {}

    materialize(prepared: PreparedStoryDocument): void {
        const iconSet: IconSet =
            this.iconSetImportExportService.importDocumentIconSet(
                prepared.iconSet,
            );
        const drawn = new Map<string, ShapeLike>();

        // Untyped: rule F keeps the typed helper in modeler infrastructure out
        // of this layer, so keep the payload in step with EditorEventMap.
        this.eventBus.fire("dst.config.changed", { iconSet });

        // The draw order puts every group before what lies in it, so the
        // group a member names is always on the canvas already.
        prepared.elements.forEach((element) =>
            drawn.set(element.id, this.addShape(element, drawn)),
        );
        prepared.connections.forEach((connection) =>
            this.addConnection(connection),
        );

        this.versionBanner.show(prepared.metadata.version);

        // The element registry holds only diagram elements, so story metadata
        // would otherwise be lost on the next export.
        this.propertiesService.setProperties(
            prepared.metadata.title,
            prepared.metadata.description,
            prepared.metadata.scope,
            prepared.metadata.version,
            prepared.metadata.unknownFields,
        );
    }

    /**
     * States again the version a story drawn again from its export was first
     * imported with, because the export writes the current one (ADR ARC-8).
     * A session that imported no story document showed no version, so the
     * banner the redraw showed goes again. A story document that states an
     * empty version cannot be told from that, so its banner goes too.
     */
    restoreImportedVersion(version: string): void {
        if (version === NO_IMPORTED_VERSION) this.versionBanner.hide();
        else this.versionBanner.show(version);
        this.propertiesService.restoreVersion(version);
    }

    private addShape(
        element: PreparedElement,
        drawn: ReadonlyMap<string, ShapeLike>,
    ): ShapeLike {
        const record = element.record as unknown as Record<string, unknown>;
        // diagram-js reads `parent` as the live parent shape, so the group id
        // stays off the record until the shape is on the canvas.
        delete record["parent"];

        const shape = this.elementFactory.create("shape", {
            businessObject: record,
            id: element.id,
            type: element.type,
            x: element.x,
            y: element.y,
            width: element.width,
            height: element.height,
            name: record["name"] as string,
            ...(typeof record["text"] === "string"
                ? { text: record["text"] }
                : {}),
        });

        if (element.groupId === undefined) {
            return this.canvas.addShape(shape);
        }
        // No `parentIndex`, so diagram-js appends. A NaN index (from an id
        // like "shape_1683") would splice at 0 and reverse the members.
        const added = this.canvas.addShape(shape, drawn.get(element.groupId));
        // EGN persists the group's id on the record.
        record["parent"] = element.groupId;
        return added;
    }

    private addConnection(prepared: PreparedConnection): void {
        const connection = this.elementFactory.create("connection", {
            businessObject: prepared.record,
            id: prepared.id,
            type: prepared.type,
            name: prepared.record.name,
            waypoints: prepared.waypoints,
            source: this.elementRegistry.get(prepared.sourceId),
            target: this.elementRegistry.get(prepared.targetId),
        } as any);

        this.canvas.addConnection(connection);
    }
}
