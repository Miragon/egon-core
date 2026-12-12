import DomainStoryCanvasViewport from "../viewport";
import DomainStoryInteractions from "../interaction";

import { DiagramJsElementSnapshots } from "./DiagramJsElementSnapshots";
import StoryGraphModule from "./storyGraphModule";
import ElementRecordsModule from "./elementRecordsModule";

export default {
    __depends__: [
        DomainStoryCanvasViewport,
        DomainStoryInteractions,
        StoryGraphModule,
        ElementRecordsModule,
    ],
    domainStoryElementSnapshots: ["type", DiagramJsElementSnapshots],
};
