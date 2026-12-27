import CommandStackModule from "diagram-js/lib/command";
import DraggingModule from "diagram-js/lib/features/dragging";
import PopupMenuModule from "diagram-js/lib/features/popup-menu";
import ResizeModule from "diagram-js/lib/features/resize";
import SelectionModule from "diagram-js/lib/features/selection";
import ToolManagerModule from "diagram-js/lib/features/tool-manager";

import DomainStoryBendpoints from "../bendpoints";
import DomainStoryColorPicker from "../color-picker";
import DomainStoryContextPad from "../context-pad";
import GestureTracking from "../gesture";
import DomainStoryInteractions from "../interaction";
import EditorReadOnlyModule from "./editorReadOnlyModule";
import { ReadOnlyCommandStack } from "./ReadOnlyCommandStack";
import { ReadOnlyGuard } from "./ReadOnlyGuard";

/**
 * diagram-js's command stack is replaced here. didi registers a dependency
 * before the module that names it, so this registration wins.
 */
export default {
    __depends__: [
        EditorReadOnlyModule,
        CommandStackModule,
        DraggingModule,
        PopupMenuModule,
        ResizeModule,
        SelectionModule,
        ToolManagerModule,
        DomainStoryBendpoints,
        DomainStoryColorPicker,
        DomainStoryContextPad,
        GestureTracking,
        DomainStoryInteractions,
    ],
    __init__: ["readOnlyGuard"],
    readOnlyGuard: ["type", ReadOnlyGuard],
    commandStack: ["type", ReadOnlyCommandStack],
};
