import {
    isConnectionRecord,
    type ConnectionRecord,
    type ElementRecord,
} from "./elementRecord";
import type { StoryMetadata } from "./domainStory";
import { parseEgn } from "./egnParser";
import { validateRetainedGeometry } from "./elementRecordValidation";
import { defaultSizeOf } from "./elementSize";
import {
    assertGroupsNestWithinLimit,
    nestInGroups,
    type PreparedElement,
} from "./groupNesting";
import {
    assertNestedWithinBound,
    writtenElementRecordLocation,
} from "./jsonValue";
import type { IconSetExportConfiguration } from "./iconSet";
import {
    needsPreV050Repair,
    normalizeIconNameWhitespace,
    pruneUnreferencedConnections,
    renameLegacyWorkObjectTypes,
    repairSequenceNumbers,
    repairStoryMetadata,
    stripBpmnProperties,
    useLegacyAnnotationNumberAsHeight,
} from "./importRepair";
import { WHOLE_DOCUMENT } from "./storyDocumentField";
import { JSON_TEXT, StoryDocumentRefusal } from "./storyDocumentRefusal";
import type { StoryDocumentUnknownFields } from "./unknownFields";
import type { LiveWaypoint } from "./waypoint";

export type { PreparedElement } from "./groupNesting";

/**
 * The icon names a reference in the story document may resolve to, given the
 * icon set that document states (undefined: it states none). A function,
 * because only the parse finds that icon set, and the names an earlier story
 * document brought never count (ADR ICO-7).
 */
export type ResolvableIconNames = (
    documentIconSet: IconSetExportConfiguration | undefined,
) => ReadonlySet<string>;

/** An activity or an annotation link, ready to draw. */
export interface PreparedConnection {
    /** A fresh copy; it becomes the record of the drawn connection. */
    readonly record: ConnectionRecord;
    readonly id: string;
    readonly type: string;
    /** Always the id of an entry in {@link PreparedStoryDocument.elements}. */
    readonly sourceId: string;
    readonly targetId: string;
    /**
     * The waypoints of the record, at least two and all finite, with their
     * unknown fields (ADR DOC-4).
     */
    readonly waypoints: readonly LiveWaypoint[];
}

/**
 * Title, description and scope as import repair left them, the version as
 * the story document states it.
 */
export interface PreparedStoryMetadata extends StoryMetadata {
    readonly unknownFields: StoryDocumentUnknownFields;
}

/** A story document an import has checked and repaired, not yet drawn. */
export interface PreparedStoryDocument {
    /** As stated; undefined draws with the icon set the host chose (ADR ICO-7). */
    readonly iconSet: IconSetExportConfiguration | undefined;
    readonly metadata: PreparedStoryMetadata;
    /**
     * Draw order: the groups first, each after the group it lies in, then
     * the other elements in document order.
     */
    readonly elements: readonly PreparedElement[];
    /** In document order. */
    readonly connections: readonly PreparedConnection[];
    /**
     * The connections whose source or target is missing, in document order:
     * the only import repair that loses data, so the only one a host is told
     * about (ADR DOC-2).
     */
    readonly removedConnections: readonly ConnectionRecord[];
}

/**
 * Prepares a story document for drawing: parses every EGN version,
 * validates it, repairs it in the one fixed order below and resolves group
 * nesting. It takes the story document as read, a JSON value or, at the top
 * level, JSON text. It never changes its input, and every record it returns
 * is a fresh copy.
 *
 * @throws StoryDocumentRefusal for a story document the import refuses:
 * JSON text that does not parse, one nested deeper than `MAX_JSON_DEPTH`,
 * as read or as an export writes it, and one whose groups nest deeper than
 * `GROUP_NESTING_LIMIT` included.
 */
export function prepareStoryDocument(
    documentAsRead: unknown,
    resolvableIconNames: ResolvableIconNames,
): PreparedStoryDocument {
    const isText = typeof documentAsRead === "string";
    const value = isText ? parsedDocument(documentAsRead) : documentAsRead;
    const root = isText ? DOCUMENT_IN_TEXT : WHOLE_DOCUMENT;
    // Before the parse, whose copies would carry a value too deep on to
    // the clone of the story drawn (ADR DOC-4).
    assertNestedWithinBound(value, { field: root, level: 1 });
    const { iconSet, domainStory, unknownFields, fieldOfElement } = parseEgn(
        value,
        root,
    );
    // The repairs change records in place, but only the copies the parse
    // made, so the story document as read stays as it is.
    const records = domainStory.businessObjects;

    normalizeIconNameWhitespace(records, resolvableIconNames(iconSet));
    // Before the prune, so a removed connection carries no leftovers either.
    stripBpmnProperties(records);
    const { elements: retained, removedConnections } =
        pruneUnreferencedConnections(records);
    if (needsPreV050Repair(domainStory.version)) {
        renameLegacyWorkObjectTypes(retained);
    }
    // The rename touches only work object types, which no later step reads,
    // so its place among the repairs after the prune is the import's
    // historical one, not a dependency.
    useLegacyAnnotationNumberAsHeight(retained);
    // After the prune, so a removed activity reserves no sequence number.
    repairSequenceNumbers(retained);
    // After the prune, so a removed connection is not checked, and after the
    // height repair, so a legacy annotation height is.
    validateRetainedGeometry(retained, fieldOfElement);
    // An export writes these records deeper than a legacy format holds them.
    // After the strip and the prune, because it writes nothing they drop.
    for (const record of retained) {
        assertNestedWithinBound(
            record,
            writtenElementRecordLocation(fieldOfElement(record.id)),
        );
    }

    const elements: PreparedElement[] = [];
    const connections: PreparedConnection[] = [];
    for (const record of retained) {
        if (isConnectionRecord(record)) {
            connections.push(preparedConnection(record));
        } else {
            elements.push(preparedElement(record));
        }
    }

    const nested = nestInGroups(elements);
    assertGroupsNestWithinLimit(nested, fieldOfElement);

    return {
        iconSet,
        metadata: { ...repairStoryMetadata(domainStory), unknownFields },
        elements: nested,
        connections,
        removedConnections,
    };
}

/**
 * Checks that the import accepts a story document, without preparing it for
 * drawing. It throws exactly where {@link prepareStoryDocument} throws, with
 * the same error: icon names never decide acceptance, they only have their
 * whitespace normalized, so no icon set needs to be known. It never changes
 * its input.
 *
 * @throws StoryDocumentRefusal for a story document the import refuses.
 */
export function assertImportable(documentAsRead: unknown): void {
    prepareStoryDocument(documentAsRead, () => new Set());
}

/** Where the levels of a story document given as JSON text lie. */
const DOCUMENT_IN_TEXT = Object.freeze({
    name: "",
    path: Object.freeze([JSON_TEXT]),
});

/** The message stays the engine's, which names the position in the text. */
function parsedDocument(text: string): unknown {
    try {
        return JSON.parse(text);
    } catch (error) {
        throw new StoryDocumentRefusal(
            "invalid-json",
            [],
            (error as SyntaxError).message,
        );
    }
}

function preparedElement(
    record: Exclude<ElementRecord, ConnectionRecord>,
): PreparedElement {
    const defaultSize = defaultSizeOf(record.type);
    return {
        record,
        id: record.id,
        type: record.type,
        x: record.x,
        y: record.y,
        width: record.width ?? defaultSize.width,
        height: record.height ?? defaultSize.height,
    };
}

function preparedConnection(record: ConnectionRecord): PreparedConnection {
    return {
        record,
        id: record.id,
        type: record.type,
        sourceId: record.source,
        targetId: record.target,
        waypoints: record.waypoints,
    };
}
