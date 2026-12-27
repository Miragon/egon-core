import {
    DomainStory,
    ImportedScope,
    ImportedStoryMetadata,
    UNKNOWN_EGN_VERSION,
} from "./domainStory";
import {
    validateElements,
    type ElementRecordFields,
    type ValueAsRead,
} from "./elementRecordValidation";
import { IconSetExportConfiguration } from "./iconSet";
import { assertNestedWithinBound, defineField } from "./jsonValue";
import {
    asOptionalRecord,
    assertString,
    fieldAt,
    nameOfFieldAt,
    optionalString,
    refuse,
    requireRecord,
    WHOLE_DOCUMENT,
    type FieldRecord,
    type StoryDocumentField,
} from "./storyDocumentField";
import { JSON_TEXT, StoryDocumentRefusal } from "./storyDocumentRefusal";
import {
    copyImportedElementRecord,
    readUnknownFields,
    StoryDocumentUnknownFields,
} from "./unknownFields";

/**
 * Normalizes every on-disk EGN shape into one `{ iconSet, domainStory }`
 * pair. The shapes Egon.io has written are:
 *
 * - v4.0.0: `{ iconSet, domainStory: { businessObjects, … } }`
 * - ≤3.0.0: `{ domain, dst: [ …elements, {info}, {version} ] }`
 * - v1.x: `domain` and `dst` are JSON *strings*, not objects.
 * - bare legacy array: the top-level JSON is the element array itself.
 *
 * Anything else throws. Import parses before building a candidate editor, so a
 * file that is not a domain story leaves the active diagram intact.
 */

/** The content of a domain story as read, before any field is checked. */
interface StoryAsRead {
    readonly elements: readonly ValueAsRead[];
    readonly title: ValueAsRead;
    readonly description: ValueAsRead;
    readonly version: ValueAsRead;
    /** Undefined where the story document has no such field. */
    readonly scope: ValueAsRead | undefined;
}

/** What messages call a domain story, wherever an older format has it. */
const STORY_NAME = "domainStory";
const ELEMENTS_NAME = "domainStory.businessObjects";

/** Treats only `null`/`undefined` as absent — "", 0 and [] are present. */
function isPresent(value: unknown): boolean {
    return value !== undefined && value !== null;
}

/**
 * The icon set is the string-decoded `{ name?, actors,
 * workObjects }` object, or `undefined` for the oldest files, which carry none.
 * The unknown fields are those of every level the file has (ADR DOC-4).
 *
 * @param root where `parsed` stands: a story document handed over as JSON
 * text lies inside that text.
 */
export function parseEgn(
    parsed: unknown,
    root: StoryDocumentField = WHOLE_DOCUMENT,
): {
    iconSet: IconSetExportConfiguration | undefined;
    domainStory: DomainStory;
    unknownFields: StoryDocumentUnknownFields;
    fieldOfElement: ElementRecordFields;
} {
    const iconSetAsRead = readIconSetRecord(parsed, root);
    const iconSet =
        iconSetAsRead &&
        validateIconSetConfiguration(iconSetAsRead.record, iconSetAsRead.field);
    const story = readStory(parsed, root);

    const metadata = validatedMetadata(story);
    const { records, fieldOf } = validateElements(story.elements);

    return {
        iconSet,
        domainStory: { businessObjects: records, ...metadata },
        unknownFields: readStoryDocumentUnknownFields(
            parsed,
            iconSetAsRead?.record,
        ),
        fieldOfElement: fieldOf,
    };
}

/**
 * Reads `iconSet` (v4), `domain` (legacy) or `config` (oldest), newest first.
 * Without `config`, the oldest files would import, and re-export, an empty icon
 * set. Older keys were written as JSON text, so strings are decoded here.
 */
function readIconSetRecord(
    parsed: unknown,
    root: StoryDocumentField,
):
    | { readonly record: FieldRecord; readonly field: StoryDocumentField }
    | undefined {
    const envelope = asOptionalRecord(parsed);
    const key = ["iconSet", "domain", "config"].find((name) =>
        isPresent(envelope?.[name]),
    );
    if (envelope === undefined || key === undefined) return undefined;
    const { value, field } = decodedLevel(envelope[key], {
        name: "iconSet",
        path: fieldAt(root, key).path,
    });
    return { record: requireRecord(value, field), field };
}

function validateIconSetConfiguration(
    configuration: FieldRecord,
    field: StoryDocumentField,
): IconSetExportConfiguration {
    const name = optionalString(configuration, "name", field) ?? "";
    const actors = validateIconDictionary(
        configuration["actors"],
        fieldAt(field, "actors"),
    );
    const workObjects = validateIconDictionary(
        configuration["workObjects"],
        fieldAt(field, "workObjects"),
    );

    return { name, actors, workObjects };
}

function validateIconDictionary(
    value: unknown,
    field: StoryDocumentField,
): Record<string, string> {
    const source = requireRecord(value, field);
    const result: Record<string, string> = {};
    for (const name of Object.keys(source)) {
        const artwork = source[name];
        if (typeof artwork !== "string") {
            refuse(
                "not-a-string",
                {
                    name: `${field.name}[${JSON.stringify(name)}]`,
                    path: fieldAt(field, name).path,
                },
                "expected an icon source string",
            );
        }
        defineField(result, name, artwork);
    }
    return result;
}

/**
 * Prefers the v4 `domainStory` object over the legacy `dst` array. Title
 * defaults to "": upstream derives it from the filename, which this layer
 * lacks.
 *
 * @throws StoryDocumentRefusal on an unknown shape: a silent empty story
 * would let import wipe the current diagram.
 */
function readStory(parsed: unknown, root: StoryDocumentField): StoryAsRead {
    // Neither key: the only remaining known shape is the bare element array.
    const envelope = asOptionalRecord(parsed);
    const key = storyContentKey(envelope);
    if (envelope === undefined || key === undefined) {
        if (!Array.isArray(parsed)) return refuseFormat(root);
        return readBareArray(parsed, root);
    }

    const content = envelope[key];
    const field = { name: STORY_NAME, path: fieldAt(root, key).path };
    const record = asDomainStoryRecord(content);
    if (record) return readStoryRecord(record, field);

    // v1.x stored `dst` as a JSON string — decode before iterating.
    const decoded = decodedLevel(content, field);
    if (!Array.isArray(decoded.value)) return refuseFormat(decoded.field);
    return readElementArray(decoded.value, decoded.field);
}

function readStoryRecord(
    record: DomainStoryRecord,
    field: StoryDocumentField,
): StoryAsRead {
    const elementsField = fieldAt(field, "businessObjects");
    const stated = (key: string, whenMissing: string): ValueAsRead => ({
        value: hasOwn(record, key) ? record[key] : whenMissing,
        field: fieldAt(field, key),
    });
    return {
        // Not `map`, which keeps a hole a host left in its list.
        elements: record.businessObjects.flatMap((value, index) => [
            { value, field: fieldAt(elementsField, index) },
        ]),
        title: stated("title", ""),
        description: stated("description", ""),
        version: stated("version", UNKNOWN_EGN_VERSION),
        scope: hasOwn(record, "scope")
            ? { value: record["scope"], field: fieldAt(field, "scope") }
            : undefined,
    };
}

/**
 * A level exists only where the file has it as an object: a bare element
 * array has no envelope, and a legacy `dst` array no domain story or scope.
 * Runs after validation, so `scope` is an object wherever it is present.
 */
function readStoryDocumentUnknownFields(
    parsed: unknown,
    iconSetRecord: FieldRecord | undefined,
): StoryDocumentUnknownFields {
    const envelope = asOptionalRecord(parsed);
    const key = storyContentKey(envelope);
    const domainStory = key && asDomainStoryRecord(envelope?.[key]);
    return {
        envelope: readUnknownFields("envelope", envelope),
        domainStory: readUnknownFields("domainStory", domainStory || undefined),
        scope: readUnknownFields(
            "scope",
            asOptionalRecord(domainStory ? domainStory["scope"] : undefined),
        ),
        iconSet: readUnknownFields("iconSet", iconSetRecord),
    };
}

/** The v4 `domainStory` where the file has one, else the legacy `dst`. */
function storyContentKey(
    envelope: FieldRecord | undefined,
): string | undefined {
    return ["domainStory", "dst"].find((key) => isPresent(envelope?.[key]));
}

interface DomainStoryRecord extends FieldRecord {
    readonly businessObjects: readonly unknown[];
}

/**
 * The `domainStory` level exists only as an object with an element array; a
 * legacy `dst` array, as an array or as JSON text, has no such level.
 */
function asDomainStoryRecord(content: unknown): DomainStoryRecord | undefined {
    const record = asOptionalRecord(content);
    return Array.isArray(record?.["businessObjects"])
        ? (record as DomainStoryRecord)
        : undefined;
}

/** What the entries of a legacy element array state, the last one winning. */
interface LegacyEntries {
    readonly elements: ValueAsRead[];
    description: ValueAsRead;
    version: ValueAsRead;
}

function noLegacyEntries(array: StoryDocumentField): LegacyEntries {
    return {
        elements: [],
        description: { value: "", field: array },
        version: { value: UNKNOWN_EGN_VERSION, field: array },
    };
}

/**
 * An older format states these under other names and between other entries,
 * so the EGN 4 name counts only the elements read so far, and the path keeps
 * the place in the array.
 */
function addElement(
    entries: LegacyEntries,
    value: unknown,
    { path }: StoryDocumentField,
): void {
    const name = nameOfFieldAt(ELEMENTS_NAME, entries.elements.length);
    entries.elements.push({ value, field: { name, path } });
}

function trailer(
    entry: FieldRecord,
    key: "info" | "version",
    entryField: StoryDocumentField,
): ValueAsRead {
    const known = key === "info" ? "description" : "version";
    return {
        value: entry[key],
        field: {
            name: nameOfFieldAt(STORY_NAME, known),
            path: fieldAt(entryField, key).path,
        },
    };
}

/**
 * Legacy `dst` array walk: elements carry a `type`; the web export appends two
 * trailer objects, `{info}` (→ description) and `{version}` (→ version).
 */
function readElementArray(
    content: readonly unknown[],
    array: StoryDocumentField,
): StoryAsRead {
    const entries = noLegacyEntries(array);
    content.forEach((entry, index) => {
        const field = fieldAt(array, index);
        const record = entry as FieldRecord;
        if (hasOwn(entry, "type")) {
            // Not `Object.assign`: it would turn a `__proto__` field into
            // the record's prototype, and the parser read its fields.
            addElement(entries, copyImportedElementRecord(record), field);
        }
        if (hasOwn(entry, "info")) {
            entries.description = trailer(record, "info", field);
        }
        if (hasOwn(entry, "version")) {
            entries.version = trailer(record, "version", field);
        }
    });
    return legacyStory(entries, array);
}

/**
 * Oldest format: the file *is* the element array, with the version/info folded
 * in as sibling entries rather than trailer objects.
 */
function readBareArray(
    parsed: readonly unknown[],
    array: StoryDocumentField,
): StoryAsRead {
    const entries = noLegacyEntries(array);
    parsed.forEach((entry, index) => {
        const field = fieldAt(array, index);
        const record = asOptionalRecord(entry);
        if (record?.["type"]) {
            addElement(entries, record, field);
        } else if (record?.["version"]) {
            entries.version = trailer(record, "version", field);
        } else if (record?.["info"]) {
            entries.description = trailer(record, "info", field);
        }
    });
    return legacyStory(entries, array);
}

/** A legacy array holds no title, so the field of the empty one never shows. */
function legacyStory(
    entries: LegacyEntries,
    array: StoryDocumentField,
): StoryAsRead {
    return {
        ...entries,
        title: { value: "", field: array },
        scope: undefined,
    };
}

function refuseFormat(field: StoryDocumentField): never {
    throw new StoryDocumentRefusal(
        "unrecognized-format",
        field.path,
        "Unrecognized domain story file: expected an EGN v4 { iconSet, domainStory } object, a legacy { domain, dst } object, or a bare element array",
    );
}

function hasOwn(value: unknown, key: string): boolean {
    return value != null && Object.prototype.hasOwnProperty.call(value, key);
}

const SCOPE_FIELDS = ["granularity", "pointInTime", "domainPurity"] as const;

/**
 * `null` for the title, the description, the scope or a scope value, and a
 * scope value no `Scope` member names, are left for import repair, which
 * the text merge does not run (ADR DOC-2, DOC-7).
 */
function validatedMetadata(story: StoryAsRead): ImportedStoryMetadata {
    const title = nullableString(story.title);
    const description = nullableString(story.description);
    const { value: version, field } = story.version;
    assertString(version, field);
    const metadata = { title, description, version };
    return story.scope === undefined
        ? metadata
        : { ...metadata, scope: validatedScope(story.scope) };
}

function validatedScope({
    value,
    field,
}: ValueAsRead): ImportedScope | null | undefined {
    if (value === undefined || value === null) return value;
    const scope = requireRecord(value, field);
    const knownFields: Record<string, string | null> = {};
    for (const key of SCOPE_FIELDS) {
        if (scope[key] === undefined) continue;
        knownFields[key] = nullableString({
            value: scope[key],
            field: fieldAt(field, key),
        });
    }
    return knownFields;
}

function nullableString({ value, field }: ValueAsRead): string | null {
    if (value !== null) assertString(value, field);
    return value;
}

/**
 * Older files wrote a level of the envelope, at level 2, as JSON text, which
 * is decoded here; a level written as an object is handed back as it is.
 */
function decodedLevel(value: unknown, field: StoryDocumentField): ValueAsRead {
    if (typeof value !== "string") return { value, field };
    let decoded: unknown;
    try {
        decoded = JSON.parse(value);
    } catch {
        refuse("invalid-json", field, "invalid JSON");
    }
    const inText = { name: field.name, path: [...field.path, JSON_TEXT] };
    assertNestedWithinBound(decoded, { field: inText, level: 2 });
    return { value: decoded, field: inText };
}
