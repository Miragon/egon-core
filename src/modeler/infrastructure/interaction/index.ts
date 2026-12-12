import DomainStoryLabelEditing from "../labeling";
import DomainStoryPopupService from "../popup";

import { DomainStoryInteractions } from "./DomainStoryInteractions";

export default {
    __depends__: [DomainStoryLabelEditing, DomainStoryPopupService],
    // Its double-click and create listeners must exist from the start.
    __init__: ["domainStoryInteractions"],
    domainStoryInteractions: ["type", DomainStoryInteractions],
};
