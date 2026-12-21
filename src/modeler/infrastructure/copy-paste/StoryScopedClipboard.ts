import type EventBus from "diagram-js/lib/core/EventBus";
import type Clipboard from "diagram-js/lib/features/clipboard/Clipboard";

/**
 * Empties the clipboard when the canvas is cleared for the next domain story.
 * What was copied holds the copied elements' own records and refers to icons
 * of the story document they came from, which the next one may not resolve
 * (ADR ICO-7); a new editor session starts with an empty clipboard too.
 */
export class StoryScopedClipboard {
    static $inject: string[] = ["eventBus", "clipboard"];

    constructor(eventBus: EventBus, clipboard: Clipboard) {
        // `clear()` returns what was copied, and a listener that returns a
        // value stops `diagram.clear` before the canvas removes its elements.
        eventBus.on("diagram.clear", () => {
            clipboard.clear();
        });
    }
}
