import { LabelEntry } from "./labelEntry";

export interface WorkObjectLabelEntry extends LabelEntry {
    /** The artwork as a data URL that an `<img>` can load. */
    readonly icon?: string;
}
