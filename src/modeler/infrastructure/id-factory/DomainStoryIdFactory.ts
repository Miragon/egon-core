import {
    newElementId,
    type RandomIndexSource,
} from "../../../story/domain/elementId";

/** The didi token of the random source, so a spec can fix the draws. */
export const ELEMENT_ID_RANDOM_INDEX = "elementIdRandomIndex";

// A collision is practically impossible (ADR DOC-6); this many in a row means
// the random source is broken, and looping on would hang the editor.
const MAX_DRAWS = 100;

/**
 * Hands out new element ids that are not yet taken in this editor session:
 * not registered on import or creation, and not handed out before, even if
 * that element was deleted since. The record is per instance (ADR ARC-5).
 */
export class DomainStoryIdFactory {
    static $inject: string[] = [ELEMENT_ID_RANDOM_INDEX];

    private readonly ids = new Set<string>();

    constructor(private readonly randomIndex: RandomIndexSource) {}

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
