import DraggingModule from "diagram-js/lib/features/dragging";
import KeyboardModule from "diagram-js/lib/features/keyboard";
import MoveCanvasModule from "diagram-js/lib/navigation/movecanvas";

import DomainStoryLabelEditing from "../labeling";
import DomainStoryPopupService from "../popup";

import { DomainStoryInteractions } from "./DomainStoryInteractions";
import { UserViewInput } from "./UserViewInput";

export default {
    __depends__: [
        DomainStoryLabelEditing,
        DomainStoryPopupService,
        DraggingModule,
        KeyboardModule,
        MoveCanvasModule,
    ],
    // Its double-click and create listeners must exist from the start.
    __init__: ["domainStoryInteractions"],
    domainStoryInteractions: ["type", DomainStoryInteractions],
    domainStoryUserViewInput: ["type", UserViewInput],
};
