import {
    DomainStory,
    ImportedScope,
    UNKNOWN_EGN_VERSION,
} from "../domain/domainStory";
import { BusinessObject } from "../domain/businessObject";
import { FileConfiguration } from "../../iconSet/service";
import {
    isActivity,
    isConnection,
    isDomainStoryElement,
} from "../domain/elementPredicates";
import {
    copyImportedElementRecord,
    copyImportedWaypointRecord,
    readUnknownFields,
    StoryDocumentUnknownFields,
} from "../domain/unknownFields";

interface ImportRecord extends Record<string, unknown> {
    iconSet?: unknown;
    domain?: unknown;
    config?: unknown;
    actors?: unknown;
    workObjects?: unknown;
    dst?: unknown;
    domainStory?: unknown;
    businessObjects?: unknown;
    version?: unknown;
    description?: unknown;
    title?: unknown;
    scope?: unknown;
    info?: unknown;
    id?: unknown;
    type?: unknown;
    name?: unknown;
    text?: unknown;
    pickedColor?: unknown;
    parent?: unknown;
    children?: unknown;
    number?: unknown;
    multipleNumberAllowed?: unknown;
    x?: unknown;
    y?: unknown;
    width?: unknown;
    height?: unknown;
    source?: unknown;
    target?: unknown;
    waypoints?: unknown;
    original?: unknown;
    granularity?: unknown;
    pointInTime?: unknown;
    domainPurity?: unknown;
}

/**
 * Normalizes every on-disk EGN shape into one `{ iconSetConfiguration,
 * domainStory }` pair. The shapes Egon.io has written are:
 *
 * - v4.0.0: `{ iconSet, domainStory: { businessObjects, … } }`
 * - ≤3.0.0: `{ domain, dst: [ …elements, {info}, {version} ] }`
 * - v1.x: `domain` and `dst` are JSON *strings*, not objects.
 * - bare legacy array: the top-level JSON is the element array itself.
 *
 * Anything else throws. Import parses before building a candidate editor, so a
 * file that is not a domain story leaves the active diagram intact.
 */

/** Treats only `null`/`undefined` as absent — "", 0 and [] are present. */
function isPresent(value: unknown): boolean {
    return value !== undefined && value !== null;
}

/**
 * The icon-set configuration is the string-decoded `{ name?, actors,
 * workObjects }` object, or `undefined` for the oldest files, which carry none.
 * The unknown fields are those of every level the file has (ADR DOC-4).
 */
export function parseExportFile(parsed: unknown): {
    iconSetConfiguration: FileConfiguration | undefined;
    domainStory: DomainStory;
    unknownFields: StoryDocumentUnknownFields;
} {
    const iconSetRecord = readIconSetRecord(parsed);
    const iconSetConfiguration =
        iconSetRecord && validateIconSetConfiguration(iconSetRecord);
    const domainStory = extractDomainStory(parsed);

    validateMetadata(domainStory);
    domainStory.businessObjects = validateElements(domainStory.businessObjects);

    return {
        iconSetConfiguration,
        domainStory,
        unknownFields: readStoryDocumentUnknownFields(parsed, iconSetRecord),
    };
}

/**
 * Reads `iconSet` (v4), `domain` (legacy) or `config` (oldest), newest first.
 * Without `config`, the oldest files would import, and re-export, an empty icon
 * set. Older keys were written as JSON text, so strings are decoded here.
 */
export function extractIconSetConfiguration(
    parsed: unknown,
): FileConfiguration | undefined {
    const iconSetRecord = readIconSetRecord(parsed);
    return iconSetRecord && validateIconSetConfiguration(iconSetRecord);
}

function readIconSetRecord(parsed: unknown): ImportRecord | undefined {
    const envelope = asOptionalRecord(parsed);
    const raw = envelope
        ? [envelope.iconSet, envelope.domain, envelope.config].find(isPresent)
        : undefined;
    if (!isPresent(raw)) {
        return undefined;
    }
    const decoded = typeof raw === "string" ? parseJson(raw, "iconSet") : raw;
    return requireRecord(decoded, "iconSet");
}

function validateIconSetConfiguration(
    configuration: ImportRecord,
): FileConfiguration {
    const name = optionalString(configuration, "name", "iconSet.name") ?? "";
    const actors = validateIconDictionary(
        configuration.actors,
        "iconSet.actors",
    );
    const workObjects = validateIconDictionary(
        configuration.workObjects,
        "iconSet.workObjects",
    );

    return { name, actors, workObjects };
}

/**
 * Prefers the v4 `domainStory` object over the legacy `dst` array. Title
 * defaults to "": upstream derives it from the filename, which this layer
 * lacks.
 *
 * @throws Error on an unknown shape: a silent empty story would let import wipe
 * the current diagram.
 */
export function extractDomainStory(parsed: unknown): DomainStory {
    const domainStory: DomainStory = {
        businessObjects: [],
        version: UNKNOWN_EGN_VERSION,
        description: "",
        title: "",
    };

    // Neither key: the only remaining known shape is the bare element array.
    const envelope = asOptionalRecord(parsed);
    if (!isPresent(envelope?.dst) && !isPresent(envelope?.domainStory)) {
        if (!Array.isArray(parsed)) {
            throw unrecognizedFormatError();
        }
        return extractFromBareArray(parsed, domainStory);
    }

    let content = readStoryContent(envelope);

    const contentRecord = readDomainStoryRecord(content);
    if (contentRecord) {
        domainStory.businessObjects =
            contentRecord.businessObjects as BusinessObject[];
        if (hasOwn(contentRecord, "version")) {
            domainStory.version = contentRecord.version as string;
        }
        if (hasOwn(contentRecord, "description")) {
            domainStory.description = contentRecord.description as string;
        }
        if (hasOwn(contentRecord, "title")) {
            domainStory.title = contentRecord.title as string;
        }
        if (hasOwn(contentRecord, "scope")) {
            domainStory.scope = contentRecord.scope as ImportedScope;
        }
        return domainStory;
    }

    if (typeof content === "string") {
        // v1.x stored `dst` as a JSON string — decode before iterating.
        content = parseJson(content, "domainStory");
    }

    if (!Array.isArray(content)) {
        throw unrecognizedFormatError();
    }

    extractFromElementArray(content, domainStory);
    return domainStory;
}

/**
 * A level exists only where the file has it as an object: a bare element
 * array has no envelope, and a legacy `dst` array no domain story or scope.
 * Runs after validation, so `scope` is an object wherever it is present.
 */
function readStoryDocumentUnknownFields(
    parsed: unknown,
    iconSetRecord: ImportRecord | undefined,
): StoryDocumentUnknownFields {
    const envelope = asOptionalRecord(parsed);
    const domainStory = readDomainStoryRecord(readStoryContent(envelope));
    return {
        envelope: readUnknownFields("envelope", envelope),
        domainStory: readUnknownFields("domainStory", domainStory),
        scope: readUnknownFields("scope", asOptionalRecord(domainStory?.scope)),
        iconSet: readUnknownFields("iconSet", iconSetRecord),
    };
}

/** The v4 `domainStory` value, else the legacy `dst` value, as the file has it. */
function readStoryContent(envelope: ImportRecord | undefined): unknown {
    return isPresent(envelope?.domainStory)
        ? envelope?.domainStory
        : envelope?.dst;
}

/**
 * The `domainStory` level exists only as an object with an element array; a
 * legacy `dst` array, as an array or as JSON text, has no such level.
 */
function readDomainStoryRecord(content: unknown): ImportRecord | undefined {
    const record = asOptionalRecord(content);
    return Array.isArray(record?.businessObjects) ? record : undefined;
}

/**
 * Legacy `dst` array walk: elements carry a `type`; the web export appends two
 * trailer objects, `{info}` (→ description) and `{version}` (→ version).
 */
function extractFromElementArray(
    content: unknown[],
    domainStory: DomainStory,
): void {
    content.forEach((element: unknown) => {
        if (hasOwn(element, "type")) {
            // Not `Object.assign`: it would turn a `__proto__` field into
            // the record's prototype, and the parser read its fields.
            domainStory.businessObjects.push(
                copyImportedElementRecord(
                    element as ImportRecord,
                ) as unknown as BusinessObject,
            );
        }
        if (hasOwn(element, "info")) {
            domainStory.description = (element as ImportRecord).info as string;
        }
        if (hasOwn(element, "version")) {
            domainStory.version = (element as ImportRecord).version as string;
        }
    });
}

/**
 * Oldest format: the file *is* the element array, with the version/info folded
 * in as sibling entries rather than trailer objects.
 */
function extractFromBareArray(
    parsed: unknown[],
    domainStory: DomainStory,
): DomainStory {
    parsed.forEach((entry: unknown) => {
        const record = asOptionalRecord(entry);
        if (record?.type) {
            domainStory.businessObjects.push(
                record as unknown as BusinessObject,
            );
        } else if (record?.version) {
            domainStory.version = record.version as string;
        } else if (record?.info) {
            domainStory.description = record.info as string;
        }
    });
    return domainStory;
}

function unrecognizedFormatError(): Error {
    return new Error(
        "Unrecognized domain story file: expected an EGN v4 { iconSet, domainStory } object, a legacy { domain, dst } object, or a bare element array",
    );
}

function hasOwn(value: unknown, key: string): boolean {
    return (
        value != null &&
        typeof value === "object" &&
        Object.prototype.hasOwnProperty.call(value, key)
    );
}

const RESERVED_ID_PREFIX = "__implicitroot";
const SCOPE_FIELDS = ["granularity", "pointInTime", "domainPurity"] as const;

/**
 * `null` for the title, the description, the scope or a scope value, and a
 * scope value no `Scope` member names, are left for import repair, which
 * the text merge does not run (ADR DOC-2, DOC-7).
 */
function validateMetadata(domainStory: DomainStory): void {
    assertNullableString(domainStory.title, "domainStory.title");
    assertNullableString(domainStory.description, "domainStory.description");
    assertString(domainStory.version, "domainStory.version");

    if (domainStory.scope == null) return;

    const scope = requireRecord(domainStory.scope, "domainStory.scope");
    const knownFields: Record<string, string | null> = {};
    for (const field of SCOPE_FIELDS) {
        const value = scope[field];
        if (value === undefined) continue;
        assertNullableString(value, `domainStory.scope.${field}`);
        knownFields[field] = value;
    }
    domainStory.scope = knownFields;
}

function assertNullableString(
    value: unknown,
    path: string,
): asserts value is string | null {
    if (value !== null) assertString(value, path);
}

/**
 * diagram-js keeps its elements in a plain object and finds any name such an
 * object inherits already taken, so its own error would name no cause.
 */
function isInheritedPropertyName(id: string): boolean {
    return id in Object.prototype;
}

function validateElements(elements: readonly unknown[]): BusinessObject[] {
    const result: BusinessObject[] = [];
    const ids = new Set<string>();

    elements.forEach((value, index) => {
        const path = `domainStory.businessObjects[${index}]`;
        const record = requireRecord(value, path);
        const id = requiredString(record, "id", `${path}.id`);
        const type = requiredString(record, "type", `${path}.type`);
        const elementPath = `${path} (element ${JSON.stringify(id)})`;

        if (ids.has(id)) {
            throw new Error(
                `${elementPath}.id: duplicate element id ${JSON.stringify(id)}`,
            );
        }
        if (id.startsWith(RESERVED_ID_PREFIX)) {
            throw new Error(
                `${elementPath}.id: reserved element id ${JSON.stringify(id)}`,
            );
        }
        if (isInheritedPropertyName(id)) {
            throw new Error(
                `${elementPath}.id: reserved element id ${JSON.stringify(id)}, a name every JavaScript object already has`,
            );
        }
        if (!isDomainStoryElement({ type })) {
            throw new Error(
                `${elementPath}.type: unsupported element family ${JSON.stringify(type)}`,
            );
        }

        const edge = isActivity({ type }) || isConnection({ type });
        if (!edge && !isSupportedShapeType(type)) {
            throw new Error(
                `${elementPath}.type: unsupported element family ${JSON.stringify(type)}`,
            );
        }

        ids.add(id);
        validateOptionalRenderingFields(record, elementPath);
        if (edge) {
            requiredString(record, "source", `${elementPath}.source`);
            requiredString(record, "target", `${elementPath}.target`);
        } else {
            finiteNumber(record.x, `${elementPath}.x`);
            finiteNumber(record.y, `${elementPath}.y`);
            positiveOptionalNumber(record, "width", elementPath);
            positiveOptionalNumber(record, "height", elementPath);
        }

        result.push(copyBusinessObject(record, id, type));
    });

    return result;
}

/** Validate geometry only after dangling connections have been repaired away. */
export function validateRetainedGeometry(
    elements: readonly BusinessObject[],
): void {
    for (const element of elements) {
        const record = element as unknown as ImportRecord;
        const path = `element ${JSON.stringify(element.id)}`;
        if (isActivity(element) || isConnection(element)) {
            if (
                !Array.isArray(record.waypoints) ||
                record.waypoints.length < 2
            ) {
                throw new Error(
                    `${path}.waypoints: retained connections require at least two waypoints`,
                );
            }
            record.waypoints = record.waypoints.map((value, index) => {
                const waypointPath = `${path}.waypoints[${index}]`;
                const waypoint = requireRecord(value, waypointPath);
                finiteNumber(waypoint.x, `${waypointPath}.x`);
                finiteNumber(waypoint.y, `${waypointPath}.y`);
                if (waypoint.original !== undefined) {
                    const original = requireRecord(
                        waypoint.original,
                        `${waypointPath}.original`,
                    );
                    finiteNumber(original.x, `${waypointPath}.original.x`);
                    finiteNumber(original.y, `${waypointPath}.original.y`);
                }

                return copyImportedWaypointRecord(waypoint);
            });
        } else {
            finiteNumber(record.x, `${path}.x`);
            finiteNumber(record.y, `${path}.y`);
            positiveOptionalNumber(record, "width", path);
            positiveOptionalNumber(record, "height", path);
        }
    }
}

function isSupportedShapeType(type: string): boolean {
    return [
        "domainStory:actor",
        "domainStory:workObject",
        "domainStory:group",
        "domainStory:textAnnotation",
    ].some((prefix) => type.startsWith(prefix));
}

function validateOptionalRenderingFields(
    record: ImportRecord,
    path: string,
): void {
    optionalString(record, "name", `${path}.name`);
    optionalString(record, "text", `${path}.text`);
    optionalString(record, "pickedColor", `${path}.pickedColor`);
    optionalString(record, "parent", `${path}.parent`);
    if (record.children !== undefined) {
        if (
            !Array.isArray(record.children) ||
            !record.children.every((child) => typeof child === "string")
        ) {
            throw new Error(`${path}.children: expected an array of strings`);
        }
    }
    if (record.number !== undefined && record.number !== null) {
        finiteNumber(record.number, `${path}.number`);
    }
    if (
        record.multipleNumberAllowed !== undefined &&
        typeof record.multipleNumberAllowed !== "boolean"
    ) {
        throw new Error(`${path}.multipleNumberAllowed: expected a boolean`);
    }
}

function copyBusinessObject(
    source: ImportRecord,
    id: string,
    type: string,
): BusinessObject {
    const copy = copyImportedElementRecord(source) as ImportRecord;
    copy.id = id;
    copy.type = type;
    copy.name ??= "";
    return copy as unknown as BusinessObject;
}

function validateIconDictionary(
    value: unknown,
    path: string,
): Record<string, string> {
    const source = requireRecord(value, path);
    const result: Record<string, string> = {};
    for (const name of Object.keys(source)) {
        const icon = source[name];
        if (typeof icon !== "string") {
            throw new Error(
                `${path}[${JSON.stringify(name)}]: expected an icon source string`,
            );
        }
        Object.defineProperty(result, name, {
            value: icon,
            enumerable: true,
            writable: true,
            configurable: true,
        });
    }
    return result;
}

function positiveOptionalNumber(
    record: ImportRecord,
    key: string,
    path: string,
): void {
    if (record[key] === undefined) return;
    const value = finiteNumber(record[key], `${path}.${key}`);
    if (value <= 0)
        throw new Error(`${path}.${key}: expected a positive number`);
}

function finiteNumber(value: unknown, path: string): number {
    if (typeof value !== "number" || !Number.isFinite(value)) {
        throw new Error(`${path}: expected a finite number`);
    }
    return value;
}

function requiredString(
    record: ImportRecord,
    key: string,
    path: string,
): string {
    const value = record[key];
    assertString(value, path);
    if (value.length === 0)
        throw new Error(`${path}: expected a non-empty string`);
    return value;
}

function optionalString(
    record: ImportRecord,
    key: string,
    path: string,
): string | undefined {
    const value = record[key];
    if (value === undefined) return undefined;
    assertString(value, path);
    return value;
}

function assertString(value: unknown, path: string): asserts value is string {
    if (typeof value !== "string")
        throw new Error(`${path}: expected a string`);
}

function requireRecord(value: unknown, path: string): ImportRecord {
    const record = asOptionalRecord(value);
    if (!record) throw new Error(`${path}: expected an object`);
    return record;
}

function asOptionalRecord(value: unknown): ImportRecord | undefined {
    return value !== null && typeof value === "object" && !Array.isArray(value)
        ? (value as ImportRecord)
        : undefined;
}

function parseJson(value: string, path: string): unknown {
    try {
        return JSON.parse(value);
    } catch {
        throw new Error(`${path}: invalid JSON`);
    }
}
