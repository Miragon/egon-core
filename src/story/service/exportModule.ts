import DomainServiceModule from "../../modeler/service";
import IconSetImportExportService from "../../iconSet/service";
import { DomainStoryExportService } from "./DomainStoryExportService";

export default {
    // `domainStoryGraph` and `domainStoryElementRecords` come from the
    // modeler plugin, whose adapters read the canvas; a service module cannot
    // wire them (ADR ARC-1).
    __depends__: [DomainServiceModule, IconSetImportExportService],
    __init__: ["domainStoryExportService"],
    domainStoryExportService: ["type", DomainStoryExportService],
};
