import {
    StoryDocumentRefusal,
    type StoryDocumentPath,
    type StoryDocumentRefusalReason,
} from "./storyDocumentRefusal";

/**
 * A place in a story document. The two differ for the older formats: a
 * message calls every place by its EGN 4 name, and the path leads to where
 * the story document has it.
 */
export interface StoryDocumentField {
    readonly name: string;
    readonly path: StoryDocumentPath;
}

/** The story document itself, which messages do not name. */
export const WHOLE_DOCUMENT: StoryDocumentField = Object.freeze({
    name: "",
    path: Object.freeze([]),
});

/** The field or the list entry `key` of `parent`. */
export function fieldAt(
    parent: StoryDocumentField,
    key: string | number,
): StoryDocumentField {
    return {
        name: nameOfFieldAt(parent.name, key),
        path: [...parent.path, key],
    };
}

/** What messages call the field or the list entry `key` of `parentName`. */
export function nameOfFieldAt(
    parentName: string,
    key: string | number,
): string {
    if (typeof key === "number") return `${parentName}[${key}]`;
    return parentName === "" ? key : `${parentName}.${key}`;
}

/** @param expectation what the value at `field` had to be, ends the message. */
export function refuse(
    reason: StoryDocumentRefusalReason,
    field: StoryDocumentField,
    expectation: string,
): never {
    throw new StoryDocumentRefusal(
        reason,
        field.path,
        `${field.name}: ${expectation}`,
    );
}

export type FieldRecord = Readonly<Record<string, unknown>>;

/** `typeof null` is "object" too; a null value is absent. */
export function asOptionalRecord(value: unknown): FieldRecord | undefined {
    if (typeof value !== "object" || Array.isArray(value)) return undefined;
    return (value ?? undefined) as FieldRecord | undefined;
}

export function requireRecord(
    value: unknown,
    field: StoryDocumentField,
): FieldRecord {
    return (
        asOptionalRecord(value) ??
        refuse("not-an-object", field, "expected an object")
    );
}

export function assertString(
    value: unknown,
    field: StoryDocumentField,
): asserts value is string {
    if (typeof value !== "string")
        refuse("not-a-string", field, "expected a string");
}

export function requiredString(
    record: FieldRecord,
    key: string,
    parent: StoryDocumentField,
): string {
    const value = record[key];
    const field = fieldAt(parent, key);
    assertString(value, field);
    if (value.length === 0)
        refuse("empty-string", field, "expected a non-empty string");
    return value;
}

export function optionalString(
    record: FieldRecord,
    key: string,
    parent: StoryDocumentField,
): string | undefined {
    const value = record[key];
    if (value === undefined) return undefined;
    assertString(value, fieldAt(parent, key));
    return value;
}

export function finiteNumber(
    value: unknown,
    field: StoryDocumentField,
): number {
    if (typeof value !== "number" || !Number.isFinite(value)) {
        refuse("not-a-finite-number", field, "expected a finite number");
    }
    return value;
}

export function assertOptionalPositive(
    value: unknown,
    field: StoryDocumentField,
): void {
    if (value === undefined) return;
    if (finiteNumber(value, field) <= 0)
        refuse("not-positive", field, "expected a positive number");
}
