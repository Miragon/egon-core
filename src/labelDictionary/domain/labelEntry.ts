export interface LabelEntry {
    readonly label: string;
    readonly originalLabel: string;
}

export type LabelCategory = "activity" | "workObject";

export interface LabelRename {
    readonly category: LabelCategory;
    readonly originalLabel: string;
    readonly label: string;
}
