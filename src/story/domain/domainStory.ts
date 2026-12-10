import { BusinessObject } from "./businessObject";
import { Scope } from "./scope";

/** The `version` of a story read from a file that states none. */
export const UNKNOWN_EGN_VERSION = "?";

/**
 * The imported version of an editor session that imported no story
 * document.
 */
export const NO_IMPORTED_VERSION = "";

/**
 * A scope as a story document states it, before import repair: a value may
 * be `null`, or a string no `Scope` value names, such as one a newer egon.io
 * writes.
 */
export interface ImportedScope {
    readonly granularity?: string | null;
    readonly pointInTime?: string | null;
    readonly domainPurity?: string | null;
}

/**
 * The story metadata as a story document states it, before import repair.
 * `version` is the format the story was read from (`UNKNOWN_EGN_VERSION` when
 * unknown); exports write "4.0.0".
 */
export interface ImportedStoryMetadata {
    title: string | null;
    description: string | null;
    version: string;
    scope?: ImportedScope | null;
}

/** The story metadata the editor holds after import repair. */
export interface StoryMetadata {
    readonly title: string;
    readonly description: string;
    readonly version: string;
    readonly scope?: Scope;
}

/**
 * Mirrors upstream's on-disk `domainStory`, carrying the metadata the
 * diagram-js registry does not hold.
 */
export interface DomainStory extends ImportedStoryMetadata {
    businessObjects: BusinessObject[];
}
