import { UNKNOWN_EGN_VERSION } from "./domainStory";
import { WRITTEN_EGN_VERSION } from "./egnExportFile";

/**
 * The non-fatal notes of an import, for hosts that show or log them: a
 * migration to the EGN version every export writes, and each connection the
 * import repair dropped (ADRs DOC-1, DOC-2). Repairs that lose no data stay
 * silent, as they do for `EgonClient`.
 *
 * @param importedVersion - the EGN version the import read the story
 *   document as, `UNKNOWN_EGN_VERSION` when it states none
 * @param removedConnectionIds - the connections the import repair dropped
 */
export function importWarnings(
    importedVersion: string,
    removedConnectionIds: readonly string[],
): string[] {
    return [
        ...migrationWarnings(importedVersion),
        ...removedConnectionIds.map(
            (id) =>
                `Dropped the connection ${id}: its source or target is not in the story document.`,
        ),
    ];
}

function migrationWarnings(importedVersion: string): string[] {
    if (importedVersion === WRITTEN_EGN_VERSION) {
        return [];
    }
    const from =
        importedVersion === UNKNOWN_EGN_VERSION
            ? "an EGN file without a version"
            : `EGN ${importedVersion}`;
    return [
        `Migrated the story document from ${from} to EGN ${WRITTEN_EGN_VERSION}.`,
    ];
}
