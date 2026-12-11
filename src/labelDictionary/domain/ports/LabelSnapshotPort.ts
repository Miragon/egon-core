import type { LabeledElement } from "../labeledElement";

/**
 * Hands the label dictionary projection its snapshot, built per call in
 * element registry order (ADR ARC-7). `ElementRegistryService` satisfies it
 * structurally.
 */
export interface LabelSnapshotPort {
    labeledElements(): readonly LabeledElement[];
}
