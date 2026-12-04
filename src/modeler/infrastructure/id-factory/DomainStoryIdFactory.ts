import {
    newElementId,
    type RandomIndexSource,
} from "../../../story/domain/elementId";
import { cryptoRandomIndex } from "./cryptoRandomIndex";

// A collision is practically impossible (ADR DOC-6); this many in a row means
// the random source is broken, and looping on would hang the editor.
const MAX_DRAWS = 100;

/**
 * Hands out new element ids that no element of this diagram has, and records
 * every id the diagram already uses. The record is per instance (ADR ARC-5).
 */
export class DomainStoryIdFactory {
    // Empty, so didi does not try to inject the random source by name.
    static $inject: string[] = [];

    private readonly ids = new Set<string>();

    constructor(
        private readonly randomIndex: RandomIndexSource = cryptoRandomIndex,
    ) {}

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
