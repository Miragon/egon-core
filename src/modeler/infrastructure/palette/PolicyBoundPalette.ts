import type Canvas from "diagram-js/lib/core/Canvas";
import type EventBus from "diagram-js/lib/core/EventBus";
import Palette from "diagram-js/lib/features/palette/Palette";

import { allowsWhileReadOnly } from "../../domain/model/ReadOnlyPolicy";
import type { EditorReadOnly } from "../read-only/EditorReadOnly";

/**
 * diagram-js's palette, which on a read-only story acts only for the entries
 * the domain story allows then (ADR EDT-11). A subclass, because diagram-js's
 * own event names the entry without its id, by which it is allowed.
 */
export class PolicyBoundPalette extends Palette {
    static override $inject: string[] = [
        "eventBus",
        "canvas",
        "editorReadOnly",
    ];

    constructor(
        eventBus: EventBus,
        canvas: Canvas,
        private readonly readOnly: EditorReadOnly,
    ) {
        super(eventBus, canvas);
    }

    override triggerEntry(
        entryId: string,
        action: string,
        event: MouseEvent,
        autoActivate?: boolean,
    ): unknown {
        if (
            this.readOnly.current &&
            !allowsWhileReadOnly("paletteEntry", entryId)
        ) {
            // Else the browser drags the entry's picture over the page.
            event.preventDefault();
            return undefined;
        }
        return super.triggerEntry(entryId, action, event, autoActivate);
    }
}
