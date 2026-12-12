import DomainStoryCanvasViewport from "../viewport";
import DomainStoryInteractions from "../interaction";

import { DiagramJsElementSnapshots } from "./DiagramJsElementSnapshots";
import StoryGraphModule from "./storyGraphModule";

export default {
    __depends__: [
        DomainStoryCanvasViewport,
        DomainStoryInteractions,
        StoryGraphModule,
    ],
    domainStoryElementSnapshots: ["type", DiagramJsElementSnapshots],
};
