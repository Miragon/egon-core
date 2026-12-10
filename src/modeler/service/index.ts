import { ElementRegistryService } from "./ElementRegistryService";
import { DomainStoryPropertiesService } from "./DomainStoryPropertiesService";

// Sibling features inject these services through this barrel, not the
// concrete service files.
export * from "./EgonClient";
export * from "./EgonClientConfig";
export * from "../domain/ports";
export { ElementRegistryService } from "./ElementRegistryService";
export { DomainStoryPropertiesService } from "./DomainStoryPropertiesService";

export default {
    __init__: [
        "domainStoryElementRegistryService",
        "domainStoryPropertiesService",
    ],
    domainStoryElementRegistryService: ["type", ElementRegistryService],
    domainStoryPropertiesService: ["type", DomainStoryPropertiesService],
};
