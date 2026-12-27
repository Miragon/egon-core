// Data and functions over the text of a story document, for a host without a
// canvas: an extension, a server, an agent. It loads in plain Node, so what
// it reaches is domain files and the contract package only, and its names are
// frozen (rule G, ADRs API-1, API-4 and REL-1).

export { mergeDomainStoryText } from "./modeler/infrastructure/collaborative/mergeDomainStoryText";
export { checkStoryDocumentText } from "./story/domain/storyDocumentCheck";
export { newStoryDocumentText } from "./story/domain/newStoryDocumentText";
export type { IconSetData } from "./iconSet/domain/IconTypes";
export { StoryDocumentRefusal } from "./story/domain/storyDocumentRefusal";
export type {
    StoryDocumentPath,
    StoryDocumentPathStep,
    StoryDocumentRefusalReason,
} from "./story/domain/storyDocumentRefusal";
