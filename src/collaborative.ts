export {
    createCollaborativeModeler,
    createCollaborativeViewer,
    DOMAIN_STORY_NOTATION,
    type CollaborativeClientOptions,
    type CollaborativeClientWithExtensions,
} from "./modeler/infrastructure/collaborative/createCollaborativeModeler";
export { mergeDomainStoryText } from "./modeler/infrastructure/collaborative/mergeDomainStoryText";
export type { CollaborativeExtensions } from "./modeler/service/CollaborativeExtensions";

// The collaborative-modeler facade's entry, frozen to these names (rule G,
// ADRs API-1 and API-4). The contract's own types stay in
// `@miragon/modeler-api`: a host that names them declares that package
// itself, at the version egon-core pins, because strict linkers hide a
// transitive dependency.
