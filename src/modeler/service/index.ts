import { DomainStoryPropertiesService } from "./DomainStoryPropertiesService";

// Sibling features inject these services through this barrel, not the
// concrete service files.
export * from "./EgonClient";
export * from "./EgonClientConfig";
export * from "../domain/ports";
export { DomainStoryPropertiesService } from "./DomainStoryPropertiesService";

export default {
    __init__: ["domainStoryPropertiesService"],
    domainStoryPropertiesService: ["type", DomainStoryPropertiesService],
};
