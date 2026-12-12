import ElementRegistryService from "../../modeler/service";
import IconSetImportExportService from "../../iconSet/service";
import { DomainStoryExportService } from "./DomainStoryExportService";

export default {
    // `domainStoryGraph` comes from the modeler plugin, whose adapter reads
    // the canvas; a service module cannot wire it (ADR ARC-1).
    __depends__: [ElementRegistryService, IconSetImportExportService],
    __init__: ["domainStoryExportService"],
    domainStoryExportService: ["type", DomainStoryExportService],
};
