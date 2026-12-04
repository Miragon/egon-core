import { describe, expect, it } from "vitest";

import { compareByCodePoint } from "../codePointOrder";

describe("compareByCodePoint", () => {
    it.each([
        // Lithuanian collation puts "y" between "i" and "j".
        ["a letter by its code point, whatever the locale", "j", "y"],
        ["an upper-case letter before every lower-case one", "Zeta", "alpha"],
        ["a digit before a letter", "9", "a"],
        [
            "a shorter text before a longer one it starts",
            "x-vendor",
            "x-vendor2",
        ],
        ["a basic-plane character by its code point", "é", "中"],
        // UTF-16 code units would put the emoji's surrogate pair first.
        ["an astral character after the basic plane", "�", "\u{1F600}"],
    ])("orders %s", (_, first, second) => {
        expect(compareByCodePoint(first, second)).toBeLessThan(0);
        expect(compareByCodePoint(second, first)).toBeGreaterThan(0);
    });

    it("finds a text equal to itself", () => {
        expect(compareByCodePoint("x-vendor", "x-vendor")).toBe(0);
    });

    it("finds the empty text equal to itself and before every other text", () => {
        expect(compareByCodePoint("", "")).toBe(0);
        expect(compareByCodePoint("", "\u0000")).toBeLessThan(0);
    });
});
