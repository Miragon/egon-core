import { NO_IMPORTED_VERSION } from "../domain/domainStory";
import type { StoryDrawingPort } from "../domain/ports/StoryDrawingPort";
import { VersionBannerPort } from "../domain/ports/VersionBannerPort";
import type { PreparedStoryDocument } from "../domain/storyDocumentPreparation";
import { IconSetImportExportService } from "../../iconSet/service";
import { IconSet } from "../domain/iconSet";
import { DomainStoryPropertiesService } from "../../modeler/service";

/**
 * Draws a story document that `prepareStoryDocument` has prepared. Parsing,
 * validation, import repair and group nesting all happen there; the drawing
 * port puts the result on the canvas, and this service imports its icon set
 * and keeps its metadata.
 */
export class DomainStoryImportService {
    static $inject: string[] = [
        "domainStoryDrawer",
        "domainStoryIconSetImportExportService",
        "domainStoryPropertiesService",
        "domainStoryVersionBanner",
    ];

    constructor(
        private readonly drawer: StoryDrawingPort,
        private readonly iconSetImportExportService: IconSetImportExportService,
        private readonly propertiesService: DomainStoryPropertiesService,
        private readonly versionBanner: VersionBannerPort,
    ) {}

    materialize(prepared: PreparedStoryDocument): void {
        const iconSet: IconSet =
            this.iconSetImportExportService.importDocumentIconSet(
                prepared.iconSet,
            );
        this.drawer.draw({
            iconSet,
            elements: prepared.elements,
            connections: prepared.connections,
        });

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
}
