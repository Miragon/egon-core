import { isActivity, isConnection, isGroup } from "./elementPredicates";

/**
 * The fields of an element record that name another element, as the parser
 * validated them: strings, or absent.
 */
export interface ReferencingRecord {
    readonly id: string;
    readonly type: string;
    readonly parent?: string;
}

/**
 * A reference that does not resolve: the import puts the element at the
 * root and drops the stale id (ADR DOC-2).
 */
export interface UnresolvedReference {
    readonly field: "parent";
    readonly referencedId: string;
}

/** How the element references of one story document resolve. */
export interface ElementReferences {
    /**
     * The group the element with `elementId` lies in; undefined at the
     * root, for a connection, and for an id the story document lacks.
     */
    groupOf(elementId: string): string | undefined;
    /**
     * The references of `record` that do not resolve in this story
     * document. `record` need not belong to it; where the story document
     * holds an element with the same id, `record` takes its place.
     */
    unresolvedReferencesOf(
        record: ReferencingRecord,
    ): readonly UnresolvedReference[];
}

/**
 * Resolves the element references of a story document by the rules of ADR
 * DOC-2. An element that is no connection lies in the group a non-empty
 * `parent` names, unless that names no group, or the element itself lies on
 * a cycle of groups. So a member of a
 * group on a cycle, or of a group whose own `parent` does not resolve, stays
 * a member. An empty `parent` is the root, and a connection's `parent` is
 * no reference: no connection is a member.
 *
 * The ids of `records` are unique, as the parser guarantees.
 */
export function resolveElementReferences(
    records: readonly ReferencingRecord[],
): ElementReferences {
    const recordsById = new Map<string | undefined, ReferencingRecord>(
        records.map((record) => [record.id, record]),
    );

    /** The group `record` lies in; undefined at the root. */
    function groupOfRecord(record: ReferencingRecord): string | undefined {
        const groupNamed = (id: string | undefined) => {
            const named = id === record.id ? record : recordsById.get(id);
            return isGroup(named) ? named : undefined;
        };
        const groupId = parentReferenceOf(record);
        let enclosing = groupNamed(groupId);
        if (enclosing === undefined) return undefined;
        // Only a cycle back to `record` puts it at the root; a cycle further
        // out puts only the groups on it there.
        const passed = new Set<ReferencingRecord>();
        while (enclosing !== undefined && !passed.has(enclosing)) {
            if (enclosing === record) return undefined;
            passed.add(enclosing);
            enclosing = groupNamed(enclosing.parent);
        }
        return groupId;
    }

    return {
        groupOf(elementId) {
            const record = recordsById.get(elementId);
            return record && groupOfRecord(record);
        },
        unresolvedReferencesOf(record) {
            const groupId = parentReferenceOf(record);
            return groupId === undefined || groupOfRecord(record) !== undefined
                ? []
                : [{ field: "parent", referencedId: groupId }];
        },
    };
}

/** The group `record` names, when its `parent` is a reference. */
function parentReferenceOf(record: ReferencingRecord): string | undefined {
    return isActivity(record) || isConnection(record)
        ? undefined
        : record.parent || undefined;
}
