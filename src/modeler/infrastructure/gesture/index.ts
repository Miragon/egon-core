import { GestureTracker } from "./GestureTracker";

/** `__init__`, so the tracker follows every drag from the session's start, before anyone asks it. */
export default {
    __init__: ["gestureTracker"],
    gestureTracker: ["type", GestureTracker],
};
