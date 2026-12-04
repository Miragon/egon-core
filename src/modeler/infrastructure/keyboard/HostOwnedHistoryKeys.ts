import type Keyboard from "diagram-js/lib/features/keyboard/Keyboard";
import { isRedo, isUndo } from "diagram-js/lib/features/keyboard/KeyboardUtil";

/** Ahead of diagram-js's own bindings, which listen at the default 1000. */
const BEFORE_KEYBOARD_BINDINGS = 1500;

interface KeydownEvent {
    keyEvent: KeyboardEvent;
    stopPropagation(): void;
}

/**
 * Leaves the undo and redo keys to a host that owns the story's history:
 * the canvas's own listeners never see them, and since nothing returns a
 * value, diagram-js neither prevents the key nor stops it on its way to
 * the host. Every other key binding stays.
 */
export class HostOwnedHistoryKeys {
    static $inject: string[] = ["keyboard"];

    constructor(keyboard: Keyboard) {
        keyboard.addListener(
            BEFORE_KEYBOARD_BINDINGS,
            (event: KeydownEvent) => {
                if (isUndo(event.keyEvent) || isRedo(event.keyEvent)) {
                    event.stopPropagation();
                }
            },
        );
    }
}

/** Added to every editor session of a client whose host owns the history. */
export const hostOwnedHistoryKeysModule = {
    __init__: ["hostOwnedHistoryKeys"],
    hostOwnedHistoryKeys: ["type", HostOwnedHistoryKeys],
};
