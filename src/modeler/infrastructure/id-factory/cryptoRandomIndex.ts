import type { RandomIndexSource } from "../../../story/domain/elementId";

const WORD_RANGE = 2 ** 32;

/**
 * Turns uniform 32-bit words into uniform indices. A plain `word % bound`
 * would favour the low indices whenever `bound` does not divide 2^32, so
 * words from the biased top of the range are drawn again.
 */
export function randomIndexFromWords(
    fill: (target: Uint32Array<ArrayBuffer>) => void,
): RandomIndexSource {
    return (bound) => {
        const unbiasedLimit = WORD_RANGE - (WORD_RANGE % bound);
        const word = new Uint32Array(1);
        do {
            fill(word);
        } while (word[0] >= unbiasedLimit);
        return word[0] % bound;
    };
}

/** Uniform indices from the platform's cryptographic random source. */
export const cryptoRandomIndex: RandomIndexSource = randomIndexFromWords(
    (target) => {
        globalThis.crypto.getRandomValues(target);
    },
);
