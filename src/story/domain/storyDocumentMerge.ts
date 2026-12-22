import type { DomainStoryDocument } from "./DomainStoryDocument";
import { compareByCodePoint } from "./codePointOrder";
import { compareElementIds } from "./elementId";
import { isActor, isWorkObject } from "./elementPredicates";
import {
    resolveElementReferences,
    type ElementReferences,
    type ReferencingRecord,
} from "./elementReferences";
import { iconNameOf } from "./elementTypes";
import { GROUP_NESTING_LIMIT, groupLevelsOf } from "./groupDepth";
import { sameJsonValue } from "./jsonValue";

/**
 * The three-way merge of story documents: either the merged document, or
 * what could not be merged, as element ids and field paths in code-point
 * order (ADR DOC-7).
 */
export type StoryDocumentMerge =
    | {
          readonly merged: DomainStoryDocument;
          readonly conflictingIds?: undefined;
      }
    | {
          readonly merged?: undefined;
          readonly conflictingIds: readonly string[];
      };

type FieldRecord = Readonly<Record<string, unknown>>;
/** The parser validated the fields an element names another one by. */
type ElementRecord = FieldRecord & ReferencingRecord;

interface Sides<T> {
    readonly base: T;
    readonly external: T;
    readonly draft: T;
}

interface MergeContext {
    readonly conflicts: Set<string>;
    /** Each side's record of an element that could not be merged. */
    readonly conflictingRecords: ElementRecord[];
}

type FieldMerger = (
    sides: Sides<unknown>,
    path: string,
    context: MergeContext,
) => unknown;

type IconCategory = "actors" | "workObjects";

const ICON_CATEGORIES: readonly IconCategory[] = Object.freeze([
    "actors",
    "workObjects",
]);

/**
 * Merges two story documents that both started from `base` (ADR DOC-7):
 * elements as a whole by id, metadata and unknown fields value by value,
 * icons by icon name in the palette order. The merged document shares the
 * values it takes over with the three documents, and changes none of them.
 */
export function mergeStoryDocuments(
    base: DomainStoryDocument,
    external: DomainStoryDocument,
    draft: DomainStoryDocument,
): StoryDocumentMerge {
    const sides: Sides<FieldRecord> = {
        base: asFieldRecord(base),
        external: asFieldRecord(external),
        draft: asFieldRecord(draft),
    };
    const context: MergeContext = {
        conflicts: new Set(),
        conflictingRecords: [],
    };
    const merged = mergeLevel(sides, "", context, ENVELOPE_LEVEL);
    const mergedStory = merged as unknown as DomainStoryDocument;
    const elements = mergedStory.domainStory.businessObjects as ElementRecord[];

    const references = resolveElementReferences(elements);
    checkReferences(elements, references, sides, context);
    checkGroupNesting(elements, references, context.conflicts);
    const mergedIconSet = asFieldRecord(merged["iconSet"]);
    checkUsedIcons(elements, sides, mergedIconSet, context);
    checkNameOfIconSetWithoutIcons(mergedIconSet, context.conflicts);

    if (context.conflicts.size > 0) {
        return {
            conflictingIds: [...context.conflicts].sort(compareByCodePoint),
        };
    }
    return { merged: mergedStory };
}

const ICON_SET_LEVEL: Readonly<Record<string, FieldMerger>> = Object.freeze({
    actors: mergePalette,
    workObjects: mergePalette,
});

const DOMAIN_STORY_LEVEL: Readonly<Record<string, FieldMerger>> = Object.freeze(
    {
        businessObjects: mergeElements,
        scope: mergeScope,
    },
);

const ENVELOPE_LEVEL: Readonly<Record<string, FieldMerger>> = Object.freeze({
    iconSet: levelMerger(ICON_SET_LEVEL),
    domainStory: levelMerger(DOMAIN_STORY_LEVEL),
});

function levelMerger(
    structuredFields: Readonly<Record<string, FieldMerger>>,
): FieldMerger {
    return (sides, path, context) =>
        mergeLevel(
            mapSides(sides, asFieldRecord),
            path,
            context,
            structuredFields,
        );
}

/**
 * Every field of one level, known or unknown, by name: a structured field by
 * its own rule, every other one as one value.
 */
function mergeLevel(
    sides: Sides<FieldRecord>,
    path: string,
    context: MergeContext,
    structuredFields: Readonly<Record<string, FieldMerger>>,
): Record<string, unknown> {
    const merged: Record<string, unknown> = {};
    for (const name of namesOf(sides)) {
        const fieldPath = path === "" ? name : `${path}.${name}`;
        const fieldSides = mapSides(sides, (record) => ownField(record, name));
        const mergeField = hasOwnField(structuredFields, name)
            ? structuredFields[name]!
            : mergeSingleValue;
        const value = mergeField(fieldSides, fieldPath, context);
        if (value !== undefined) defineField(merged, name, value);
    }
    return merged;
}

function mergeSingleValue(
    sides: Sides<unknown>,
    path: string,
    context: MergeContext,
): unknown {
    const merged = mergeValue(sides);
    if (merged.conflict) context.conflicts.add(path);
    return merged.value;
}

/**
 * The side that changed a value wins, both sides changing it alike agree, and
 * two different changes conflict. `undefined` stands for an absent value.
 */
function mergeValue<T>(sides: Sides<T | undefined>): {
    readonly value: T | undefined;
    readonly conflict: boolean;
} {
    if (sameJsonValue(sides.external, sides.base)) {
        return { value: sides.draft, conflict: false };
    }
    if (
        sameJsonValue(sides.draft, sides.base) ||
        sameJsonValue(sides.draft, sides.external)
    ) {
        return { value: sides.external, conflict: false };
    }
    return { value: undefined, conflict: true };
}

/**
 * Rule 1: an element is one value, so two different changes to it, in any
 * fields, or a change against its removal, conflict under its id.
 */
function mergeElements(
    sides: Sides<unknown>,
    _path: string,
    context: MergeContext,
): ElementRecord[] {
    const elementsById = mapSides(sides, (elements) =>
        indexById(elements as readonly ElementRecord[]),
    );
    const ids = new Set([
        ...elementsById.base.keys(),
        ...elementsById.external.keys(),
        ...elementsById.draft.keys(),
    ]);
    const merged: ElementRecord[] = [];
    for (const id of [...ids].sort(compareElementIds)) {
        const records = mapSides(elementsById, (byId) => byId.get(id));
        const element = mergeValue(records);
        if (element.conflict) {
            context.conflicts.add(id);
            context.conflictingRecords.push(
                ...[records.external, records.draft].filter(isDefined),
            );
        } else if (element.value !== undefined) {
            merged.push(element.value);
        }
    }
    return merged;
}

/**
 * Value by value, like a level. Whether a story document has a scope, states
 * it as null, or has none is one value of its own, so a null scope stays null
 * (law M1). A scope that one side removed or set to null and the other gave
 * a new value is a change against a removal.
 */
function mergeScope(
    sides: Sides<unknown>,
    path: string,
    context: MergeContext,
): Record<string, unknown> | null | undefined {
    const fields = mergeLevel(
        mapSides(sides, (scope) => asFieldRecord(scope ?? {})),
        path,
        context,
        {},
    );
    const form = mergeValue(mapSides(sides, formOfScope));
    if (form.conflict) {
        context.conflicts.add(path);
        return undefined;
    }
    if (form.value === "fields") return fields;
    if (Object.keys(fields).length > 0) context.conflicts.add(path);
    return form.value === "null" ? null : undefined;
}

function formOfScope(scope: unknown): "fields" | "null" | "absent" {
    if (scope === undefined) return "absent";
    return scope === null ? "null" : "fields";
}

/**
 * Icons by icon name, each artwork one value, in the palette order
 * (ADR ICO-3): the order of the side that reordered, or the draft's, with the
 * other side's new icons after the icon that precedes them there. Two
 * different reorderings conflict under the dictionary's path.
 */
function mergePalette(
    sides: Sides<unknown>,
    path: string,
    context: MergeContext,
): Record<string, unknown> | undefined {
    const palettes = mapSides(sides, asFieldRecord);
    const icons = mergeLevel(palettes, path, context, {});
    const order = mergePaletteOrder(
        mapSides(palettes, (palette) => Object.keys(palette)),
        new Set(Object.keys(icons)),
    );
    if (!order) {
        context.conflicts.add(path);
        return undefined;
    }
    const merged: Record<string, unknown> = {};
    order.forEach((name) => defineField(merged, name, icons[name]));
    return merged;
}

function mergePaletteOrder(
    orders: Sides<readonly string[]>,
    mergedNames: ReadonlySet<string>,
): string[] | undefined {
    const externalReordered = !sameRelativeOrder(orders.base, orders.external);
    const draftReordered = !sameRelativeOrder(orders.base, orders.draft);
    if (
        externalReordered &&
        draftReordered &&
        !sameRelativeOrder(orders.external, orders.draft)
    ) {
        return undefined;
    }
    const [leading, following] =
        externalReordered && !draftReordered
            ? [orders.external, orders.draft]
            : [orders.draft, orders.external];
    const order = leading.filter((name) => mergedNames.has(name));
    following.forEach((name, index) => {
        if (order.includes(name) || !mergedNames.has(name)) return;
        const predecessor = following
            .slice(0, index)
            .reverse()
            .find((candidate) => order.includes(candidate));
        const position =
            predecessor === undefined ? 0 : order.indexOf(predecessor) + 1;
        order.splice(position, 0, name);
    });
    return order;
}

/** Whether the names both lists hold come in the same order in both. */
function sameRelativeOrder(
    left: readonly string[],
    right: readonly string[],
): boolean {
    const shared = left.filter((name) => right.includes(name));
    const sharedInRightOrder = right.filter((name) => left.includes(name));
    return shared.every((name, index) => name === sharedInRightOrder[index]);
}

/**
 * Rule 2 and its kin: each reference of an element resolves in the merged
 * document as on a side that holds the element as merged, so that the import
 * drops, keeps and nests by it as it did on that side (ADR DOC-2): an end or
 * group the merge removed, a cycle of groups it closed, or an end it added.
 * Otherwise the element and every id it names differently are named. A
 * reference to an element that conflicts is named by that element already.
 */
function checkReferences(
    elements: readonly ElementRecord[],
    merged: ElementReferences,
    sides: Sides<FieldRecord>,
    context: MergeContext,
): void {
    const conflictingIds = new Set(
        context.conflictingRecords.map(({ id }) => id),
    );
    const onSides = [sides.base, sides.external, sides.draft]
        .map(elementsOf)
        .map((records) => ({
            byId: indexById(records),
            references: resolveElementReferences(records),
        }));
    for (const element of [...elements, ...context.conflictingRecords]) {
        const unresolved = unresolvedIds(merged, element);
        const changes = onSides
            .filter(({ byId }) => sameJsonValue(byId.get(element.id), element))
            .map(({ references }) => {
                const ownUnresolved = unresolvedIds(references, element);
                return [...unresolved, ...ownUnresolved].filter(
                    (id) =>
                        unresolved.includes(id) !==
                            ownUnresolved.includes(id) &&
                        !conflictingIds.has(id),
                );
            });
        if (changes.some((referencedIds) => referencedIds.length === 0)) {
            continue;
        }
        context.conflicts.add(element.id);
        changes.flat().forEach((id) => context.conflicts.add(id));
    }
}

/**
 * The import rejects groups nested deeper than `GROUP_NESTING_LIMIT`
 * (ADR EDT-9), so every merged group that lies deeper is named. Each side's
 * own import accepted its groups, so only the merge puts one there, but the
 * groups the two sides changed may all lie within the limit: a group no
 * side changed is named too, as on a cycle the merge closes.
 */
function checkGroupNesting(
    elements: readonly ElementRecord[],
    references: ElementReferences,
    conflicts: Set<string>,
): void {
    const levels = groupLevelsOf(elements, (id) => references.groupOf(id));
    for (const element of elements) {
        if (levels.depthOf(element.id) > GROUP_NESTING_LIMIT) {
            conflicts.add(element.id);
        }
    }
}

function unresolvedIds(
    references: ElementReferences,
    element: ElementRecord,
): string[] {
    return references
        .unresolvedReferencesOf(element)
        .map(({ referencedId }) => referencedId);
}

/**
 * An element may not lose the artwork of its icon: when the merged icon set
 * lacks the icon of a merged element and a side's icon set lacks it too, the
 * icon and the element conflict, unless such a side holds the element as
 * merged, because that side drew it without the artwork already. Every such
 * element is named. When every side offers the icon, its artwork conflict
 * already names it.
 */
function checkUsedIcons(
    elements: readonly ElementRecord[],
    sides: Sides<FieldRecord>,
    mergedIconSet: FieldRecord,
    context: MergeContext,
): void {
    const documents = [sides.base, sides.external, sides.draft];
    for (const element of elements) {
        const category = iconCategoryOf(element);
        if (category === undefined) continue;
        const palette = mergedIconSet[category];
        // A palette that could not be merged is named under its own path.
        if (palette === undefined) continue;
        const iconName = iconNameOf(element.type);
        if (hasOwnField(asFieldRecord(palette), iconName)) continue;
        const documentsWithoutIcon = documents.filter(
            (document) => !offersIcon(document, category, iconName),
        );
        const drawnWithoutArtwork = documentsWithoutIcon.some((document) =>
            sameJsonValue(elementOf(document, element.id), element),
        );
        if (documentsWithoutIcon.length > 0 && !drawnWithoutArtwork) {
            context.conflicts.add(`iconSet.${category}.${iconName}`);
            context.conflicts.add(element.id);
        }
    }
}

/**
 * The export writes an icon set without icons without its name (ADR ICO-6),
 * so a merged name for one would not survive the import: a conflict.
 */
function checkNameOfIconSetWithoutIcons(
    mergedIconSet: FieldRecord,
    conflicts: Set<string>,
): void {
    const palettes = ICON_CATEGORIES.map((category) => mergedIconSet[category]);
    if (palettes.some((palette) => palette === undefined)) return;
    const withoutIcons = palettes.every(
        (palette) => Object.keys(asFieldRecord(palette)).length === 0,
    );
    if (withoutIcons && mergedIconSet["name"] !== "") {
        conflicts.add("iconSet.name");
    }
}

function offersIcon(
    document: FieldRecord,
    category: IconCategory,
    iconName: string,
): boolean {
    const iconSet = asFieldRecord(document["iconSet"]);
    return hasOwnField(asFieldRecord(iconSet[category]), iconName);
}

function elementsOf(document: FieldRecord): readonly ElementRecord[] {
    const story = asFieldRecord(document["domainStory"]);
    return story["businessObjects"] as readonly ElementRecord[];
}

function elementOf(
    document: FieldRecord,
    id: string,
): ElementRecord | undefined {
    return elementsOf(document).find((element) => element.id === id);
}

function iconCategoryOf(element: ElementRecord): IconCategory | undefined {
    if (isActor(element)) return ICON_CATEGORIES[0];
    if (isWorkObject(element)) return ICON_CATEGORIES[1];
    return undefined;
}

function namesOf(sides: Sides<FieldRecord>): ReadonlySet<string> {
    return new Set([
        ...Object.keys(sides.base),
        ...Object.keys(sides.external),
        ...Object.keys(sides.draft),
    ]);
}

function indexById(
    elements: readonly ElementRecord[],
): Map<string, ElementRecord> {
    return new Map(elements.map((element) => [element.id, element]));
}

function mapSides<T, U>(sides: Sides<T>, map: (side: T) => U): Sides<U> {
    return {
        base: map(sides.base),
        external: map(sides.external),
        draft: map(sides.draft),
    };
}

function ownField(record: FieldRecord, name: string): unknown {
    return hasOwnField(record, name) ? record[name] : undefined;
}

/** Not `in`: a field named like an `Object.prototype` member is no field. */
function hasOwnField(record: object, name: string): boolean {
    return Object.prototype.hasOwnProperty.call(record, name);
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

/** The levels a story document always has (ADR DOC-1). */
function asFieldRecord(value: unknown): FieldRecord {
    return value as FieldRecord;
}

function isDefined<T>(value: T | undefined): value is T {
    return value !== undefined;
}
