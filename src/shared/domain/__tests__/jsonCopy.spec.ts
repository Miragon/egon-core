import { describe, expect, it } from "vitest";

import { copyAsJson } from "../jsonCopy";

/**
 * The export hands hosts the copy that `JSON.parse(JSON.stringify(value))`
 * used to give them, so the expected values are what that round trip returns.
 */
describe("copyAsJson", () => {
    it("copies nested objects and arrays into new ones with the same content", () => {
        const waypoint = { x: 1, y: 2, original: { x: 3, y: 4 } };
        const source = { id: "connection_1", waypoints: [waypoint] };

        const copy = copyAsJson(source);

        expect(copy).toEqual({
            id: "connection_1",
            waypoints: [{ x: 1, y: 2, original: { x: 3, y: 4 } }],
        });
        expect(copy).not.toBe(source);
        expect(copy.waypoints).not.toBe(source.waypoints);
        expect(copy.waypoints[0]).not.toBe(waypoint);
        expect(copy.waypoints[0]!.original).not.toBe(waypoint.original);
    });

    it("keeps strings, booleans and null as they are", () => {
        expect(copyAsJson({ text: "a", flag: false, none: null })).toEqual({
            text: "a",
            flag: false,
            none: null,
        });
    });

    it("drops a property whose value is undefined, a function or a symbol", () => {
        const copy = copyAsJson({
            kept: 1,
            missing: undefined,
            method: () => 1,
            marker: Symbol("marker"),
        });

        expect(copy).toEqual({ kept: 1 });
        expect(Object.keys(copy)).toEqual(["kept"]);
    });

    it("writes null for an array entry that is undefined, a function, a symbol or a hole", () => {
        // eslint-disable-next-line no-sparse-arrays
        const source = [undefined, () => 1, Symbol("marker"), , 5];

        expect(copyAsJson(source)).toEqual([null, null, null, null, 5]);
    });

    it("writes null for numbers JSON cannot hold, and zero for negative zero", () => {
        const copy = copyAsJson([NaN, Infinity, -Infinity, -0, 2.5]);

        expect(copy).toEqual([null, null, null, 0, 2.5]);
        expect(Object.is(copy[3], 0)).toBe(true);
    });

    it("copies what toJSON returns, called with the property name, the index or an empty root key", () => {
        const keys: string[] = [];
        const tracked = (value: string) => ({
            toJSON(key: string) {
                keys.push(key);
                return { value };
            },
        });

        const copy = copyAsJson({
            when: new Date(Date.UTC(2026, 0, 2)),
            list: [tracked("in a list")],
            named: tracked("named"),
        });
        const root = copyAsJson(tracked("root"));

        expect(copy).toEqual({
            when: "2026-01-02T00:00:00.000Z",
            list: [{ value: "in a list" }],
            named: { value: "named" },
        });
        expect(root).toEqual({ value: "root" });
        expect(keys).toEqual(["0", "named", ""]);
    });

    it("unwraps boxed numbers, strings and booleans", () => {
        const copy = copyAsJson([
            Object(3),
            Object("text"),
            Object(false),
            Object(NaN),
        ]);

        expect(copy).toEqual([3, "text", false, null]);
    });

    it("copies a class instance as a plain object of its own enumerable properties", () => {
        class Envelope {
            constructor(
                readonly iconSet: { name: string },
                readonly domainStory: { title: string },
            ) {}
            get derived(): string {
                return "not an own property";
            }
        }

        const copy = copyAsJson(
            new Envelope({ name: "set" }, { title: "story" }),
        );

        expect(copy).toEqual({
            iconSet: { name: "set" },
            domainStory: { title: "story" },
        });
        expect(Object.getPrototypeOf(copy)).toBe(Object.prototype);
        expect(Object.keys(copy)).toEqual(["iconSet", "domainStory"]);
    });

    it("keeps the property order, integer-like names first", () => {
        const copy = copyAsJson({ b: 1, 2: "two", a: 2, 1: "one" });

        expect(Object.keys(copy)).toEqual(["1", "2", "b", "a"]);
    });

    it("keeps a property named __proto__ as an own property", () => {
        const source = JSON.parse('{"__proto__": {"polluted": true}}');

        const copy = copyAsJson(source);

        expect(Object.keys(copy)).toEqual(["__proto__"]);
        expect(Object.getPrototypeOf(copy)).toBe(Object.prototype);
        expect((copy as { polluted?: boolean }).polluted).toBeUndefined();
    });

    it("copies a value that is reached twice without a cycle, twice", () => {
        const shared = { x: 1 };

        const copy = copyAsJson({ first: shared, second: shared });

        expect(copy).toEqual({ first: { x: 1 }, second: { x: 1 } });
        expect(copy.first).not.toBe(copy.second);
    });

    it("rejects a cyclic value", () => {
        const cyclic: { self?: unknown } = {};
        cyclic.self = { back: cyclic };

        expect(() => copyAsJson(cyclic)).toThrow(TypeError);
    });

    it("rejects a big integer", () => {
        expect(() => copyAsJson({ big: BigInt(1) })).toThrow(TypeError);
    });

    it("returns undefined for an undefined root", () => {
        expect(copyAsJson(undefined)).toBeUndefined();
    });
});
