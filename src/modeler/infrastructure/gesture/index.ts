import DraggingModule from "diagram-js/lib/features/dragging";

import { GestureTracker } from "./GestureTracker";

/** `__init__`, so the tracker follows every drag from the session's start, before anyone asks it. */
export default {
    __depends__: [DraggingModule],
    __init__: ["gestureTracker"],
    gestureTracker: ["type", GestureTracker],
};
