import {
    isConnectionRecord,
    type ActivityRecord,
    type AnnotationRecord,
    type ConnectionRecord,
    type ElementRecord,
} from "./elementRecord";
import {
    composeType,
    elementTypeOf,
    ElementType,
    iconNameOf,
} from "./elementTypes";
import { isActivity, isActor, isAnnotation } from "./elementPredicates";
import { resolveElementReferences } from "./elementReferences";
import { ActivitySequence, type SequencedActivity } from "./activitySequence";
import { BPMN_PROPERTIES } from "./unknownFields";
import type {
    ImportedScope,
    ImportedStoryMetadata,
    StoryMetadata,
} from "./domainStory";
import type { Scope } from "./scope";

/**
 * Repairs that make historical EGN files renderable. Egon.io has written
 * several element shapes over the years (no icon suffix, spaced icon names,
 * bpmn-js moddle leftovers, dangling connections); each must be normalized before
 * diagram-js sees it, or the icon lookup misses and connections lose their
 * endpoints.
 */

/**
 * The dropped connections are returned so a host can tell the user something was
 * lost.
 */
export interface PrunedStory {
    /** A new array; the input is untouched. */
    readonly elements: ElementRecord[];
    /** In document order. */
    readonly removedConnections: readonly ConnectionRecord[];
}

/**
 * Drops every connection with an end that does not resolve, as
 * `resolveElementReferences` decides it (ADR DOC-2): an end must name an
 * element of the same story that is no connection. Builds a new array
 * instead of splicing in place, so no dangling connection can be skipped
 * mid-iteration.
 */
export function pruneUnreferencedConnections(
    elements: readonly ElementRecord[],
): PrunedStory {
    const references = resolveElementReferences(elements);
    const keptElements: ElementRecord[] = [];
    const removedConnections: ConnectionRecord[] = [];

    for (const element of elements) {
        if (
            isConnectionRecord(element) &&
            references.unresolvedReferencesOf(element).length > 0
        ) {
            removedConnections.push(element);
        } else {
            keptElements.push(element);
        }
    }

    return { elements: keptElements, removedConnections };
}

/**
 * Maps pre-v0.5.0 work object types onto today's names (`workObject` meant
 * Document; Bubble became Conversation), or the shape renders blank.
 *
 * Mutates in place on purpose: the identity of an element record must
 * survive into `shape.businessObject` and back out on export.
 */
export function renameLegacyWorkObjectTypes(
    elements: ElementRecord[],
): ElementRecord[] {
    for (const element of elements) {
        if (elementTypeOf(element.type) !== ElementType.WORK_OBJECT) {
            continue;
        }
        const iconName = iconNameOf(element.type);
        if (iconName === "") {
            element.type = composeType(ElementType.WORK_OBJECT, "Document");
        } else if (iconName === "Bubble") {
            element.type = composeType(ElementType.WORK_OBJECT, "Conversation");
        }
    }
    return elements;
}

/**
 * Older files reference hyphenated icons with spaces. Icon names are verbatim
 * data (ADR ICO-1), so an exact match wins; the hyphenated form is used only
 * when it names a real icon.
 * Mutates in place, see {@link renameLegacyWorkObjectTypes}.
 */
export function normalizeIconNameWhitespace(
    elements: ElementRecord[],
    availableIconNames: ReadonlySet<string>,
): ElementRecord[] {
    for (const element of elements) {
        const iconName = iconNameOf(element.type);

        if (availableIconNames.has(iconName)) {
            continue;
        }

        const legacyName = iconName.replace(/ /g, "-");
        if (availableIconNames.has(legacyName)) {
            // Only an actor or a work object gets here: any other type has the
            // icon name "", which the hyphenation leaves as it is.
            const typePrefix = isActor(element)
                ? ElementType.ACTOR
                : ElementType.WORK_OBJECT;
            element.type = composeType(typePrefix, legacyName);
        }
    }
    return elements;
}

/**
 * Older versions stored an annotation's box height in `number`. Annotations are
 * never numbered, so `number` is always deleted or it would round-trip back
 * out; `height` wins when both exist.
 * Mutates in place, see {@link renameLegacyWorkObjectTypes}.
 */
export function useLegacyAnnotationNumberAsHeight(
    elements: ElementRecord[],
): ElementRecord[] {
    for (const element of elements) {
        if (!isAnnotation(element)) {
            continue;
        }
        const annotation = element as AnnotationRecord;
        const legacy = element as unknown as Record<string, unknown>;
        const legacyHeight = legacy["number"];

        if (!annotation.height && typeof legacyHeight === "number") {
            annotation.height = legacyHeight;
        }
        delete legacy["number"];
    }
    return elements;
}

/**
 * Older or hand-edited files may lack sequence numbers, or carry one the
 * editor cannot hold, and import runs no command that would mint them, so
 * {@link ActivitySequence} decides the repair and it is written onto the
 * records here. Mutates in place, see {@link renameLegacyWorkObjectTypes}.
 */
export function repairSequenceNumbers(
    elements: ElementRecord[],
): ElementRecord[] {
    const typeById = new Map(elements.map((element) => [element.id, element]));

    const activities = new Map<string, ActivityRecord>();
    const entries: SequencedActivity[] = [];
    for (const element of elements) {
        if (!isActivity(element)) {
            continue;
        }
        const activity = element as ActivityRecord;
        activities.set(activity.id, activity);
        entries.push({
            id: activity.id,
            sourceType: typeById.get(activity.source)?.type,
            sequenceNumber: activity.number,
            allowsParallelActivities: activity.multipleNumberAllowed,
        });
    }

    const changes = new ActivitySequence(entries).changesFor({
        type: "imported",
    });
    for (const { activityId, after } of changes) {
        activities.get(activityId)!.number = after;
    }

    return elements;
}

/**
 * `delete`, not `= undefined`: import spreads the element record into the
 * diagram-js attrs, where `$type: undefined` would shadow diagram-js' own
 * bookkeeping. Mutates in place, see {@link renameLegacyWorkObjectTypes}.
 */
export function stripBpmnProperties(
    elements: ElementRecord[],
): ElementRecord[] {
    for (const element of elements) {
        for (const property of BPMN_PROPERTIES) {
            delete (element as unknown as Record<string, unknown>)[property];
        }
    }
    return elements;
}

/**
 * Compares `major.minor` as a number, as upstream does. The parser's no-version
 * default `"?"` yields `0`, so undated (ancient) files are repaired; a
 * `"v"`-prefixed version yields `NaN`, so repair is skipped.
 */
export function needsPreV050Repair(version: string): boolean {
    const majorMinor = +version.substring(0, version.lastIndexOf("."));
    return majorMinor <= 0.5;
}

const SCOPE_FIELDS = ["granularity", "pointInTime", "domainPurity"] as const;

/**
 * A story document may state `null` for its title, description, scope or a
 * scope value; the editor reads each as not stated. That loses nothing the
 * user could see, so no repair here is reported. A scope value the core does
 * not know is kept as it stands, because the editor never reads one and a
 * newer egon.io may write it (ADR DOC-4). Returns a new record.
 */
export function repairStoryMetadata(
    metadata: ImportedStoryMetadata,
): StoryMetadata {
    const { scope } = metadata;
    return {
        title: metadata.title ?? "",
        description: metadata.description ?? "",
        version: metadata.version,
        ...(scope != null ? { scope: withoutNullValues(scope) } : {}),
    };
}

function withoutNullValues(scope: ImportedScope): Scope {
    const repaired: Scope = {};
    for (const field of SCOPE_FIELDS) {
        const value = scope[field];
        // A value no `Scope` member names stays as it stands (ADR DOC-4).
        if (value != null) repaired[field] = value;
    }
    return repaired;
}
