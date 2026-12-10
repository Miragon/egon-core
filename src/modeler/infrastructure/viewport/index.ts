import DomainStoryInteractions from "../interaction";

import { CanvasViewport } from "./CanvasViewport";

/** `__init__`, so a canvas follows its size from the start, before anyone asks for its view. */
export default {
    __depends__: [DomainStoryInteractions],
    __init__: ["domainStoryCanvasViewport"],
    domainStoryCanvasViewport: ["type", CanvasViewport],
};
