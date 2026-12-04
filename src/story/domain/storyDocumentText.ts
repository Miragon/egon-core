import type { DomainStoryDocument } from "./DomainStoryDocument";
import { compareElementIds } from "./elementId";
import { KNOWN_FIELD_ORDER, type FieldOrderLevel } from "./unknownFields";

/**
 * The text of a story document, as the collaborative-modeler contract passes
 * it. Which JSON shapes are importable is the import's decision, so any JSON
 * value is read here and only text that is not JSON is rejected.
 */
export function parseStoryDocumentText(text: string): unknown {
    try {
        return JSON.parse(text);
    } catch {
        throw new Error("The text is not a story document: it is not JSON");
    }
}

/**
 * The canonical text of a story document (ADR DOC-5): its bytes depend only
 * on the JSON value of the document, never on the runtime or on the key
 * order of the text it was imported from. `JSON.stringify` cannot write it,
 * because objects list integer-like keys first.
 */
export function formatStoryDocumentText(document: DomainStoryDocument): string {
    return `${writeLevel(document, "envelope", "")}\n`;
}

type FieldRecord = Readonly<Record<string, unknown>>;
type ValueWriter = (value: unknown, indent: string) => string;

const INDENT = "  ";

/** Field names follow the code-point order of element ids (ADR DOC-1). */
const compareFieldNames = compareElementIds;

type NestedWriters = Readonly<Record<string, ValueWriter>>;

/** The known fields whose values are a level of their own, or keep an order. */
const NESTED_WRITERS: Readonly<Record<FieldOrderLevel, NestedWriters>> =
    Object.freeze({
        envelope: Object.freeze({
            iconSet: levelWriter("iconSet"),
            domainStory: levelWriter("domainStory"),
        }),
        domainStory: Object.freeze({
            businessObjects: writeElements,
            scope: levelWriter("scope"),
        }),
        scope: Object.freeze({}),
        // The dictionaries are the palette, so their order is the user's
        // (ADR ICO-3).
        iconSet: Object.freeze({
            actors: writeInOwnOrder,
            workObjects: writeInOwnOrder,
        }),
        element: Object.freeze({
            waypoints: listWriter(levelWriter("waypoint")),
        }),
        waypoint: Object.freeze({
            original: levelWriter("waypointOriginal"),
        }),
        waypointOriginal: Object.freeze({}),
    });

function levelWriter(level: FieldOrderLevel): ValueWriter {
    return (value, indent) => writeLevel(value, level, indent);
}

function listWriter(writeItem: ValueWriter): ValueWriter {
    return (value, indent) => writeList(value, indent, writeItem);
}

/** The known fields in their fixed order, then the unknown ones in code-point order. */
function writeLevel(
    value: unknown,
    level: FieldOrderLevel,
    indent: string,
): string {
    if (!isFieldRecord(value)) return writeValue(value, indent);
    const knownNames = KNOWN_FIELD_ORDER[level];
    const names = [
        ...knownNames.filter((name) => hasOwnField(value, name)),
        ...Object.keys(value)
            .filter((name) => !knownNames.includes(name))
            .sort(compareFieldNames),
    ];
    const writers = NESTED_WRITERS[level];
    return writeFields(value, names, indent, (name) =>
        hasOwnField(writers, name) ? writers[name] : writeValue,
    );
}

function writeElements(value: unknown, indent: string): string {
    const elements = Array.isArray(value)
        ? [...value].sort((left, right) =>
              compareElementIds(elementId(left), elementId(right)),
          )
        : value;
    return writeList(elements, indent, levelWriter("element"));
}

function elementId(element: unknown): string {
    const id = isFieldRecord(element) ? element["id"] : undefined;
    return typeof id === "string" ? id : "";
}

function writeInOwnOrder(value: unknown, indent: string): string {
    if (!isFieldRecord(value)) return writeValue(value, indent);
    return writeFields(value, Object.keys(value), indent, () => writeValue);
}

/**
 * The value of an unknown field, or of a known one that holds no level: keys
 * in code-point order at every depth, so its text depends only on its JSON
 * value (ADR DOC-5).
 */
function writeValue(value: unknown, indent: string): string {
    if (Array.isArray(value)) return writeList(value, indent, writeValue);
    if (isFieldRecord(value)) {
        return writeFields(
            value,
            Object.keys(value).sort(compareFieldNames),
            indent,
            () => writeValue,
        );
    }
    // A list item without a value becomes null, as in `JSON.stringify`.
    return JSON.stringify(value) ?? "null";
}

function writeFields(
    record: FieldRecord,
    names: readonly string[],
    indent: string,
    writerOf: (name: string) => ValueWriter,
): string {
    const innerIndent = indent + INDENT;
    const lines = names
        .filter((name) => isWritable(record[name]))
        .map(
            (name) =>
                `${innerIndent}${JSON.stringify(name)}: ${writerOf(name)(record[name], innerIndent)}`,
        );
    return lines.length === 0 ? "{}" : `{\n${lines.join(",\n")}\n${indent}}`;
}

function writeList(
    value: unknown,
    indent: string,
    writeItem: ValueWriter,
): string {
    if (!Array.isArray(value)) return writeValue(value, indent);
    if (value.length === 0) return "[]";
    const innerIndent = indent + INDENT;
    const lines = value.map(
        (item) => `${innerIndent}${writeItem(item, innerIndent)}`,
    );
    return `[\n${lines.join(",\n")}\n${indent}]`;
}

/** A field without a value is left out, as `JSON.stringify` leaves it out. */
function isWritable(value: unknown): boolean {
    return value !== undefined;
}

/** Not `in`: a field named like an `Object.prototype` member is no field. */
function hasOwnField(record: object, name: string): boolean {
    return Object.prototype.hasOwnProperty.call(record, name);
}

function isFieldRecord(value: unknown): value is FieldRecord {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
