import { describe, expect, it } from "vitest";

import { compareElementIds, isNewElementId, newElementId } from "../elementId";

/** Plays back fixed indices in order, so one call yields one worked example. */
function indices(...values: number[]): (bound: number) => number {
    let next = 0;
    return () => values[next++];
}

/** mulberry32: a small seeded generator, so a large sample stays reproducible. */
function seeded(seed: number): (bound: number) => number {
    let state = seed;
    return (bound) => {
        state = (state + 0x6d2b79f5) | 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        const unit = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        return Math.floor(unit * bound);
    };
}

/** The ASCII subset of a CSS <ident-token>, as an unquoted `#id` selector needs it. */
const UNQUOTED_CSS_IDENTIFIER = /^-?[_a-zA-Z][_a-zA-Z0-9-]*$/;

/** egon.io's own ids: the prefix, an underscore and digits. */
const EGON_IO_STYLE_ID = /^[a-z]+_[0-9]+$/;

describe("newElementId", () => {
    it("builds the worked example of ADR DOC-6 from its indices", () => {
        const id = newElementId(
            "shape",
            indices(10, 3, 33, 9, 26, 0, 10, 7, 22, 2, 11, 35),
        );

        expect(id).toBe("shape_k3x9q0a7m2bz");
    });

    it("uses the prefix it is given", () => {
        expect(newElementId("connection", () => 0)).toBe(
            "connection_a00000000000",
        );
    });

    it("starts the suffix with a letter even at the lowest index", () => {
        expect(newElementId("shape", () => 0)).toBe("shape_a00000000000");
    });

    it("draws the first character from 26 letters and the rest from 36 characters", () => {
        expect(newElementId("shape", (bound) => bound - 1)).toBe(
            "shape_zzzzzzzzzzzz",
        );
    });

    it.each([
        [0, "a"],
        [9, "j"],
        [10, "k"],
        [25, "z"],
    ])("maps the first index %i to the letter %s", (index, letter) => {
        expect(
            newElementId("shape", indices(index, ...Array(11).fill(0))),
        ).toBe(`shape_${letter}00000000000`);
    });

    it.each([
        [0, "0"],
        [9, "9"],
        [10, "a"],
        [35, "z"],
    ])("maps a later index %i to the character %s", (index, character) => {
        expect(
            newElementId("shape", indices(0, ...Array(11).fill(index))),
        ).toBe(`shape_a${character.repeat(11)}`);
    });

    it.each(["", "Shape", "1shape", "shape_", "sh ape", "-shape", "shäpe"])(
        "rejects the prefix %j, which would not keep the id a lowercase CSS identifier",
        (prefix) => {
            expect(() => newElementId(prefix, () => 0)).toThrow(
                `invalid element id prefix ${JSON.stringify(prefix)}`,
            );
        },
    );

    it.each([
        ["below the range", () => -1],
        ["at the bound", (bound: number) => bound],
        ["not an integer", () => 0.5],
        ["not a number", () => Number.NaN],
    ])("rejects a random source whose index is %s", (_, source) => {
        expect(() => newElementId("shape", source)).toThrow(
            "random source returned an index outside [0, 26)",
        );
    });

    it("rejects an out-of-range index after the first character too", () => {
        expect(() =>
            newElementId("shape", indices(0, 36, ...Array(10).fill(0))),
        ).toThrow("random source returned an index outside [0, 36)");
    });

    describe("over a seeded sample of 2,000 ids", () => {
        const sample = (() => {
            const source = seeded(7);
            return Array.from({ length: 2000 }, (_, index) =>
                newElementId(index % 2 === 0 ? "shape" : "connection", source),
            );
        })();

        it("gives every id the documented shape", () => {
            for (const id of sample) {
                expect(id).toMatch(/^(shape|connection)_[a-z][a-z0-9]{11}$/);
            }
        });

        it("keeps every id a valid unquoted CSS identifier", () => {
            for (const id of sample) {
                expect(id).toMatch(UNQUOTED_CSS_IDENTIFIER);
            }
        });

        it("never starts a new id with an egon.io-style id", () => {
            for (const id of sample) {
                const [prefix] = id.split("_");
                for (
                    let length = prefix.length + 2;
                    length <= id.length;
                    length++
                ) {
                    expect(id.slice(0, length)).not.toMatch(EGON_IO_STYLE_ID);
                }
            }
        });

        it("draws distinct ids from one source", () => {
            expect(new Set(sample).size).toBe(2000);
        });
    });
});

describe("isNewElementId", () => {
    it.each([
        "shape_k3x9q0a7m2bz",
        "connection_a00000000000",
        "shape_zzzzzzzzzzzz",
        "label_m00000000000",
    ])("accepts %s", (id) => {
        expect(isNewElementId(id)).toBe(true);
    });

    it.each([
        ["an egon.io id", "shape_1234"],
        ["a suffix that starts with a digit", "shape_0k3x9q0a7m2b"],
        ["eleven suffix characters", "shape_k3x9q0a7m2b"],
        ["thirteen suffix characters", "shape_k3x9q0a7m2bza"],
        ["upper-case characters", "shape_K3X9Q0A7M2BZ"],
        ["an upper-case prefix", "Shape_k3x9q0a7m2bz"],
        ["no prefix", "_k3x9q0a7m2bz"],
        ["a hyphen as separator", "shape-k3x9q0a7m2bz"],
        ["a leading space", " shape_k3x9q0a7m2bz"],
        ["a trailing newline", "shape_k3x9q0a7m2bz\n"],
        ["a non-base36 character", "shape_k3x9q0a7m2b_"],
        ["the empty string", ""],
    ])("rejects %s", (_, id) => {
        expect(isNewElementId(id)).toBe(false);
    });

    it("accepts what newElementId builds", () => {
        const source = seeded(3);
        for (let count = 0; count < 100; count++) {
            expect(isNewElementId(newElementId("shape", source))).toBe(true);
        }
    });
});

describe("compareElementIds", () => {
    it.each([
        // Lithuanian collation puts "y" between "i" and "j".
        [
            "a letter by its code point, whatever the locale",
            "shape_kj",
            "shape_ky",
        ],
        [
            "an upper-case letter before every lower-case one",
            "shape_B",
            "shape_a",
        ],
        ["a digit before a letter", "shape_1234", "shape_a00000000000"],
        ["an underscore after an upper-case letter", "shape_Z", "shape__"],
        ["an underscore before a lower-case letter", "shape__", "shape_a"],
        ["a shorter id before a longer one it starts", "shape_12", "shape_123"],
        ["connections before shapes", "connection_zzzz", "shape_0000"],
        // UTF-16 code units would put the emoji's surrogate pair first.
        [
            "an astral character after the basic plane",
            "shape_\uFFFD",
            "shape_\u{1F600}",
        ],
    ])("orders %s", (_, first, second) => {
        expect(compareElementIds(first, second)).toBeLessThan(0);
        expect(compareElementIds(second, first)).toBeGreaterThan(0);
    });

    it("finds an id equal to itself", () => {
        expect(
            compareElementIds("shape_k3x9q0a7m2bz", "shape_k3x9q0a7m2bz"),
        ).toBe(0);
    });

    it("sorts a mixed story into one order", () => {
        expect(
            [
                "shape_ky",
                "shape_a",
                "connection_9",
                "shape_B",
                "shape_kj",
                "shape_1",
            ].sort(compareElementIds),
        ).toEqual([
            "connection_9",
            "shape_1",
            "shape_B",
            "shape_a",
            "shape_kj",
            "shape_ky",
        ]);
    });
});
