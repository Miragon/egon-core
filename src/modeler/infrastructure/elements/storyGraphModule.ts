import { DiagramJsStoryGraph } from "./DiagramJsStoryGraph";

/**
 * The story graph alone: it needs only the canvas and the element registry,
 * so a feature module the element snapshots depend on, such as the popup,
 * can depend on it without a cycle.
 */
export default {
    domainStoryGraph: ["type", DiagramJsStoryGraph],
};
