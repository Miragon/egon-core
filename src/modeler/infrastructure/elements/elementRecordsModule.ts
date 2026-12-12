import { DiagramJsElementRecords } from "./DiagramJsElementRecords";

/**
 * The element records alone: like the story graph, they need only the canvas
 * and the element registry. The export service injects them but cannot wire
 * an adapter itself (ADR ARC-1), so the modeler plugin brings this module.
 */
export default {
    domainStoryElementRecords: ["type", DiagramJsElementRecords],
};
