import {
    jsonPointer,
    nameBesideJsonPointers,
    type DerivedIdentifier,
} from "../../shared/domain/derivedIdentifier";

/**
 * What the text merge names a conflict by (ADR DOC-7): an element by its id,
 * any other value by the JSON Pointer to its field. Keys and icon names may
 * hold any character, so two different conflicts never share a name
 * (ADR ARC-12).
 */
export type MergeConflictName = DerivedIdentifier<"mergeConflictName">;

/** The id itself, unless it is spelled like a pointer; then behind a "~". */
export function elementConflictName(id: string): MergeConflictName {
    return nameBesideJsonPointers(id);
}

/** The keys from the story document down to the field, as a JSON Pointer. */
export function fieldConflictName(path: readonly string[]): MergeConflictName {
    return jsonPointer(path);
}
