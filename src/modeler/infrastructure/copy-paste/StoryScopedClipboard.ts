import type EventBus from "diagram-js/lib/core/EventBus";
import type Clipboard from "diagram-js/lib/features/clipboard/Clipboard";
import { listen } from "../../../shared/infrastructure/eventBusListeners";

/**
 * Empties the clipboard when the canvas is cleared for the next domain story.
 * What was copied holds the copied elements' own records and refers to icons
 * of the story document they came from, which the next one may not resolve
 * (ADR ICO-7); a new editor session starts with an empty clipboard too.
 */
export class StoryScopedClipboard {
    static $inject: string[] = ["eventBus", "clipboard"];

    constructor(eventBus: EventBus, clipboard: Clipboard) {
        listen(eventBus, "diagram.clear", () => {
            clipboard.clear();
        });
    }
}
