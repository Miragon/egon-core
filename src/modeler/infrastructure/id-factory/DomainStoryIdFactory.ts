import type EventBus from "diagram-js/lib/core/EventBus";

import {
    newElementId,
    type RandomIndexSource,
} from "../../../story/domain/elementId";
import { listen } from "../../../shared/infrastructure/eventBusListeners";

/** The didi token of the random source, so a spec can fix the draws. */
export const ELEMENT_ID_RANDOM_INDEX = "elementIdRandomIndex";

// A collision is practically impossible (ADR DOC-6); this many in a row means
// the random source is broken, and looping on would hang the editor.
const MAX_DRAWS = 100;

/**
 * Hands out new element ids that are not yet taken in the domain story drawn
 * since the canvas was last cleared: not registered on import or creation,
 * and not handed out since, even if that element was deleted since
 * (ADR DOC-6). The record is per instance (ADR ARC-5).
 */
export class DomainStoryIdFactory {
    static $inject: string[] = [ELEMENT_ID_RANDOM_INDEX, "eventBus"];

    private readonly ids = new Set<string>();

    constructor(
        private readonly randomIndex: RandomIndexSource,
        eventBus: EventBus,
    ) {
        // An import applied in place (ADR ARC-8) clears the canvas and the
        // undo history that could bring a deleted element back, so the ids of
        // the replaced story are free again, as in a fresh client; the next
        // story registers its own ids as it is drawn (ADR DOC-6).
        listen(eventBus, "diagram.clear", () => this.ids.clear());
    }

    getId(prefix: string): string {
        for (let draw = 0; draw < MAX_DRAWS; draw++) {
            const id = newElementId(prefix, this.randomIndex);
            if (!this.ids.has(id)) {
                this.ids.add(id);
                return id;
            }
        }
        throw new Error(
            `no free element id after ${MAX_DRAWS} draws; the random source is broken`,
        );
    }

    registerId(id: string): void {
        this.ids.add(id);
    }
}
