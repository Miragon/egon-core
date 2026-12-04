import DomainStoryLabelEditing from "../labeling";
import DomainStoryPopupService from "../popup";

import { DomainStoryInteractions } from "./DomainStoryInteractions";

export default {
    __depends__: [DomainStoryLabelEditing, DomainStoryPopupService],
    domainStoryInteractions: ["type", DomainStoryInteractions],
};
