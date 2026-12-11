import type { LabelEntry, LabelRename } from "./labelEntry";
import type { WorkObjectLabelEntry } from "./workObjectLabelEntry";

export type { LabelCategory, LabelEntry, LabelRename } from "./labelEntry";
export type { WorkObjectLabelEntry } from "./workObjectLabelEntry";

export interface LabelDictionary {
    readonly activities: readonly LabelEntry[];
    readonly workObjects: readonly WorkObjectLabelEntry[];
}

export type LabelRenameBatch = readonly LabelRename[];
