import { isActivity, isAnnotationLink, isGroup } from "./elementPredicates";

/**
 * The fields of an element record that name another element, as the parser
 * validated them: strings, or absent.
 */
export interface ReferencingRecord {
    readonly id: string;
    readonly type: string;
    readonly parent?: string;
    readonly source?: string;
    readonly target?: string;
}

/**
 * A reference that does not resolve: the import drops a connection whose
 * end does not resolve, and puts an element whose `parent` does not resolve
 * at the root and drops the stale id (ADR DOC-2).
 */
export interface UnresolvedReference {
    readonly field: "source" | "target" | "parent";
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
 * DOC-2. A connection references its `source` and `target`, and each must
 * name an element that is no connection. An element that is no connection
 * lies in the group a non-empty `parent` names, unless that names no group,
 * or the element itself lies on a cycle of groups. So a member of a group on
 * a cycle, or of a group whose own `parent` does not resolve, stays a
 * member. An empty `parent` is the root, and a connection's `parent` is no
 * reference: no connection is a member.
 *
 * The ids of `records` are unique, as the parser guarantees.
 */
export function resolveElementReferences(
    records: readonly ReferencingRecord[],
): ElementReferences {
    const recordsById = new Map<string | undefined, ReferencingRecord>(
        records.map((record) => [record.id, record]),
    );
    const chainNames = chainsOfGroups(records, (id) => {
        const named = recordsById.get(id);
        return isGroup(named) ? named : undefined;
    });

    /** The element `id` names, as seen from `record`, which names itself. */
    function namedFrom(record: ReferencingRecord, id: string | undefined) {
        return id === record.id ? record : recordsById.get(id);
    }

    /** The group `record` lies in; undefined at the root. */
    function groupOfRecord(record: ReferencingRecord): string | undefined {
        const groupId = parentReferenceOf(record);
        const enclosing = namedFrom(record, groupId);
        if (!isGroup(enclosing)) return undefined;
        // Only a cycle back to `record` puts it at the root; a cycle further
        // out puts only the groups on it there. Up to `record`, the chain
        // runs through the story document whether or not `record` is in it.
        return isGroup(record) &&
            (enclosing === record || chainNames(enclosing!, record.id))
            ? undefined
            : groupId;
    }

    return {
        groupOf(elementId) {
            const record = recordsById.get(elementId);
            return record && groupOfRecord(record);
        },
        unresolvedReferencesOf(record) {
            if (isConnectionElement(record)) {
                return CONNECTION_ENDS.flatMap((field) => {
                    const referencedId = record[field];
                    if (referencedId === undefined) return [];
                    const end = namedFrom(record, referencedId);
                    return end === undefined || isConnectionElement(end)
                        ? [{ field, referencedId }]
                        : [];
                });
            }
            const groupId = parentReferenceOf(record);
            return groupId === undefined || groupOfRecord(record) !== undefined
                ? []
                : [{ field: "parent", referencedId: groupId }];
        },
    };
}

/**
 * Answers whether the chain of groups that encloses an element of the story
 * document, from the element outwards, names `id`: as one of its groups, the
 * element included, or, for an `id` that names no group, as what the
 * `parent` of its outermost group names. A crafted story document may nest
 * its groups 20,000 deep, so the chains are built once in time linear in the
 * number of elements, without recursion, and each answer takes constant
 * time.
 *
 * Each chain ends at an outermost group or runs into a cycle. Cutting every
 * cycle at one of its groups makes the elements a forest. In its preorder,
 * the elements that lie in a group, however deep, follow it as one run, so
 * a group is on a chain when the element the chain starts at lies in its
 * run, or, past a cut, the group the cut group lies in does.
 */
function chainsOfGroups(
    elements: readonly ReferencingRecord[],
    groupNamed: (id: string | undefined) => ReferencingRecord | undefined,
): (start: ReferencingRecord, id: string) => boolean {
    const enclosingOf = (element: ReferencingRecord) =>
        groupNamed(parentReferenceOf(element));

    // The outermost group of a chain, or the group at which its cycle is cut.
    const outermostOf = new Map<ReferencingRecord, ReferencingRecord>();
    for (const start of elements) {
        const walked = new Set<ReferencingRecord>();
        let element: ReferencingRecord | undefined = start;
        while (
            element !== undefined &&
            !outermostOf.has(element) &&
            !walked.has(element)
        ) {
            walked.add(element);
            element = enclosingOf(element);
        }
        const outermost =
            element === undefined
                ? [...walked].pop()!
                : (outermostOf.get(element) ?? element);
        walked.forEach((walkedElement) =>
            outermostOf.set(walkedElement, outermost),
        );
    }

    const membersOf = new Map<
        ReferencingRecord | undefined,
        ReferencingRecord[]
    >();
    for (const element of elements) {
        const enclosing =
            outermostOf.get(element) === element
                ? undefined
                : enclosingOf(element);
        const members = membersOf.get(enclosing);
        if (members === undefined) membersOf.set(enclosing, [element]);
        else members.push(element);
    }

    const preorder: ReferencingRecord[] = [];
    const stack = [...(membersOf.get(undefined) ?? [])];
    for (
        let element = stack.pop();
        element !== undefined;
        element = stack.pop()
    ) {
        preorder.push(element);
        for (const member of membersOf.get(element) ?? []) stack.push(member);
    }
    const runOf = new Map<
        ReferencingRecord | undefined,
        { readonly first: number; readonly end: number }
    >();
    for (let first = preorder.length - 1; first >= 0; first--) {
        const element = preorder[first];
        const end = (membersOf.get(element) ?? []).reduce(
            (end, member) => Math.max(end, runOf.get(member)!.end),
            first + 1,
        );
        runOf.set(element, { first, end });
    }
    const liesIn = (
        member: ReferencingRecord | undefined,
        group: ReferencingRecord,
    ) => {
        // NaN compares false with every position: no member, no run.
        const at = runOf.get(member)?.first ?? NaN;
        const { first, end } = runOf.get(group)!;
        return first <= at && at < end;
    };

    return (start, id) => {
        const outermost = outermostOf.get(start)!;
        const named = groupNamed(id);
        return named === undefined
            ? parentReferenceOf(outermost) === id
            : liesIn(start, named) || liesIn(enclosingOf(outermost), named);
    };
}

const CONNECTION_ENDS = Object.freeze(["source", "target"] as const);

/** The group `record` names, when its `parent` is a reference. */
function parentReferenceOf(record: ReferencingRecord): string | undefined {
    return isConnectionElement(record) ? undefined : record.parent || undefined;
}

/** An activity or an annotation link; `isAnnotationLink` means the latter only. */
function isConnectionElement(record: ReferencingRecord): boolean {
    return isActivity(record) || isAnnotationLink(record);
}
