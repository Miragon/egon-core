import { describe, expect, it } from "vitest";
import { nestInGroups, type PreparedElement } from "../groupNesting";
import type { BusinessObject } from "../businessObject";
import { ElementTypes } from "../elementTypes";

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
    element(id, ElementTypes.GROUP, fields);
const actor = (id: string, fields: Record<string, unknown> = {}) =>
    element(id, ElementTypes.ACTOR + "Person", fields);
const workObject = (id: string, fields: Record<string, unknown> = {}) =>
    element(id, ElementTypes.WORKOBJECT + "Document", fields);

/** Draw order, each element written as `id` or `id in groupId`. */
function drawOrder(elements: readonly PreparedElement[]): string[] {
    return elements.map((prepared) =>
        prepared.groupId === undefined
            ? prepared.id
            : `${prepared.id} in ${prepared.groupId}`,
    );
}

function fieldsOf(record: BusinessObject): Record<string, unknown> {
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

describe("nestInGroups invalid group membership", () => {
    it("draws a group whose parent is missing at the root, after the groups that resolve", () => {
        const nested = nestInGroups([
            group("orphan", { parent: "ghost" }),
            group("office"),
        ]);

        expect(drawOrder(nested)).toEqual(["office", "orphan"]);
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

    // Characterization: a group lying in a cycle could be nested in the
    // cycle's group once that falls back to the root, but import draws it at
    // the root too.
    it("draws a group that lies in a group of a cycle at the root as well", () => {
        const nested = nestInGroups([
            group("a", { parent: "b" }),
            group("b", { parent: "a" }),
            group("c", { parent: "a" }),
        ]);

        expect(drawOrder(nested)).toEqual(["a", "b", "c"]);
        expect(recordOf(nested, "c")).not.toHaveProperty("parent");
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
                type: ElementTypes.GROUP,
                name: "",
                x: 10,
                y: 20,
                pickedColor: "#ff0000",
            },
            {
                id: "alice",
                type: ElementTypes.ACTOR + "Person",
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
                type: ElementTypes.GROUP,
                x: 1,
                y: 2,
                width: 300,
                height: 200,
                groupId: undefined,
            },
            {
                id: "alice",
                type: ElementTypes.ACTOR + "Person",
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
