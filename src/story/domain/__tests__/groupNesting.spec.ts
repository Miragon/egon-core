import { describe, expect, it } from "vitest";
import { nestInGroups, type PreparedElement } from "../groupNesting";
import type { ElementRecord } from "../elementRecord";
import { ElementType } from "../elementTypes";

function element(
    id: string,
    type: string,
    fields: Record<string, unknown> = {},
): PreparedElement {
    return {
        record: { id, type, name: "", x: 10, y: 20, ...fields } as never,
        id,
        type,
        x: 10,
        y: 20,
        width: 75,
        height: 75,
    };
}

const group = (id: string, fields: Record<string, unknown> = {}) =>
    element(id, ElementType.GROUP, fields);
const actor = (id: string, fields: Record<string, unknown> = {}) =>
    element(id, ElementType.ACTOR + "Person", fields);
const workObject = (id: string, fields: Record<string, unknown> = {}) =>
    element(id, ElementType.WORK_OBJECT + "Document", fields);

/** Draw order, each element written as `id` or `id in groupId`. */
function drawOrder(elements: readonly PreparedElement[]): string[] {
    return elements.map((prepared) =>
        prepared.groupId === undefined
            ? prepared.id
            : `${prepared.id} in ${prepared.groupId}`,
    );
}

function fieldsOf(record: ElementRecord): Record<string, unknown> {
    return record as unknown as Record<string, unknown>;
}

function recordOf(
    elements: readonly PreparedElement[],
    id: string,
): Record<string, unknown> {
    return fieldsOf(elements.find((prepared) => prepared.id === id)!.record);
}

describe("nestInGroups draw order", () => {
    it("keeps a story without groups in document order, nested nowhere", () => {
        const nested = nestInGroups([actor("alice"), workObject("invoice")]);

        expect(drawOrder(nested)).toEqual(["alice", "invoice"]);
    });

    it("draws a group before a member listed ahead of it", () => {
        const nested = nestInGroups([
            actor("alice", { parent: "office" }),
            group("office"),
        ]);

        expect(drawOrder(nested)).toEqual(["office", "alice in office"]);
        expect(recordOf(nested, "alice")["parent"]).toBe("office");
    });

    it("draws the groups first, then the other elements in document order", () => {
        const nested = nestInGroups([
            workObject("invoice"),
            group("office"),
            actor("alice"),
            group("archive"),
        ]);

        expect(drawOrder(nested)).toEqual([
            "office",
            "archive",
            "invoice",
            "alice",
        ]);
    });

    it("draws a nested group after the group it lies in, even when listed first", () => {
        const nested = nestInGroups([
            group("accounting", { parent: "headOffice" }),
            group("headOffice"),
        ]);

        expect(drawOrder(nested)).toEqual([
            "headOffice",
            "accounting in headOffice",
        ]);
        expect(recordOf(nested, "accounting")["parent"]).toBe("headOffice");
    });

    it("draws a nested group listed after its group in the same round", () => {
        const nested = nestInGroups([
            group("headOffice"),
            group("accounting", { parent: "headOffice" }),
            group("payroll"),
        ]);

        expect(drawOrder(nested)).toEqual([
            "headOffice",
            "accounting in headOffice",
            "payroll",
        ]);
    });

    it("a chain listed innermost first is ordered outermost first", () => {
        const nested = nestInGroups([
            group("desk", { parent: "accounting" }),
            group("accounting", { parent: "headOffice" }),
            group("headOffice"),
        ]);

        expect(drawOrder(nested)).toEqual([
            "headOffice",
            "accounting in headOffice",
            "desk in accounting",
        ]);
    });

    it("a group listed before the group it lies in comes one round later", () => {
        const nested = nestInGroups([
            group("archive", { parent: "headOffice" }),
            group("headOffice"),
            group("branch"),
            group("payroll", { parent: "headOffice" }),
        ]);

        expect(drawOrder(nested)).toEqual([
            "headOffice",
            "branch",
            "payroll in headOffice",
            "archive in headOffice",
        ]);
    });

    it("a group listed after the group it lies in comes in that group's round", () => {
        const nested = nestInGroups([
            group("headOffice"),
            group("desk", { parent: "accounting" }),
            group("accounting", { parent: "headOffice" }),
            group("drawer", { parent: "desk" }),
        ]);

        expect(drawOrder(nested)).toEqual([
            "headOffice",
            "accounting in headOffice",
            "desk in accounting",
            "drawer in desk",
        ]);
    });

    it("draws a group in a group of a cycle one round after the cycle when listed first", () => {
        const nested = nestInGroups([
            group("c", { parent: "a" }),
            group("a", { parent: "b" }),
            group("b", { parent: "a" }),
        ]);

        expect(drawOrder(nested)).toEqual(["a", "b", "c in a"]);
    });

    it("draws groups round by round, each round in document order", () => {
        const nested = nestInGroups([
            group("desk", { parent: "accounting" }),
            group("accounting", { parent: "headOffice" }),
            group("payroll"),
            group("headOffice"),
        ]);

        expect(drawOrder(nested)).toEqual([
            "payroll",
            "headOffice",
            "accounting in headOffice",
            "desk in accounting",
        ]);
    });
});

describe("nestInGroups on a deep nesting", () => {
    // An imported file is untrusted: a deep chain of groups listed innermost
    // first must not hold up the import (ADR ARC-11).
    it("a chain of 20,000 groups listed innermost first is nested", () => {
        const depth = 20_000;
        const chain = Array.from({ length: depth }, (_, level) =>
            level === 0
                ? group("g0")
                : group(`g${level}`, { parent: `g${level - 1}` }),
        );

        const nested = nestInGroups([...chain].reverse());

        const order = drawOrder(nested);
        expect(order).toHaveLength(depth);
        expect(order.slice(0, 3)).toEqual(["g0", "g1 in g0", "g2 in g1"]);
        expect(order[depth - 1]).toBe("g19999 in g19998");
    });
});

describe("nestInGroups invalid group membership", () => {
    it("draws a group whose parent is missing at the root, among the groups at the root in document order", () => {
        const nested = nestInGroups([
            group("orphan", { parent: "ghost" }),
            group("office"),
        ]);

        expect(drawOrder(nested)).toEqual(["orphan", "office"]);
        expect(recordOf(nested, "orphan")).not.toHaveProperty("parent");
    });

    it("draws an element whose parent is missing at the root and drops the parent", () => {
        const nested = nestInGroups([actor("alice", { parent: "ghost" })]);

        expect(drawOrder(nested)).toEqual(["alice"]);
        expect(recordOf(nested, "alice")).not.toHaveProperty("parent");
    });

    it("draws a group or an element whose parent is no group at the root", () => {
        const nested = nestInGroups([
            actor("alice"),
            group("office", { parent: "alice" }),
            workObject("invoice", { parent: "alice" }),
        ]);

        expect(drawOrder(nested)).toEqual(["office", "alice", "invoice"]);
        expect(recordOf(nested, "office")).not.toHaveProperty("parent");
        expect(recordOf(nested, "invoice")).not.toHaveProperty("parent");
    });

    it("draws groups that lie in each other at the root in document order", () => {
        const nested = nestInGroups([
            group("b", { parent: "a" }),
            group("a", { parent: "b" }),
            group("self", { parent: "self" }),
        ]);

        expect(drawOrder(nested)).toEqual(["b", "a", "self"]);
        expect(recordOf(nested, "a")).not.toHaveProperty("parent");
        expect(recordOf(nested, "b")).not.toHaveProperty("parent");
        expect(recordOf(nested, "self")).not.toHaveProperty("parent");
    });

    it("nests a group that lies in a group of a cycle in that group", () => {
        const nested = nestInGroups([
            group("a", { parent: "b" }),
            group("b", { parent: "a" }),
            group("c", { parent: "a" }),
        ]);

        expect(drawOrder(nested)).toEqual(["a", "b", "c in a"]);
        expect(recordOf(nested, "c")["parent"]).toBe("a");
    });

    it("keeps a group in a group whose own parent names a missing element", () => {
        const nested = nestInGroups([
            group("shape_head", { parent: "shape_deleted" }),
            group("shape_acct", { parent: "shape_head" }),
            actor("shape_clerk", { parent: "shape_head" }),
        ]);

        expect(drawOrder(nested)).toEqual([
            "shape_head",
            "shape_acct in shape_head",
            "shape_clerk in shape_head",
        ]);
        expect(recordOf(nested, "shape_head")).not.toHaveProperty("parent");
        expect(recordOf(nested, "shape_acct")["parent"]).toBe("shape_head");
        expect(recordOf(nested, "shape_clerk")["parent"]).toBe("shape_head");
    });

    it("keeps a group in a group whose parent is no group", () => {
        const nested = nestInGroups([
            group("g1", { parent: "bob" }),
            group("g2", { parent: "g1" }),
            actor("bob"),
        ]);

        expect(drawOrder(nested)).toEqual(["g1", "g2 in g1", "bob"]);
        expect(recordOf(nested, "g1")).not.toHaveProperty("parent");
        expect(recordOf(nested, "g2")["parent"]).toBe("g1");
    });

    it("nests a member in a group that fell back to the root", () => {
        const nested = nestInGroups([
            group("a", { parent: "b" }),
            group("b", { parent: "a" }),
            actor("alice", { parent: "a" }),
        ]);

        expect(drawOrder(nested)).toEqual(["a", "b", "alice in a"]);
        expect(recordOf(nested, "alice")["parent"]).toBe("a");
    });

    it("reads an empty parent as none", () => {
        const nested = nestInGroups([
            group("accounting", { parent: "headOffice" }),
            group("headOffice", { parent: "" }),
            actor("alice", { parent: "" }),
        ]);

        expect(drawOrder(nested)).toEqual([
            "headOffice",
            "accounting in headOffice",
            "alice",
        ]);
        expect(recordOf(nested, "headOffice")).not.toHaveProperty("parent");
        expect(recordOf(nested, "alice")).not.toHaveProperty("parent");
    });
});

describe("nestInGroups records", () => {
    it("strips children from every record and keeps every other field", () => {
        const nested = nestInGroups([
            group("office", { children: ["alice"], pickedColor: "#ff0000" }),
            actor("alice", {
                parent: "office",
                children: [],
                legacyNote: { kept: true },
            }),
        ]);

        expect(nested.map((prepared) => fieldsOf(prepared.record))).toEqual([
            {
                id: "office",
                type: ElementType.GROUP,
                name: "",
                x: 10,
                y: 20,
                pickedColor: "#ff0000",
            },
            {
                id: "alice",
                type: ElementType.ACTOR + "Person",
                name: "",
                x: 10,
                y: 20,
                legacyNote: { kept: true },
                parent: "office",
            },
        ]);
    });

    it("keeps the bounds of every element", () => {
        const nested = nestInGroups([
            { ...actor("alice", { parent: "office" }), width: 40, height: 50 },
            { ...group("office"), x: 1, y: 2, width: 300, height: 200 },
        ]);

        expect(
            nested.map(({ id, type, x, y, width, height, groupId }) => ({
                id,
                type,
                x,
                y,
                width,
                height,
                groupId,
            })),
        ).toEqual([
            {
                id: "office",
                type: ElementType.GROUP,
                x: 1,
                y: 2,
                width: 300,
                height: 200,
                groupId: undefined,
            },
            {
                id: "alice",
                type: ElementType.ACTOR + "Person",
                x: 10,
                y: 20,
                width: 40,
                height: 50,
                groupId: "office",
            },
        ]);
    });

    it("never changes the elements it is given", () => {
        const given = [
            group("orphan", { parent: "ghost", children: ["x"] }),
            actor("alice", { parent: "orphan", children: [] }),
        ];
        const before = structuredClone(given);

        nestInGroups(given);

        expect(given).toEqual(before);
    });
});
