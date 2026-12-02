import { WRITTEN_EGN_VERSION } from "./egnExportFile";

/**
 * The non-fatal notes of an import, for hosts that show or log them: a
 * migration to the EGN version every export writes, and each connection the
 * import repair dropped (ADRs DOC-1, DOC-2). Repairs that lose no data stay
 * silent, as they do for `EgonClient`.
 *
 * @param parsedDocument - the JSON value of the imported text, as the
 *   import received it
 * @param removedConnectionIds - the connections the import repair dropped
 */
export function importWarnings(
    parsedDocument: unknown,
    removedConnectionIds: readonly string[],
): string[] {
    return [
        ...migrationWarnings(parsedDocument),
        ...removedConnectionIds.map(
            (id) =>
                `Dropped the connection ${id}: its source or target is not in the story document.`,
        ),
    ];
}

function migrationWarnings(parsedDocument: unknown): string[] {
    const statedVersion = statedEgnVersion(parsedDocument);
    if (statedVersion === WRITTEN_EGN_VERSION) {
        return [];
    }
    const from =
        statedVersion === undefined
            ? "an EGN file without a version"
            : `EGN ${statedVersion}`;
    return [
        `Migrated the story document from ${from} to EGN ${WRITTEN_EGN_VERSION}.`,
    ];
}

/**
 * The version a story document says it was written in: `domainStory.version`
 * in a v4 envelope, a `{ version }` entry among the legacy elements, which
 * v1.x files wrote as JSON text, or in a bare element array.
 */
function statedEgnVersion(parsedDocument: unknown): string | undefined {
    if (Array.isArray(parsedDocument)) {
        return versionEntryOf(parsedDocument);
    }
    const envelope = asRecord(parsedDocument);
    const domainStory = asRecord(envelope?.["domainStory"]);
    if (domainStory) {
        return asString(domainStory["version"]);
    }
    return versionEntryOf(legacyElements(envelope?.["dst"]));
}

function legacyElements(dst: unknown): unknown {
    if (typeof dst !== "string") {
        return dst;
    }
    try {
        return JSON.parse(dst);
    } catch {
        // The import rejects such a file; a warning needs no version then.
        return undefined;
    }
}

function versionEntryOf(elements: unknown): string | undefined {
    if (!Array.isArray(elements)) {
        return undefined;
    }
    for (const element of elements) {
        const version = asString(asRecord(element)?.["version"]);
        if (version !== undefined) {
            return version;
        }
    }
    return undefined;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
    return value !== null && typeof value === "object"
        ? (value as Record<string, unknown>)
        : undefined;
}

function asString(value: unknown): string | undefined {
    return typeof value === "string" ? value : undefined;
}
