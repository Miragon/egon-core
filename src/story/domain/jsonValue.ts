/**
 * The JSON values of a story document, unknown fields included (ADR DOC-4):
 * copied, compared and checked for their nesting with loops over explicit
 * stacks, so the depth of a value never decides the depth of the call stack
 * (ADR ARC-11).
 */

import {
    nameOfFieldAt,
    WHOLE_DOCUMENT,
    type FieldRecord,
    type StoryDocumentField,
} from "./storyDocumentField";
import { StoryDocumentRefusal } from "./storyDocumentRefusal";

type WritableRecord = Record<string, unknown>;

/**
 * The deepest an object or a list of a story document may lie, the document
 * itself being level 1 and a value inside one of level n lying at level
 * n + 1. The engines recurse once per level when they clone or write JSON:
 * `structuredClone` throws from 2,000 levels in Node, so an import, which
 * clones the story it draws, would fail there (ADR DOC-4).
 */
export const MAX_JSON_DEPTH = 1000;

/**
 * The levels down to which a message names a value too deep: enough for an
 * element record and its field, `domainStory.businessObjects[3].notes`,
 * never the whole chain, which only the path of the refusal holds.
 */
const NAMED_LEVELS = 5;

/** Where a value lies in the story document, and at which level. */
export interface JsonValueLocation {
    readonly field: StoryDocumentField;
    readonly level: number;
    /**
     * Ends the message, for a level the story document as read does not show:
     * a reader who counts would find the value within the bound.
     */
    readonly remark?: string;
}

const DOCUMENT: JsonValueLocation = Object.freeze({
    field: WHOLE_DOCUMENT,
    level: 1,
});

/**
 * Where an EGN 4 export writes the element record that the story document as
 * read has at `field`: in the document, its `domainStory` and the
 * `businessObjects` there. A bare element array holds it at level 2 and a
 * legacy `dst` array at level 3.
 */
export function writtenElementRecordLocation(
    field: StoryDocumentField,
): JsonValueLocation {
    return {
        field,
        level: 4,
        remark: " once written as EGN 4",
    };
}

/**
 * A deep copy that shares no object or list with `value`, its fields in
 * their own order. Fields are defined, never assigned, so a field named
 * `__proto__` stays a field.
 */
export function copyJsonValue(value: unknown): unknown {
    if (!isRecordOrList(value)) return value;
    const copy = emptyCopyOf(value);
    const pending: [FieldRecord, WritableRecord][] = [[value, copy]];
    for (let next = pending.pop(); next; next = pending.pop()) {
        const [source, target] = next;
        for (const name of Object.keys(source)) {
            const field = source[name];
            if (isRecordOrList(field)) {
                const fieldCopy = emptyCopyOf(field);
                defineField(target, name, fieldCopy);
                pending.push([field, fieldCopy]);
            } else {
                defineField(target, name, field);
            }
        }
    }
    return copy;
}

/**
 * Structural equality of JSON values: the order of an object's keys does not
 * count. A list compares by its indexes, like a record, but never equals one.
 */
export function sameJsonValue(left: unknown, right: unknown): boolean {
    const pending: [unknown, unknown][] = [[left, right]];
    for (let next = pending.pop(); next; next = pending.pop()) {
        const [leftValue, rightValue] = next;
        if (leftValue === rightValue) continue;
        if (!isRecordOrList(leftValue) || !isRecordOrList(rightValue)) {
            return false;
        }
        if (Array.isArray(leftValue) !== Array.isArray(rightValue)) {
            return false;
        }
        const names = Object.keys(leftValue);
        if (names.length !== Object.keys(rightValue).length) return false;
        for (const name of names) {
            if (!hasOwnField(rightValue, name)) return false;
            pending.push([leftValue[name], rightValue[name]]);
        }
    }
    return true;
}

/**
 * Rejects a value with an object or a list deeper than
 * {@link MAX_JSON_DEPTH}: the message names the first such one in document
 * order down to the element record field that holds it, and the path leads
 * all the way to it. Strings and numbers add no level.
 *
 * @param location where `value` lies; the story document by default.
 * @throws StoryDocumentRefusal
 * `<name>: a value nested more than 1000 levels deep`, with
 * the remark of the location after it.
 */
export function assertNestedWithinBound(
    value: unknown,
    location: JsonValueLocation = DOCUMENT,
): void {
    if (!isRecordOrList(value)) return;
    // One frame per open object or list, so the stack holds no more frames
    // than the bound allows levels, however many fields a level has.
    const open: NestingFrame[] = [
        enter(value, location.field.name, location.level),
    ];
    while (open.length > 0) {
        const frame = open[open.length - 1];
        if (frame.next === frame.names.length) {
            open.pop();
            continue;
        }
        const field = frame.value[frame.names[frame.next++]];
        if (!isRecordOrList(field)) continue;
        const name =
            frame.level < NAMED_LEVELS
                ? nameOfFieldAt(frame.name, lastStepOf(frame))
                : frame.name;
        if (frame.level === MAX_JSON_DEPTH) {
            throw new StoryDocumentRefusal(
                "nested-too-deep",
                [...location.field.path, ...open.map(lastStepOf)],
                `${name}: a value nested more than ${MAX_JSON_DEPTH} levels deep${location.remark ?? ""}`,
            );
        }
        open.push(enter(field, name, frame.level + 1));
    }
}

/** An object or a list being checked, with the index of its next field. */
interface NestingFrame {
    readonly value: FieldRecord;
    readonly names: readonly string[];
    readonly name: string;
    readonly level: number;
    next: number;
}

function enter(value: FieldRecord, name: string, level: number): NestingFrame {
    return { value, names: Object.keys(value), name, level, next: 0 };
}

/** The step to the field last taken from the frame. */
function lastStepOf({ value, names, next }: NestingFrame): string | number {
    const key = names[next - 1];
    return Array.isArray(value) ? Number(key) : key;
}

/** A list keeps its length, holes at its end included. */
function emptyCopyOf(value: FieldRecord): WritableRecord {
    return Array.isArray(value)
        ? (new Array(value.length) as unknown as WritableRecord)
        : {};
}

/** Assignment would turn a `__proto__` field into a prototype change. */
export function defineField(
    target: WritableRecord,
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

/** Not `in`: a field named like an `Object.prototype` member is no field. */
function hasOwnField(record: object, name: string): boolean {
    return Object.prototype.hasOwnProperty.call(record, name);
}

/** A list is read by its indexes, as a record of them. */
function isRecordOrList(value: unknown): value is FieldRecord {
    return typeof value === "object" && value !== null;
}
