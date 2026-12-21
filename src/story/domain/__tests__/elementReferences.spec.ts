import { describe, expect, it } from "vitest";
import {
    resolveElementReferences,
    type ReferencingRecord,
} from "../elementReferences";

const group = (id: string, parent?: string): ReferencingRecord => ({
    id,
    type: "domainStory:group",
    parent,
});
const actor = (id: string, parent?: string): ReferencingRecord => ({
    id,
    type: "domainStory:actorPerson",
    parent,
});
const workObject = (id: string, parent?: string): ReferencingRecord => ({
    id,
    type: "domainStory:workObjectDocument",
    parent,
});
const annotation = (id: string, parent?: string): ReferencingRecord => ({
    id,
    type: "domainStory:textAnnotation",
    parent,
});
const activity = (
    id: string,
    parent?: string,
    source?: string,
    target?: string,
): ReferencingRecord => ({
    id,
    type: "domainStory:activity",
    parent,
    source,
    target,
});
const annotationLink = (
    id: string,
    parent?: string,
    source?: string,
    target?: string,
): ReferencingRecord => ({
    id,
    type: "domainStory:connection",
    parent,
    source,
    target,
});

describe("resolveElementReferences group membership (ADR DOC-2)", () => {
    it("nests an element in the group its parent names", () => {
        const office = group("office");
        const alice = actor("alice", "office");
        const references = resolveElementReferences([alice, office]);

        expect(references.groupOf("alice")).toBe("office");
        expect(references.groupOf("office")).toBeUndefined();
        expect(references.unresolvedReferencesOf(alice)).toEqual([]);
        expect(references.unresolvedReferencesOf(office)).toEqual([]);
    });

    it("nests a group in a group in a group", () => {
        const references = resolveElementReferences([
            group("desk", "accounting"),
            group("accounting", "headOffice"),
            group("headOffice"),
        ]);

        expect(references.groupOf("desk")).toBe("accounting");
        expect(references.groupOf("accounting")).toBe("headOffice");
        expect(references.groupOf("headOffice")).toBeUndefined();
    });

    it("keeps a member in a group whose own parent names a missing element", () => {
        const head = group("shape_head", "shape_deleted");
        const accounting = group("shape_acct", "shape_head");
        const clerk = actor("shape_clerk", "shape_head");
        const references = resolveElementReferences([head, accounting, clerk]);

        expect(references.groupOf("shape_head")).toBeUndefined();
        expect(references.groupOf("shape_acct")).toBe("shape_head");
        expect(references.groupOf("shape_clerk")).toBe("shape_head");
        expect(references.unresolvedReferencesOf(head)).toEqual([
            { field: "parent", referencedId: "shape_deleted" },
        ]);
        expect(references.unresolvedReferencesOf(accounting)).toEqual([]);
        expect(references.unresolvedReferencesOf(clerk)).toEqual([]);
    });

    it("puts an element whose parent names no element at the root", () => {
        const alice = actor("alice", "ghost");
        const references = resolveElementReferences([alice]);

        expect(references.groupOf("alice")).toBeUndefined();
        expect(references.unresolvedReferencesOf(alice)).toEqual([
            { field: "parent", referencedId: "ghost" },
        ]);
    });

    it("puts an element whose parent is no group at the root", () => {
        const office = group("office", "alice");
        const invoice = workObject("invoice", "alice");
        const note = annotation("note", "sends");
        const report = workObject("report", "link");
        const references = resolveElementReferences([
            actor("alice"),
            office,
            invoice,
            activity("sends"),
            note,
            annotationLink("link"),
            report,
        ]);

        expect(
            ["office", "invoice", "note", "report"].map((id) =>
                references.groupOf(id),
            ),
        ).toEqual([undefined, undefined, undefined, undefined]);
        expect(
            [office, invoice, note, report].map((record) =>
                references.unresolvedReferencesOf(record),
            ),
        ).toEqual([
            [{ field: "parent", referencedId: "alice" }],
            [{ field: "parent", referencedId: "alice" }],
            [{ field: "parent", referencedId: "sends" }],
            [{ field: "parent", referencedId: "link" }],
        ]);
    });

    it("puts only the groups on a cycle at the root", () => {
        const a = group("a", "b");
        const b = group("b", "a");
        const self = group("self", "self");
        const c = group("c", "a");
        const alice = actor("alice", "a");
        const references = resolveElementReferences([a, b, self, c, alice]);

        expect(
            ["a", "b", "self", "c", "alice"].map((id) =>
                references.groupOf(id),
            ),
        ).toEqual([undefined, undefined, undefined, "a", "a"]);
        expect(
            [a, b, self, c, alice].map((record) =>
                references.unresolvedReferencesOf(record),
            ),
        ).toEqual([
            [{ field: "parent", referencedId: "b" }],
            [{ field: "parent", referencedId: "a" }],
            [{ field: "parent", referencedId: "self" }],
            [],
            [],
        ]);
    });

    it("puts every group of a longer cycle at the root, and nests a group below it", () => {
        const references = resolveElementReferences([
            group("x", "y"),
            group("y", "z"),
            group("z", "x"),
            group("inner", "x"),
            group("innermost", "inner"),
        ]);

        expect(
            ["x", "y", "z", "inner", "innermost"].map((id) =>
                references.groupOf(id),
            ),
        ).toEqual([undefined, undefined, undefined, "x", "inner"]);
    });

    it("keeps a group in a group whose parent is no group", () => {
        const references = resolveElementReferences([
            actor("bob"),
            group("g1", "bob"),
            group("g2", "g1"),
        ]);

        expect(references.groupOf("g1")).toBeUndefined();
        expect(references.groupOf("g2")).toBe("g1");
    });

    it("nests an element in a group whose parent names that element, when the element is no group", () => {
        const office = group("office", "alice");
        const alice = actor("alice", "office");
        const references = resolveElementReferences([office, alice]);

        expect(references.groupOf("alice")).toBe("office");
        expect(references.unresolvedReferencesOf(alice)).toEqual([]);
        expect(references.unresolvedReferencesOf(office)).toEqual([
            { field: "parent", referencedId: "alice" },
        ]);
    });

    it.each([
        { what: "an empty parent", parent: "" },
        { what: "no parent", parent: undefined },
    ])("reads $what as the root", ({ parent }) => {
        const office = group("office", parent);
        const alice = actor("alice", parent);
        const references = resolveElementReferences([office, alice]);

        expect(references.groupOf("office")).toBeUndefined();
        expect(references.groupOf("alice")).toBeUndefined();
        expect(references.unresolvedReferencesOf(office)).toEqual([]);
        expect(references.unresolvedReferencesOf(alice)).toEqual([]);
    });

    it.each([
        { what: "a group", parent: "office" },
        { what: "a missing element", parent: "shape_gone" },
        { what: "an empty id", parent: "" },
        { what: "its own id", parent: "c1" },
    ])(
        "reads the parent of a connection that names $what as no reference",
        ({ parent }) => {
            const sends = activity("c1", parent);
            const link = annotationLink("c1", parent);

            for (const connection of [sends, link]) {
                const references = resolveElementReferences([
                    group("office"),
                    connection,
                ]);
                expect(references.groupOf("c1")).toBeUndefined();
                expect(references.unresolvedReferencesOf(connection)).toEqual(
                    [],
                );
            }
        },
    );

    it("knows no group of an element that is not in the story document", () => {
        const references = resolveElementReferences([group("office")]);

        expect(references.groupOf("ghost")).toBeUndefined();
    });
});

describe("resolveElementReferences checks a record that is not in the story document", () => {
    it("finds a cycle through the record", () => {
        const references = resolveElementReferences([group("a", "m")]);

        expect(references.unresolvedReferencesOf(group("m", "a"))).toEqual([
            { field: "parent", referencedId: "a" },
        ]);
    });

    it("checks the record, not the element with its id in the story document", () => {
        const references = resolveElementReferences([
            group("a", "m"),
            group("m"),
            group("b"),
        ]);

        expect(references.unresolvedReferencesOf(group("m", "a"))).toEqual([
            { field: "parent", referencedId: "a" },
        ]);
        expect(references.unresolvedReferencesOf(group("m", "b"))).toEqual([]);
    });

    it("checks the record against a group that lies in one group with others", () => {
        const references = resolveElementReferences([
            group("headOffice"),
            group("accounting", "headOffice"),
            group("sales", "headOffice"),
            group("desk", "sales"),
            group("branch"),
        ]);

        expect(
            ["sales", "accounting", "headOffice", "branch"].map((id) =>
                references.unresolvedReferencesOf(group(id, "desk")),
            ),
        ).toEqual([
            [{ field: "parent", referencedId: "desk" }],
            [],
            [{ field: "parent", referencedId: "desk" }],
            [],
        ]);
    });

    it("reports a parent that names no element", () => {
        const references = resolveElementReferences([group("a")]);

        expect(references.unresolvedReferencesOf(group("m", "ghost"))).toEqual([
            { field: "parent", referencedId: "ghost" },
        ]);
    });

    it("reports a group that names itself, whatever the story document holds", () => {
        const references = resolveElementReferences([group("m")]);

        expect(references.unresolvedReferencesOf(group("m", "m"))).toEqual([
            { field: "parent", referencedId: "m" },
        ]);
        expect(
            resolveElementReferences([]).unresolvedReferencesOf(
                group("m", "m"),
            ),
        ).toEqual([{ field: "parent", referencedId: "m" }]);
    });
});

describe("resolveElementReferences connection ends (ADR DOC-2)", () => {
    const story = [
        actor("alice"),
        workObject("invoice"),
        annotation("note"),
        group("office"),
        activity("sends", undefined, "alice", "invoice"),
    ];

    it.each([
        {
            what: "an actor and a work object",
            source: "alice",
            target: "invoice",
        },
        {
            what: "an annotation and a work object",
            source: "note",
            target: "invoice",
        },
        {
            what: "a work object and a group",
            source: "invoice",
            target: "office",
        },
    ])(
        "resolves the ends of a connection between $what",
        ({ source, target }) => {
            const references = resolveElementReferences(story);

            for (const connection of [
                activity("c1", undefined, source, target),
                annotationLink("c1", undefined, source, target),
            ]) {
                expect(references.unresolvedReferencesOf(connection)).toEqual(
                    [],
                );
            }
        },
    );

    it("reports an end that names a missing element", () => {
        const sends = activity("c1", undefined, "alice", "gone");
        const references = resolveElementReferences([...story, sends]);

        expect(references.unresolvedReferencesOf(sends)).toEqual([
            { field: "target", referencedId: "gone" },
        ]);
        expect(
            references.unresolvedReferencesOf(
                activity("c1", undefined, "ghost", "invoice"),
            ),
        ).toEqual([{ field: "source", referencedId: "ghost" }]);
    });

    it("reports both ends, the source before the target", () => {
        const references = resolveElementReferences(story);

        expect(
            references.unresolvedReferencesOf(
                annotationLink("c1", undefined, "ghost", "gone"),
            ),
        ).toEqual([
            { field: "source", referencedId: "ghost" },
            { field: "target", referencedId: "gone" },
        ]);
    });

    it("reports an end that names a connection", () => {
        const link = annotationLink("c2", undefined, "note", "sends");
        const references = resolveElementReferences([
            ...story,
            annotationLink("c1", undefined, "note", "alice"),
            link,
        ]);

        expect(references.unresolvedReferencesOf(link)).toEqual([
            { field: "target", referencedId: "sends" },
        ]);
        expect(
            references.unresolvedReferencesOf(
                activity("c3", undefined, "c1", "invoice"),
            ),
        ).toEqual([{ field: "source", referencedId: "c1" }]);
    });

    it("reports an end that names the connection itself, whatever the story document holds", () => {
        const loop = activity("c1", undefined, "c1", "alice");

        expect(
            resolveElementReferences([
                ...story,
                actor("c1"),
            ]).unresolvedReferencesOf(loop),
        ).toEqual([{ field: "source", referencedId: "c1" }]);
    });

    it("reads an absent end as no reference", () => {
        const references = resolveElementReferences(story);

        expect(references.unresolvedReferencesOf(activity("c1"))).toEqual([]);
    });

    it("reads the ends of an element that is no connection as no reference", () => {
        const references = resolveElementReferences(story);

        expect(
            references.unresolvedReferencesOf({
                ...actor("bob"),
                source: "ghost",
                target: "gone",
            }),
        ).toEqual([]);
    });
});

// Walking the enclosing groups anew for every element took about 23 s on an
// untrusted story document whose groups nest 20,000 deep. The linear walk takes
// well under 100 ms; the 5 s budget leaves room for the mutation run, which
// instruments every statement on a slower CI runner, and still fails the walk.
describe("resolveElementReferences resolves a deep nesting in linear time", () => {
    const depth = 20000;
    const chain = Array.from({ length: depth }, (_, level) =>
        level === 0 ? group("g0") : group(`g${level}`, `g${level - 1}`),
    );

    it.each([
        { order: "outermost first", records: chain },
        { order: "innermost first", records: [...chain].reverse() },
    ])(
        "nests a chain of 20,000 groups listed $order",
        ({ records }) => {
            const references = resolveElementReferences(records);

            const groups = chain.map(({ id }) => references.groupOf(id));
            expect(groups.slice(0, 3)).toEqual([undefined, "g0", "g1"]);
            expect(groups[depth - 1]).toBe("g19998");
            expect(groups.filter((id) => id === undefined)).toHaveLength(1);
            expect(
                chain.flatMap((record) =>
                    references.unresolvedReferencesOf(record),
                ),
            ).toEqual([]);
        },
        5000,
    );

    it("puts every group of a cycle of 20,000 groups at the root", () => {
        const cycle = Array.from({ length: depth }, (_, level) =>
            group(`g${level}`, `g${(level + 1) % depth}`),
        );
        const references = resolveElementReferences(cycle);

        expect(
            cycle.filter(({ id }) => references.groupOf(id) !== undefined),
        ).toEqual([]);
        const unresolved = cycle.flatMap((record) =>
            references.unresolvedReferencesOf(record),
        );
        expect(unresolved).toHaveLength(depth);
        expect(unresolved[0]).toEqual({ field: "parent", referencedId: "g1" });
        expect(unresolved[depth - 1]).toEqual({
            field: "parent",
            referencedId: "g0",
        });
    }, 5000);

    it("checks 20,000 records that are not in the story document against a chain of 20,000 groups", () => {
        const references = resolveElementReferences(chain);
        const outside = Array.from({ length: depth }, (_, index) =>
            group(`m${index}`, "g19999"),
        );

        expect(
            outside.flatMap((record) =>
                references.unresolvedReferencesOf(record),
            ),
        ).toEqual([]);
        expect(
            references.unresolvedReferencesOf(group("g0", "g19999")),
        ).toEqual([{ field: "parent", referencedId: "g19999" }]);
    }, 5000);
});
