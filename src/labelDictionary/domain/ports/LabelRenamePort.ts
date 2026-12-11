import type { LabelChange } from "../labeledElement";

/**
 * Applies a resolved rename to the domain story as one undo step (ADR EDT-3,
 * ARC-7). Never called with an empty list, so a rename that changes nothing
 * leaves no history.
 */
export interface LabelRenamePort {
    rename(changes: readonly LabelChange[]): void;
}
