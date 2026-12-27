import { assertDrawablePosition } from "./elementPosition";
import { isConnectionElement } from "./elementPredicates";
import type { ElementRecord } from "./elementRecord";
import { elementTypeOf } from "./elementTypes";
import {
    assertOptionalPositive,
    fieldAt,
    finiteNumber,
    optionalString,
    refuse,
    requiredString,
    requireRecord,
    type FieldRecord,
    type StoryDocumentField,
} from "./storyDocumentField";
import { copyImportedElementRecord, copyWaypointRecord } from "./unknownFields";

/** A value of the story document as read, and where it stands. */
export interface ValueAsRead {
    readonly value: unknown;
    readonly field: StoryDocumentField;
}

/**
 * Where the story document has the record of the element `id`. Import repair
 * reorders, renames and drops records, so a check that runs after it cannot
 * tell the place from the record.
 */
export type ElementRecordFields = (id: string) => StoryDocumentField;

export interface ValidatedElements {
    /** Fresh copies, in document order. */
    readonly records: ElementRecord[];
    /** Holds every id of {@link records}. */
    readonly fieldOf: ElementRecordFields;
}

const RESERVED_ID_PREFIX = "__implicitroot";

/** @throws StoryDocumentRefusal for the first record the import refuses. */
export function validateElements(
    elements: readonly ValueAsRead[],
): ValidatedElements {
    const records: ElementRecord[] = [];
    const fields = new Map<string, StoryDocumentField>();

    for (const { value, field } of elements) {
        const record = requireRecord(value, field);
        const id = requiredString(record, "id", field);
        const type = requiredString(record, "type", field);
        const quotedId = JSON.stringify(id);
        const element = {
            name: `${field.name} (element ${quotedId})`,
            path: field.path,
        };

        assertUsableId(id, fields, fieldAt(element, "id"));
        if (elementTypeOf(type) === undefined) {
            refuse(
                "unsupported-element-type",
                fieldAt(element, "type"),
                `unsupported element type ${JSON.stringify(type)}`,
            );
        }

        validateOptionalRenderingFields(record, element);
        if (isConnectionElement({ type })) {
            requiredString(record, "source", element);
            requiredString(record, "target", element);
        } else {
            assertDrawablePosition(record, element);
            assertOptionalPositive(record["width"], fieldAt(element, "width"));
            assertOptionalPositive(
                record["height"],
                fieldAt(element, "height"),
            );
        }

        fields.set(id, { name: `element ${quotedId}`, path: field.path });
        records.push(copyElementRecord(record, id, type));
    }

    return { records, fieldOf: (id) => fields.get(id)! };
}

/**
 * diagram-js keeps its elements in a plain object and finds any name such an
 * object inherits already taken, so its own error would name no cause.
 */
function isInheritedPropertyName(id: string): boolean {
    return id in Object.prototype;
}

function assertUsableId(
    id: string,
    taken: ReadonlyMap<string, unknown>,
    field: StoryDocumentField,
): void {
    const quotedId = JSON.stringify(id);
    if (taken.has(id)) {
        refuse(
            "duplicate-element-id",
            field,
            `duplicate element id ${quotedId}`,
        );
    }
    if (id.startsWith(RESERVED_ID_PREFIX)) {
        refuse("reserved-element-id", field, `reserved element id ${quotedId}`);
    }
    if (isInheritedPropertyName(id)) {
        refuse(
            "reserved-element-id",
            field,
            `reserved element id ${quotedId}, a name every JavaScript object already has`,
        );
    }
}

function validateOptionalRenderingFields(
    record: FieldRecord,
    element: StoryDocumentField,
): void {
    optionalString(record, "name", element);
    optionalString(record, "text", element);
    optionalString(record, "pickedColor", element);
    optionalString(record, "parent", element);
    const { children, number, multipleNumberAllowed } = record;
    if (
        children !== undefined &&
        !(
            Array.isArray(children) &&
            children.every((child) => typeof child === "string")
        )
    ) {
        refuse(
            "not-an-array-of-strings",
            fieldAt(element, "children"),
            "expected an array of strings",
        );
    }
    if (number !== undefined && number !== null) {
        finiteNumber(number, fieldAt(element, "number"));
    }
    if (
        multipleNumberAllowed !== undefined &&
        typeof multipleNumberAllowed !== "boolean"
    ) {
        refuse(
            "not-a-boolean",
            fieldAt(element, "multipleNumberAllowed"),
            "expected a boolean",
        );
    }
}

function copyElementRecord(
    source: FieldRecord,
    id: string,
    type: string,
): ElementRecord {
    const copy = copyImportedElementRecord(source);
    copy["id"] = id;
    copy["type"] = type;
    copy["name"] ??= "";
    return copy as unknown as ElementRecord;
}

/**
 * Validates geometry only after dangling connections have been repaired
 * away, and replaces the waypoints of each connection with copies.
 */
export function validateRetainedGeometry(
    elements: readonly ElementRecord[],
    fieldOf: ElementRecordFields,
): void {
    for (const element of elements) {
        const record = element as unknown as Record<string, unknown>;
        const field = fieldOf(element.id);
        if (isConnectionElement(element)) {
            record["waypoints"] = validatedWaypoints(
                record["waypoints"],
                fieldAt(field, "waypoints"),
            );
        } else {
            assertDrawablePosition(record, field);
            assertOptionalPositive(record["width"], fieldAt(field, "width"));
            assertOptionalPositive(record["height"], {
                name: fieldAt(field, "height").name,
                // Every height the story document states has been checked, so
                // one refused here is what import repair read from `number`.
                path: fieldAt(field, "number").path,
            });
        }
    }
}

function validatedWaypoints(
    waypoints: unknown,
    field: StoryDocumentField,
): Record<string, unknown>[] {
    if (!Array.isArray(waypoints) || waypoints.length < 2) {
        refuse(
            "too-few-waypoints",
            field,
            "retained connections require at least two waypoints",
        );
    }
    return waypoints.map((value: unknown, index) => {
        const waypointField = fieldAt(field, index);
        const waypoint = requireRecord(value, waypointField);
        validatePoint(waypoint, waypointField);
        if (waypoint["original"] !== undefined) {
            const originalField = fieldAt(waypointField, "original");
            validatePoint(
                requireRecord(waypoint["original"], originalField),
                originalField,
            );
        }
        return copyWaypointRecord(waypoint);
    });
}

function validatePoint(point: FieldRecord, field: StoryDocumentField): void {
    finiteNumber(point["x"], fieldAt(field, "x"));
    finiteNumber(point["y"], fieldAt(field, "y"));
}
