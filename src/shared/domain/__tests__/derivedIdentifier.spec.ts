import { describe, expect, it } from "vitest";

import {
    derivedIdentifier,
    jsonPointer,
    nameBesideJsonPointers,
} from "../derivedIdentifier";

/**
 * Worked examples of ADR ARC-12: a letter or digit stands for itself, every
 * other character for "_", its code point in hexadecimal and "_", and "-"
 * joins the prefix and the parts.
 */
describe("derivedIdentifier", () => {
    it("joins the prefix and the parts with hyphens, keeping letters and digits", () => {
        expect(
            derivedIdentifier("replace-with", ["workObject", "Folder2"]),
        ).toBe("replace-with-workObject-Folder2");
    });

    it("is the prefix alone without parts", () => {
        expect(derivedIdentifier("prefix", [])).toBe("prefix");
    });

    it("spells an empty part as nothing between its hyphens", () => {
        expect(derivedIdentifier("p", ["", "x", ""])).toBe("p--x-");
    });

    it.each([
        ["A", "A"],
        ["Z", "Z"],
        ["a", "a"],
        ["z", "z"],
        ["0", "0"],
        ["9", "9"],
        ["/", "_2f_"],
        [":", "_3a_"],
        ["@", "_40_"],
        ["[", "_5b_"],
        ["`", "_60_"],
        ["{", "_7b_"],
        [".", "_2e_"],
        ["_", "_5f_"],
        ["-", "_2d_"],
        [" ", "_20_"],
        ["\n", "_a_"],
        ["Ä", "_c4_"],
        ["😀", "_1f600_"],
        ["\uD83D", "_d83d_"],
    ])("spells %j as %j", (character, spelled) => {
        expect(derivedIdentifier("p", [character])).toBe(`p-${spelled}`);
    });

    it("spells every character of a part", () => {
        expect(derivedIdentifier("p", ["a.b c"])).toBe("p-a_2e_b_20_c");
    });

    it.each([
        ["Folder", "folder"],
        ["My.Icon", "My_Icon"],
        ["a b", "a_b"],
        ["2fa", "_2fa"],
        ["x", "_78_"],
        ["rgb(10.5,2,3)", "rgb(10,5.2,3)"],
    ])("keeps %j and %j apart", (left, right) => {
        expect(derivedIdentifier("p", [left])).not.toBe(
            derivedIdentifier("p", [right]),
        );
    });

    it("keeps parts apart whatever they hold", () => {
        expect(derivedIdentifier("p", ["a-b", "c"])).not.toBe(
            derivedIdentifier("p", ["a", "b-c"]),
        );
    });
});

/** Worked examples of RFC 6901 and of ADR ARC-12's names beside pointers. */
describe("jsonPointer", () => {
    it("puts a slash before each segment", () => {
        expect(jsonPointer(["domainStory", "scope", "granularity"])).toBe(
            "/domainStory/scope/granularity",
        );
    });

    it("is empty for the whole document", () => {
        expect(jsonPointer([])).toBe("");
    });

    it("spells an empty segment as nothing after its slash", () => {
        expect(jsonPointer(["", "a", ""])).toBe("//a/");
    });

    it("keeps a dot, a space and every other character as it is", () => {
        expect(jsonPointer(["a.b c", "Ä😀:"])).toBe("/a.b c/Ä😀:");
    });

    it("spells a tilde as ~0 and a slash as ~1, wherever they stand", () => {
        expect(jsonPointer(["~a/b~", "/~1"])).toBe("/~0a~1b~0/~1~01");
    });

    it.each([
        [["a.b"], ["a", "b"]],
        [["a/b"], ["a", "b"]],
        [["a~1b"], ["a/b"]],
        [["a~0b"], ["a~b"]],
        [[""], []],
    ])("keeps %j and %j apart", (left, right) => {
        expect(jsonPointer(left)).not.toBe(jsonPointer(right));
    });
});

describe("nameBesideJsonPointers", () => {
    it.each([
        ["shape_customer", "shape_customer"],
        ["a/b", "a/b"],
        ["a~b", "a~b"],
        [".", "."],
        ["/", "~/"],
        ["/domainStory/title", "~/domainStory/title"],
        ["~", "~~"],
        ["~/a", "~~/a"],
        ["", "~"],
    ])("spells %j as %j", (name, spelled) => {
        expect(nameBesideJsonPointers(name)).toBe(spelled);
    });

    it.each([
        ["/a", ["a"]],
        ["", []],
    ] as const)(
        "keeps the name %j apart from the pointer to %j",
        (name, segments) => {
            expect(nameBesideJsonPointers(name)).not.toBe(
                jsonPointer(segments),
            );
        },
    );
});
