import type { DomainStoryDocument } from "./DomainStoryDocument";
import { compareByCodePoint } from "./codePointOrder";
import { compareElementIds } from "./elementId";
import { StoryDocumentRefusal } from "./storyDocumentRefusal";
import { KNOWN_FIELD_ORDER, type FieldOrderLevel } from "./unknownFields";

/**
 * The text of a story document, as the collaborative-modeler contract passes
 * it. Which JSON shapes are importable is the import's decision, so any JSON
 * value is read here and only text that is not JSON is rejected.
 *
 * @throws StoryDocumentRefusal for text that is not JSON.
 */
export function parseStoryDocumentText(text: string): unknown {
    try {
        return JSON.parse(text);
    } catch {
        throw new StoryDocumentRefusal(
            "invalid-json",
            [],
            "The text is not a story document: it is not JSON",
        );
    }
}

/**
 * The canonical text of a story document (ADR DOC-5): its bytes depend only
 * on the JSON value of the document, never on the runtime or on the key
 * order of the text it was imported from. `JSON.stringify` cannot write it,
 * because objects list integer-like keys first.
 */
export function formatStoryDocumentText(document: DomainStoryDocument): string {
    return `${writeText(document, levelWriter("envelope"))}\n`;
}

type FieldRecord = Readonly<Record<string, unknown>>;

/** A value still to be written, at its indent, by its writer. */
interface PendingValue {
    readonly value: unknown;
    readonly indent: string;
    readonly write: ValueWriter;
}

/** Text as it stands, or a value whose text goes in its place. */
type TextPart = string | PendingValue;

/**
 * The parts of a value's text. A writer never writes a nested value itself:
 * it hands it back as a part, so the depth of a story document never decides
 * the depth of the call stack (ADR ARC-11).
 */
type ValueWriter = (value: unknown, indent: string) => readonly TextPart[];

const INDENT = "  ";

type StructuredFieldWriters = Readonly<Record<string, ValueWriter>>;

const WRITERS_OF_STRUCTURED_FIELDS: Readonly<
    Record<FieldOrderLevel, StructuredFieldWriters>
> = Object.freeze({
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

/**
 * Writes the parts in order with one stack of the parts still to come, and
 * joins the text once.
 */
function writeText(value: unknown, write: ValueWriter): string {
    const written: string[] = [];
    const pending: TextPart[] = [{ value, indent: "", write }];
    for (let part = pending.pop(); part !== undefined; part = pending.pop()) {
        if (typeof part === "string") {
            written.push(part);
            continue;
        }
        const parts = part.write(part.value, part.indent);
        for (let index = parts.length - 1; index >= 0; index--) {
            pending.push(parts[index]);
        }
    }
    return written.join("");
}

function levelWriter(level: FieldOrderLevel): ValueWriter {
    return (value, indent) => writeKnownThenUnknownFields(value, level, indent);
}

function listWriter(writeItem: ValueWriter): ValueWriter {
    return (value, indent) => writeList(value, indent, writeItem);
}

function writeKnownThenUnknownFields(
    value: unknown,
    level: FieldOrderLevel,
    indent: string,
): readonly TextPart[] {
    if (!isFieldRecord(value)) return writeValue(value, indent);
    const knownNames = KNOWN_FIELD_ORDER[level];
    const names = [
        ...knownNames,
        ...Object.keys(value)
            .filter((name) => !knownNames.includes(name))
            .sort(compareByCodePoint),
    ];
    const writers = WRITERS_OF_STRUCTURED_FIELDS[level];
    return fieldParts(value, names, indent, (name) =>
        hasOwnField(writers, name) ? writers[name] : writeValue,
    );
}

function writeElements(value: unknown, indent: string): readonly TextPart[] {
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

function writeInOwnOrder(value: unknown, indent: string): readonly TextPart[] {
    if (!isFieldRecord(value)) return writeValue(value, indent);
    return fieldParts(value, Object.keys(value), indent, () => writeValue);
}

/**
 * The value of an unknown field, or of a known one that holds no level: keys
 * in code-point order at every depth, so its text depends only on its JSON
 * value (ADR DOC-5).
 */
function writeValue(value: unknown, indent: string): readonly TextPart[] {
    if (Array.isArray(value)) return listParts(value, indent, writeValue);
    if (isFieldRecord(value)) {
        return fieldParts(
            value,
            Object.keys(value).sort(compareByCodePoint),
            indent,
            () => writeValue,
        );
    }
    // A list item without a value becomes null, as in `JSON.stringify`.
    return [JSON.stringify(value) ?? "null"];
}

function fieldParts(
    record: FieldRecord,
    names: readonly string[],
    indent: string,
    writerOf: (name: string) => ValueWriter,
): readonly TextPart[] {
    const innerIndent = indent + INDENT;
    const written = names.filter((name) => isWritable(record[name]));
    if (written.length === 0) return ["{}"];
    const parts: TextPart[] = ["{\n"];
    written.forEach((name, index) => {
        parts.push(
            `${index === 0 ? "" : ",\n"}${innerIndent}${JSON.stringify(name)}: `,
            { value: record[name], indent: innerIndent, write: writerOf(name) },
        );
    });
    parts.push(`\n${indent}}`);
    return parts;
}

function writeList(
    value: unknown,
    indent: string,
    writeItem: ValueWriter,
): readonly TextPart[] {
    if (!Array.isArray(value)) return writeValue(value, indent);
    return listParts(value, indent, writeItem);
}

function listParts(
    items: readonly unknown[],
    indent: string,
    writeItem: ValueWriter,
): readonly TextPart[] {
    if (items.length === 0) return ["[]"];
    const innerIndent = indent + INDENT;
    const parts: TextPart[] = ["[\n"];
    // Every index, not `forEach`, which skips a hole: `JSON.stringify`
    // writes one as null.
    for (let index = 0; index < items.length; index++) {
        parts.push(`${index === 0 ? "" : ",\n"}${innerIndent}`, {
            value: items[index],
            indent: innerIndent,
            write: writeItem,
        });
    }
    parts.push(`\n${indent}]`);
    return parts;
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
