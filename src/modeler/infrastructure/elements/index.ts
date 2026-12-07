import DomainStoryCanvasViewport from "../viewport";
import DomainStoryInteractions from "../interaction";

import { DiagramJsElementSnapshots } from "./DiagramJsElementSnapshots";

export default {
    __depends__: [DomainStoryCanvasViewport, DomainStoryInteractions],
    domainStoryElementSnapshots: ["type", DiagramJsElementSnapshots],
};
