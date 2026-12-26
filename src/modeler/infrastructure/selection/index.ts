import SelectionModule from "diagram-js/lib/features/selection";

import { RemovalDeselection } from "./RemovalDeselection";

export default {
    __depends__: [SelectionModule],
    __init__: ["domainStoryRemovalDeselection"],
    domainStoryRemovalDeselection: ["type", RemovalDeselection],
};
