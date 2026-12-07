import DraggingModule from "diagram-js/lib/features/dragging";

import { GestureTracker } from "./GestureTracker";
import { HandPanAnchor } from "./HandPanAnchor";

/** `__init__`, so the tracker follows every drag from the session's start, before anyone asks it. */
export default {
    __depends__: [DraggingModule],
    __init__: ["gestureTracker", "handPanAnchor"],
    gestureTracker: ["type", GestureTracker],
    handPanAnchor: ["type", HandPanAnchor],
};
