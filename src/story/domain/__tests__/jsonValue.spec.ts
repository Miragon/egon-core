import { describe, expect, it } from "vitest";

import { aRefusal } from "../../../__tests__/helpers/aRefusal";
import { aNestedValue } from "../../../__tests__/builders/largeStories";
import {
    MAX_JSON_DEPTH,
    assertNestedWithinBound,
    copyJsonValue,
    sameJsonValue,
} from "../jsonValue";
import { JSON_TEXT, refusalOf } from "../storyDocumentRefusal";

/**
 * Levels, as these specs count them: the story document object is level 1,
 * and a value inside an object or a list of level n lies at level n + 1.
 * Only objects and lists count; a string or a number at level 1,001 is no
 * value nested 1,001 levels deep.
 */

type Nested = Readonly<Record<string, unknown>>;

/**
 * The objects of a chain from `aNestedValue`, outermost first, walked with a
 * loop: `toEqual` itself recurses once per level.
 */
function chainOf(value: Nested): Nested[] {
    const chain: Nested[] = [];
    for (let at: Nested | undefined = value; at; at = at["a"] as Nested) {
        chain.push(at);
    }
    return chain;
}

/** `levels` lists, each the only item of the one before. */
function aNestedList(levels: number): unknown[] {
    let value: unknown[] = [];
    for (let level = 1; level < levels; level++) {
        value = [value];
    }
    return value;
}

/** The story document that holds `notes` on its first element record. */
function aDocumentWithNotes(notes: unknown): unknown {
    return {
        iconSet: { name: "", actors: {}, workObjects: {} },
        domainStory: {
            businessObjects: [{ id: "actor_1", notes }],
        },
    };
}

describe("JSON values of a story document", () => {
    describe("copyJsonValue", () => {
        it("copies a 20,000-deep value", () => {
            const value = aNestedValue(20_000);

            const copy = copyJsonValue(value) as Nested;

            const original = chainOf(value);
            const copied = chainOf(copy);
            expect(copied).toHaveLength(20_000);
            expect(
                copied.filter((level, index) => level === original[index]),
            ).toEqual([]);
            expect(copied[19_999]).toEqual({});
        });

        it("copies objects and lists, so later changes to the value do not reach the copy", () => {
            const value = {
                title: "kept",
                list: [1, { deep: true }, [null]],
                none: null,
            };

            const copy = copyJsonValue(value);
            value.list.push(2);
            (value.list[1] as { deep: boolean }).deep = false;
            (value.list[2] as unknown[]).push(3);

            expect(copy).toEqual({
                title: "kept",
                list: [1, { deep: true }, [null]],
                none: null,
            });
            expect(Array.isArray((copy as Nested)["list"])).toBe(true);
        });

        it("keeps the order of the fields", () => {
            const copy = copyJsonValue({ b: 1, a: { d: 2, c: 3 } }) as Nested;

            expect(Object.keys(copy)).toEqual(["b", "a"]);
            expect(Object.keys(copy["a"] as Nested)).toEqual(["d", "c"]);
        });

        it("keeps the length of a list that ends in holes", () => {
            // eslint-disable-next-line no-sparse-arrays
            const copy = copyJsonValue([1, , ,]) as unknown[];

            expect(copy).toHaveLength(3);
        });

        it.each([["text"], [7], [true], [null], [undefined]])(
            "returns %j as it is",
            (value) => {
                expect(copyJsonValue(value)).toBe(value);
            },
        );

        it("keeps a field named __proto__ as a field", () => {
            const value = JSON.parse(
                '{"nested": {"__proto__": {"polluted": true}}}',
            );

            const nested = (copyJsonValue(value) as Nested)["nested"] as Nested;

            expect(Object.getPrototypeOf(nested)).toBe(Object.prototype);
            expect(Object.keys(nested)).toEqual(["__proto__"]);
            expect(
                Object.getOwnPropertyDescriptor(nested, "__proto__"),
            ).toEqual({
                value: { polluted: true },
                enumerable: true,
                writable: true,
                configurable: true,
            });
            expect(({} as Nested)["polluted"]).toBeUndefined();
        });
    });

    describe("sameJsonValue", () => {
        it("compares two 20,000-deep values", () => {
            const changed = aNestedValue(20_000);
            (chainOf(changed)[19_999] as Record<string, unknown>)["b"] = 1;

            expect(
                sameJsonValue(aNestedValue(20_000), aNestedValue(20_000)),
            ).toBe(true);
            expect(sameJsonValue(aNestedValue(20_000), changed)).toBe(false);
        });

        it("a list never equals a record", () => {
            expect(sameJsonValue([1], { 0: 1 })).toBe(false);
            expect(sameJsonValue({ 0: 1 }, [1])).toBe(false);
            expect(sameJsonValue([], {})).toBe(false);
        });

        it("key order does not count", () => {
            expect(
                sameJsonValue(
                    { a: 1, b: { c: 2, d: 3 } },
                    { b: { d: 3, c: 2 }, a: 1 },
                ),
            ).toBe(true);
        });

        it("compares lists by their items, in order", () => {
            expect(sameJsonValue([1, [2]], [1, [2]])).toBe(true);
            expect(sameJsonValue([1, 2], [2, 1])).toBe(false);
            expect(sameJsonValue([1], [1, 2])).toBe(false);
        });

        it("tells records apart that differ in a field, in a value or in their size", () => {
            expect(sameJsonValue({ a: 1 }, { a: 2 })).toBe(false);
            expect(sameJsonValue({ a: 1 }, { a: 1, b: 2 })).toBe(false);
            expect(sameJsonValue({ a: 1, b: 2 }, { a: 1 })).toBe(false);
            expect(sameJsonValue({ a: { b: 1 } }, { a: { b: 2 } })).toBe(false);
        });

        it("never reads a field the other record lacks as undefined", () => {
            expect(sameJsonValue({ a: undefined }, { b: undefined })).toBe(
                false,
            );
        });

        it.each([
            [1, 1, true],
            ["a", "a", true],
            [null, null, true],
            [1, "1", false],
            [null, {}, false],
            [{}, null, false],
            [0, [], false],
            [[], 0, false],
        ])("compares %j with %j as %j", (left, right, same) => {
            expect(sameJsonValue(left, right)).toBe(same);
        });
    });

    describe("assertNestedWithinBound", () => {
        it("bounds the nesting at 1,000 levels", () => {
            expect(MAX_JSON_DEPTH).toBe(1000);
        });

        it("a value nested 1,000 levels deep is within the bound", () => {
            expect(() =>
                assertNestedWithinBound(aNestedValue(1000)),
            ).not.toThrow();
            expect(() =>
                assertNestedWithinBound(aNestedList(1000)),
            ).not.toThrow();
        });

        it("a value nested 1,001 levels deep is not, and its path is named", () => {
            expect(() => assertNestedWithinBound(aNestedValue(1001))).toThrow(
                aRefusal("a.a.a.a: a value nested more than 1000 levels deep"),
            );
            expect(() => assertNestedWithinBound(aNestedList(1001))).toThrow(
                aRefusal(
                    "[0][0][0][0]: a value nested more than 1000 levels deep",
                ),
            );
        });

        it("names the element record and its field that hold the value", () => {
            // The document, domainStory, businessObjects and the element
            // record are levels 1 to 4, so the notes start at level 5.
            expect(() =>
                assertNestedWithinBound(aDocumentWithNotes(aNestedValue(996))),
            ).not.toThrow();
            expect(() =>
                assertNestedWithinBound(aDocumentWithNotes(aNestedValue(997))),
            ).toThrow(
                aRefusal(
                    "domainStory.businessObjects[0].notes: a value nested more than 1000 levels deep",
                ),
            );
        });

        it("names the first such value in document order", () => {
            const document = {
                shallow: aNestedValue(3),
                first: [aNestedValue(1001)],
                second: aNestedValue(1001),
            };

            expect(() => assertNestedWithinBound(document)).toThrow(
                aRefusal(
                    "first[0].a.a: a value nested more than 1000 levels deep",
                ),
            );
        });

        it("counts the levels of a value from where it lies in the story document", () => {
            const decodedAt = {
                field: { name: "iconSet", path: ["domain", JSON_TEXT] },
                level: 2,
            };

            expect(() =>
                assertNestedWithinBound(aNestedValue(999), decodedAt),
            ).not.toThrow();
            expect(() =>
                assertNestedWithinBound(aNestedValue(1000), decodedAt),
            ).toThrow(
                aRefusal(
                    "iconSet.a.a.a: a value nested more than 1000 levels deep",
                ),
            );
        });

        it("leads the path past the names of the message all the way to the value", () => {
            const document = { list: [0, aNestedList(998)], late: [[]] };

            const refusal = refusalOf(() =>
                assertNestedWithinBound({ before: [[1]], document }),
            );

            expect(refusal).toMatchObject({
                reason: "nested-too-deep",
                message:
                    "document.list[1][0]: a value nested more than 1000 levels deep",
            });
            expect(refusal?.path).toEqual([
                "document",
                "list",
                1,
                ...new Array<number>(997).fill(0),
            ]);
        });

        it("starts the path where the value lies", () => {
            const refusal = refusalOf(() =>
                assertNestedWithinBound(aNestedValue(1000), {
                    field: { name: "iconSet", path: ["domain", JSON_TEXT] },
                    level: 2,
                }),
            );

            expect(refusal?.path.slice(0, 3)).toEqual([
                "domain",
                { jsonText: true },
                "a",
            ]);
            expect(refusal?.path).toHaveLength(2 + 999);
        });

        it.each([["text"], [7], [null], [undefined]])(
            "finds no nesting in %j",
            (value) => {
                expect(() => assertNestedWithinBound(value)).not.toThrow();
            },
        );
    });
});
