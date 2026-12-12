import DomainStoryCanvasViewport from "../viewport";
import DomainStoryInteractions from "../interaction";

import { DiagramJsElementSnapshots } from "./DiagramJsElementSnapshots";
import { DiagramJsStoryGraph } from "./DiagramJsStoryGraph";

export default {
    __depends__: [DomainStoryCanvasViewport, DomainStoryInteractions],
    domainStoryElementSnapshots: ["type", DiagramJsElementSnapshots],
    domainStoryGraph: ["type", DiagramJsStoryGraph],
};
