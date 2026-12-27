import { describe, expect, it } from "vitest";
import { Dictionary, Entry, hasRecordEntry } from "../dictionary";

describe("Dictionary", () => {
    it("starts empty", () => {
        const dictionary = new Dictionary<string>();

        expect(dictionary.length).toBe(0);
        expect(dictionary.isEmpty()).toBe(true);
        expect(dictionary.keysArray()).toEqual([]);
    });

    it("stores a value under its key via set()", () => {
        const dictionary = new Dictionary<string>();

        dictionary.set("actor", "<svg/>");

        expect(dictionary.has("actor")).toBe(true);
        expect(dictionary.get("actor")).toBe("<svg/>");
        expect(dictionary.length).toBe(1);
        expect(dictionary.isEmpty()).toBe(false);
    });

    it("does not overwrite an existing key on set()", () => {
        const dictionary = new Dictionary<string>();

        dictionary.set("actor", "<first/>");
        dictionary.set("actor", "<second/>");

        expect(dictionary.get("actor")).toBe("<first/>");
        expect(dictionary.length).toBe(1);
    });

    it("appends an Entry via putEntry() but keeps the first write for a key", () => {
        const dictionary = new Dictionary<string>();

        dictionary.putEntry(new Entry("<first/>", "actor"));
        dictionary.putEntry(new Entry("<second/>", "actor"));

        expect(dictionary.get("actor")).toBe("<first/>");
        expect(dictionary.length).toBe(1);
    });

    it("merges another dictionary via appendDict() without overwriting", () => {
        const target = new Dictionary<string>();
        target.set("actor", "<original/>");
        const source = new Dictionary<string>();
        source.set("actor", "<incoming/>");
        source.set("workObject", "<new/>");

        target.appendDict(source);

        expect(target.keysArray()).toEqual(["actor", "workObject"]);
        expect(target.get("actor")).toBe("<original/>");
        expect(target.get("workObject")).toBe("<new/>");
    });

    it("replaces the value of a present key in its place via replace()", () => {
        const dictionary = new Dictionary<string>();
        dictionary.set("a", "1");
        dictionary.set("b", "2");
        dictionary.set("c", "3");

        dictionary.replace("b", "two");

        expect(dictionary.keysArray()).toEqual(["a", "b", "c"]);
        expect(dictionary.get("b")).toBe("two");
        expect(dictionary.length).toBe(3);
    });

    it("appends an absent key via replace()", () => {
        const dictionary = new Dictionary<string>();
        dictionary.set("a", "1");

        dictionary.replace("b", "2");

        expect(dictionary.keysArray()).toEqual(["a", "b"]);
        expect(dictionary.get("b")).toBe("2");
    });

    it("leaves a dictionary that shares the entry alone on replace()", () => {
        const source = new Dictionary<string>();
        source.set("a", "1");
        const sharing = new Dictionary<string>();
        sharing.appendDict(source);

        sharing.replace("a", "one");

        expect(source.get("a")).toBe("1");
        expect(sharing.get("a")).toBe("one");
    });

    it("returns keys in insertion order via keysArray()", () => {
        const dictionary = new Dictionary<string>();

        dictionary.set("a", "1");
        dictionary.set("b", "2");
        dictionary.set("c", "3");

        expect(dictionary.keysArray()).toEqual(["a", "b", "c"]);
    });

    it("all() returns a copy that a later set does not change", () => {
        const dictionary = new Dictionary<string>();
        dictionary.set("a", "1");

        const entries = dictionary.all();
        dictionary.set("b", "2");

        expect(entries.map(({ key }) => key)).toEqual(["a"]);
    });

    it("keysArray() returns a copy", () => {
        const dictionary = new Dictionary<string>();
        dictionary.set("a", "1");

        const keys = dictionary.keysArray();
        keys.push("b");
        dictionary.set("c", "3");

        expect(keys).toEqual(["a", "b"]);
        expect(dictionary.keysArray()).toEqual(["a", "c"]);
    });

    it("keeps the place of the first write through replace(), delete(), putEntry() and appendDict()", () => {
        const dictionary = new Dictionary<string>();
        dictionary.set("a", "1");
        dictionary.set("b", "2");
        dictionary.set("c", "3");
        const incoming = new Dictionary<string>();
        incoming.set("d", "4");
        incoming.set("a", "x");

        dictionary.replace("a", "one");
        dictionary.delete("b");
        dictionary.putEntry(new Entry("two", "b"));
        dictionary.set("c", "three");
        dictionary.appendDict(incoming);

        expect(dictionary.all().map(({ key, value }) => [key, value])).toEqual([
            ["a", "one"],
            ["c", "3"],
            ["b", "two"],
            ["d", "4"],
        ]);
        expect(dictionary.length).toBe(4);
    });

    it("removes a single key via delete()", () => {
        const dictionary = new Dictionary<string>();
        dictionary.set("a", "1");
        dictionary.set("b", "2");

        dictionary.delete("a");

        expect(dictionary.has("a")).toBe(false);
        expect(dictionary.keysArray()).toEqual(["b"]);
    });

    it("empties itself via clear()", () => {
        const dictionary = new Dictionary<string>();
        dictionary.set("a", "1");
        dictionary.set("b", "2");

        dictionary.clear();

        expect(dictionary.isEmpty()).toBe(true);
        expect(dictionary.length).toBe(0);
    });

    it("throws on get() for a missing key", () => {
        const dictionary = new Dictionary<string>();

        expect(() => dictionary.get("missing")).toThrow(
            "Key missing not found in dictionary",
        );
    });

    it("returns an empty value on get(), because the key is there", () => {
        const dictionary = new Dictionary<string>();
        dictionary.set("Person", "");

        expect(dictionary.get("Person")).toBe("");
    });

    it("returns undefined on find() for a missing key", () => {
        const dictionary = new Dictionary<string>();

        expect(dictionary.find("missing")).toBeUndefined();
    });

    it("returns the value on find() for a present key", () => {
        const dictionary = new Dictionary<string>();
        dictionary.set("actor", "<svg/>");

        expect(dictionary.find("actor")).toBe("<svg/>");
    });

    it("round-trips through toRecord()/fromRecord()", () => {
        const dictionary = new Dictionary<string>();
        dictionary.set("actor", "<a/>");
        dictionary.set("workObject", "<w/>");

        const record = dictionary.toRecord();
        expect(record).toEqual({ actor: "<a/>", workObject: "<w/>" });

        const restored = Dictionary.fromRecord(record);
        expect(restored.keysArray()).toEqual(["actor", "workObject"]);
        expect(restored.get("actor")).toBe("<a/>");
        expect(restored.get("workObject")).toBe("<w/>");
    });

    it("keeps an entry named __proto__ as an own key of the record", () => {
        const dictionary = new Dictionary<string>();
        dictionary.set("__proto__", "<p/>");
        dictionary.set("actor", "<a/>");

        const record = dictionary.toRecord();

        expect(Object.keys(record)).toEqual(["__proto__", "actor"]);
        expect(Object.getOwnPropertyDescriptor(record, "__proto__")).toEqual({
            value: "<p/>",
            writable: true,
            enumerable: true,
            configurable: true,
        });
        expect(Object.getPrototypeOf(record)).toBe(Object.prototype);
    });

    it("skips null/undefined values in fromRecord()", () => {
        const record: Record<string, string | null | undefined> = {
            actor: "<svg/>",
            missingIcon: null,
            undefinedIcon: undefined,
        };

        const dictionary = Dictionary.fromRecord(record);

        expect(dictionary.keysArray()).toEqual(["actor"]);
        expect(dictionary.has("missingIcon")).toBe(false);
        expect(dictionary.has("undefinedIcon")).toBe(false);
    });
});

describe("hasRecordEntry", () => {
    it.each(["toString", "constructor", "hasOwnProperty", "__proto__"])(
        "finds no entry named %s in an empty record",
        (key) => {
            expect(hasRecordEntry({}, key)).toBe(false);
        },
    );

    it("finds an own entry, also one named __proto__", () => {
        const record = new Dictionary<string>();
        record.set("Person", "<person/>");
        record.set("__proto__", "<p/>");

        expect(hasRecordEntry(record.toRecord(), "Person")).toBe(true);
        expect(hasRecordEntry(record.toRecord(), "__proto__")).toBe(true);
        expect(hasRecordEntry(record.toRecord(), "Robot")).toBe(false);
    });
});
