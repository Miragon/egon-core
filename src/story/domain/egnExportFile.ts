import { DomainStory } from "./domainStory";
import { IconSetExportConfiguration } from "./iconSet";

/** The only EGN version an export writes (ADR DOC-1). */
export const WRITTEN_EGN_VERSION = "4.0.0";

/**
 * The EGN v4.0.0 envelope: `JSON.stringify` of an instance yields exactly the
 * `{ iconSet, domainStory }` file Egon.io reads and writes.
 */
export class EgnExportFile {
    constructor(
        readonly iconSet: IconSetExportConfiguration,
        readonly domainStory: DomainStory,
    ) {}
}
