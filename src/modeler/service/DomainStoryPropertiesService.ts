import { NO_IMPORTED_VERSION } from "../../story/domain/domainStory";
import { Scope } from "../../story/domain/scope";
import {
    NO_UNKNOWN_FIELDS,
    StoryDocumentUnknownFields,
} from "../../story/domain/unknownFields";

/**
 * Holds story metadata the element registry cannot express (title,
 * description, scope, imported version, and the unknown fields of the story
 * document; ADR DOC-4), so export can write back what import read.
 */
export class DomainStoryPropertiesService {
    static $inject: string[] = [];

    private title = "";
    private description = "";
    private version = NO_IMPORTED_VERSION;
    private scope: Scope | undefined = undefined;
    private unknownFields: StoryDocumentUnknownFields = NO_UNKNOWN_FIELDS;

    /**
     * Overwrites the current metadata; called once per successful import. No
     * edit changes the unknown fields, icon-set edits included: only the next
     * import replaces them (ADR DOC-4).
     */
    setProperties(
        title: string,
        description: string,
        scope: Scope | undefined,
        version: string,
        unknownFields: StoryDocumentUnknownFields = NO_UNKNOWN_FIELDS,
    ): void {
        this.title = title;
        this.description = description;
        this.scope = scope;
        this.version = version;
        this.unknownFields = unknownFields;
    }

    /**
     * The version a story drawn again from its export was first imported
     * with; drawing its export recorded the version the export writes
     * (ADR ARC-8).
     */
    restoreVersion(version: string): void {
        this.version = version;
    }

    getTitle(): string {
        return this.title;
    }

    getDescription(): string {
        return this.description;
    }

    getScope(): Scope | undefined {
        return this.scope;
    }

    getVersion(): string {
        return this.version;
    }

    getUnknownFields(): StoryDocumentUnknownFields {
        return this.unknownFields;
    }
}
