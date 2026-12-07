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
 * Mirrors upstream's on-disk `domainStory`, carrying the metadata the
 * diagram-js registry does not hold. `version` is the format the story was read
 * from (`UNKNOWN_EGN_VERSION` when unknown); exports write "4.0.0".
 */
export interface DomainStory {
    businessObjects: BusinessObject[];
    description: string;
    version: string;
    title: string;
    scope?: Scope;
}
