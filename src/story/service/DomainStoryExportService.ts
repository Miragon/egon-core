import { DomainStoryPropertiesService } from "../../modeler/service";
import { BusinessObject } from "../domain/businessObject";
import { IconSetImportExportService } from "../../iconSet/service";
import { EMPTY_STORY_ICON_SET } from "../../iconSet/domain/storyIconSet";
import { createStoryDocument } from "../domain/storyDocument";
import type { DomainStoryDocument } from "../domain/DomainStoryDocument";
import { compareElementIds } from "../domain/elementId";
import type { ElementRecordsPort } from "../domain/ports/ElementRecordsPort";
import type { StoryGraphPort } from "../domain/ports/StoryGraphPort";
import { usedIconsOf } from "../domain/UsedIconList";

/**
 * Story metadata and the icon-set name are not in the element registry, so they
 * are read back from the services import populated.
 */
export class DomainStoryExportService {
    static $inject: string[] = [
        "domainStoryGraph",
        "domainStoryElementRecords",
        "domainStoryIconSetImportExportService",
        "domainStoryPropertiesService",
    ];

    constructor(
        private readonly storyGraph: StoryGraphPort,
        private readonly elementRecords: ElementRecordsPort,
        private readonly iconSetImportExportService: IconSetImportExportService,
        private readonly propertiesService: DomainStoryPropertiesService,
    ) {}

    /**
     * A plain copy that shares nothing with the live story, so a host may
     * change it freely and `JSON.stringify` writes the EGN file (ADR DOC-3).
     */
    createDocument(): DomainStoryDocument {
        // The JSON round trip drops what an EGN file cannot hold, such as
        // undefined properties, so the copy equals the saved file.
        return JSON.parse(
            JSON.stringify(this.createExportFile(this.getStory())),
        ) as DomainStoryDocument;
    }

    /**
     * Sorted by id so diffs between saves stay meaningful (ADR DOC-1). Ids
     * are unique, so the order the port hands the records in never shows.
     */
    private getStory(): BusinessObject[] {
        return this.elementRecords
            .elementRecords()
            .sort((objA: BusinessObject, objB: BusinessObject) => {
                if (objA.id !== undefined && objB.id !== undefined) {
                    return compareElementIds(objA.id, objB.id);
                }
                return 0;
            });
    }

    private createExportFile(
        businessObjects: BusinessObject[],
    ): DomainStoryDocument {
        const iconSet =
            this.iconSetImportExportService.getConfigurationForStoryExport(
                usedIconsOf(this.storyGraph.storyGraph()),
            ) ?? EMPTY_STORY_ICON_SET;

        return createStoryDocument(
            {
                iconSet,
                businessObjects,
                title: this.propertiesService.getTitle(),
                description: this.propertiesService.getDescription(),
                scope: this.propertiesService.getScope(),
            },
            this.propertiesService.getUnknownFields(),
        );
    }
}
