import { describe, expect, it } from "vitest";

import { cryptoRandomIndex, randomIndexFromWords } from "../cryptoRandomIndex";

/**
 * Unit tier: no canvas. The word source is passed in, so the rejection of
 * the biased top of the 32-bit range is checked with fixed words.
 */

/** Fills each request with the next of the given 32-bit words. */
function words(
    ...values: number[]
): (target: Uint32Array<ArrayBuffer>) => void {
    let next = 0;
    return (target) => {
        target[0] = values[next++];
    };
}

describe("randomIndexFromWords", () => {
    it("reduces an accepted word modulo the bound", () => {
        expect(randomIndexFromWords(words(37))(36)).toBe(1);
        expect(randomIndexFromWords(words(0))(36)).toBe(0);
        expect(randomIndexFromWords(words(25))(26)).toBe(25);
    });

    // 2^32 = 36 * 119,304,647 + 4, so the top four words would favour 0–3.
    it("accepts the highest word below the biased top of the range", () => {
        expect(randomIndexFromWords(words(4_294_967_291))(36)).toBe(35);
    });

    it("rejects a word in the biased top of the range and draws again", () => {
        expect(randomIndexFromWords(words(4_294_967_292, 37))(36)).toBe(1);
        expect(randomIndexFromWords(words(4_294_967_295, 37))(36)).toBe(1);
    });
});

describe("cryptoRandomIndex", () => {
    it("draws indices inside the bound from crypto.getRandomValues", () => {
        const drawn = Array.from({ length: 2000 }, () => cryptoRandomIndex(26));

        for (const index of drawn) {
            expect(Number.isInteger(index)).toBe(true);
            expect(index).toBeGreaterThanOrEqual(0);
            expect(index).toBeLessThan(26);
        }
        // 2,000 draws miss one of 26 values with probability below 1e-30.
        expect(new Set(drawn).size).toBe(26);
    });
});
