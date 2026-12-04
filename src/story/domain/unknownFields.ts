/**
 * The fields of one level of a story document that the core does not read.
 * An import keeps them and an export writes them back unchanged (ADR DOC-4).
 * They are JSON data: the core never reads, changes or checks them.
 */
export type UnknownFields = Readonly<Record<string, unknown>>;

/**
 * The unknown fields of the levels that exist once per story document.
 * Elements and waypoints carry theirs in their own records.
 */
export interface StoryDocumentUnknownFields {
    readonly envelope: UnknownFields;
    readonly domainStory: UnknownFields;
    readonly scope: UnknownFields;
    readonly iconSet: UnknownFields;
}

export type StoryDocumentLevel =
    keyof StoryDocumentUnknownFields | "waypoint" | "waypointOriginal";

type FieldRecord = Readonly<Record<string, unknown>>;

/**
 * Every field the parser reads at a level, in any EGN version, in the order
 * the canonical text writes them (ADR DOC-5). The legacy envelope keys are
 * known, because an import converts them and a v4 export must not write them
 * back.
 */
const KNOWN_FIELDS: Readonly<Record<StoryDocumentLevel, readonly string[]>> =
    Object.freeze({
        envelope: Object.freeze([
            "iconSet",
            "domainStory",
            "domain",
            "dst",
            "config",
        ]),
        domainStory: Object.freeze([
            "businessObjects",
            "title",
            "description",
            "version",
            "scope",
        ]),
        scope: Object.freeze(["granularity", "pointInTime", "domainPurity"]),
        iconSet: Object.freeze(["name", "actors", "workObjects"]),
        waypoint: Object.freeze(["x", "y", "original"]),
        waypointOriginal: Object.freeze(["x", "y"]),
    });

/** BPMN moddle leftovers that v1.3.0–4.0.0 files still carry. */
export const BPMN_PROPERTIES: readonly string[] = Object.freeze([
    "$type",
    "$descriptor",
    "di",
]);

/** The bpmn-js leftovers and the inverse of `parent` (ADR DOC-1, DOC-2). */
const STRIPPED_ELEMENT_FIELDS: readonly string[] = Object.freeze([
    ...BPMN_PROPERTIES,
    "children",
]);

/**
 * Every field the editor reads or writes on an element record, in the order
 * the canonical text writes them (ADR DOC-5): what it is, its words, its
 * place in the story's sequence, its route, its placement, its color and its
 * group.
 */
const KNOWN_ELEMENT_FIELDS: readonly string[] = Object.freeze([
    "id",
    "type",
    "name",
    "text",
    "number",
    "multipleNumberAllowed",
    "source",
    "target",
    "waypoints",
    "x",
    "y",
    "width",
    "height",
    "pickedColor",
    "parent",
]);

export type FieldOrderLevel = StoryDocumentLevel | "element";

/** The known fields of each level in the order the canonical text writes them. */
export const KNOWN_FIELD_ORDER: Readonly<
    Record<FieldOrderLevel, readonly string[]>
> = Object.freeze({ ...KNOWN_FIELDS, element: KNOWN_ELEMENT_FIELDS });

/** What diagram-js keeps on a live element, never part of its record. */
const BOOKKEEPING_FIELDS: readonly string[] = Object.freeze([
    "businessObject",
    "get",
    "set",
    "$instanceOf",
    "incoming",
    "outgoing",
    "attachers",
    "host",
    "labels",
]);

export const NO_UNKNOWN_FIELDS: StoryDocumentUnknownFields = Object.freeze({
    envelope: Object.freeze({}),
    domainStory: Object.freeze({}),
    scope: Object.freeze({}),
    iconSet: Object.freeze({}),
});

/**
 * A deep copy, so a host that changes the document it imported changes
 * nothing in the editor. `undefined` stands for a level the story document
 * does not have, which has nothing to keep.
 */
export function readUnknownFields(
    level: StoryDocumentLevel,
    record: FieldRecord | undefined,
): UnknownFields {
    return copyFieldsExcept(record ?? {}, KNOWN_FIELDS[level]);
}

/**
 * The known fields first, then the unknown ones. An unknown field never
 * replaces a known field, because the known fields are the editor's state;
 * a field the export writes counts as known even if its level does not list
 * it.
 */
export function writeUnknownFields<T extends object>(
    level: StoryDocumentLevel,
    knownFields: T,
    unknownFields: UnknownFields,
): T {
    return appendFields(knownFields, unknownFields, KNOWN_FIELDS[level]);
}

/**
 * An element that replaces another in place, such as an actor whose icon
 * changes, is the same element to the user: it gets the known fields it is
 * given, then the unknown fields of the element it replaces (ADR DOC-4).
 */
export function replacementElementRecord<T extends object>(
    knownFields: T,
    replacedRecord: FieldRecord,
): T {
    const unknownFields = copyFieldsExcept(replacedRecord, [
        ...KNOWN_ELEMENT_FIELDS,
        ...STRIPPED_ELEMENT_FIELDS,
        ...BOOKKEEPING_FIELDS,
    ]);
    return appendFields(knownFields, unknownFields, []);
}

function appendFields<T extends object>(
    knownFields: T,
    unknownFields: UnknownFields,
    knownNames: readonly string[],
): T {
    const written = { ...knownFields } as Record<string, unknown>;
    for (const name of Object.keys(unknownFields)) {
        if (
            !knownNames.includes(name) &&
            !Object.prototype.hasOwnProperty.call(written, name)
        ) {
            defineField(written, name, unknownFields[name]);
        }
    }
    return written as T;
}

/**
 * An imported element record keeps every field, unknown ones included; the
 * keys import repair strips are removed by the repair itself (ADR DOC-2).
 */
export function copyImportedElementRecord(
    record: FieldRecord,
): Record<string, unknown> {
    return copyFieldsExcept(record, BOOKKEEPING_FIELDS);
}

/**
 * A validated waypoint keeps every field in source order, so an untouched
 * import → export stays byte-stable. diagram-js gets this record as its point and
 * moves it in place, which carries the unknown fields along.
 */
export function copyImportedWaypointRecord(
    record: FieldRecord,
): Record<string, unknown> {
    return copyFieldsExcept(record, []);
}

/** A shallow copy of a live record, as an export writes it (ADR DOC-1). */
export function exportedElementRecord(
    record: FieldRecord,
): Record<string, unknown> {
    const exported: Record<string, unknown> = {};
    for (const name of Object.keys(record)) {
        if (
            !STRIPPED_ELEMENT_FIELDS.includes(name) &&
            !BOOKKEEPING_FIELDS.includes(name)
        ) {
            defineField(exported, name, record[name]);
        }
    }
    return exported;
}

function copyFieldsExcept(
    record: FieldRecord,
    excluded: readonly string[],
): Record<string, unknown> {
    const copy: Record<string, unknown> = {};
    for (const name of Object.keys(record)) {
        if (!excluded.includes(name)) {
            defineField(copy, name, deepCopy(record[name]));
        }
    }
    return copy;
}

function deepCopy(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(deepCopy);
    if (value === null || typeof value !== "object") return value;
    return copyFieldsExcept(value as FieldRecord, []);
}

/** Assignment would turn a `__proto__` field into a prototype change. */
function defineField(
    target: Record<string, unknown>,
    name: string,
    value: unknown,
): void {
    Object.defineProperty(target, name, {
        value,
        enumerable: true,
        writable: true,
        configurable: true,
    });
}
