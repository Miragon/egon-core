/**
 * Returns an index drawn uniformly at random from `[0, bound)`. Passed in, so
 * the domain stays free of a random-number API and a spec can fix the draws.
 */
export type RandomIndexSource = (bound: number) => number;

const LETTERS = "abcdefghijklmnopqrstuvwxyz";
const BASE36_CHARACTERS = "0123456789abcdefghijklmnopqrstuvwxyz";
const SUFFIX_TAIL_LENGTH = 11;

// Lowercase letters keep the whole id a valid unquoted CSS identifier, which
// egon.io's replay builds selectors from.
const PREFIX_PATTERN = /^[a-z]+$/;
const NEW_ELEMENT_ID_PATTERN = /^[a-z]+_[a-z][a-z0-9]{11}$/;

/**
 * A new element id (ADR DOC-6): the prefix, an underscore, one random letter
 * and eleven random base36 characters. The letter keeps the id from starting
 * with an egon.io id, which is the prefix and digits.
 */
export function newElementId(
    prefix: string,
    randomIndex: RandomIndexSource,
): string {
    if (!PREFIX_PATTERN.test(prefix)) {
        throw new Error(`invalid element id prefix ${JSON.stringify(prefix)}`);
    }

    let suffix = pick(LETTERS, randomIndex);
    for (let count = 0; count < SUFFIX_TAIL_LENGTH; count++) {
        suffix += pick(BASE36_CHARACTERS, randomIndex);
    }

    return `${prefix}_${suffix}`;
}

/** Whether `id` has the form of a new element id; older ids never do. */
export function isNewElementId(id: string): boolean {
    return NEW_ELEMENT_ID_PATTERN.test(id);
}

/**
 * Orders ids by code point, so a sorted story has the same order in every
 * runtime. `localeCompare()` follows the runtime's locale, and new ids put
 * random letters where locales disagree (ADR DOC-1, ADR DOC-6). Plain `<`
 * compares UTF-16 code units, which puts astral characters too early.
 */
export function compareElementIds(left: string, right: string): number {
    const leftPoints = left[Symbol.iterator]();
    const rightPoints = right[Symbol.iterator]();
    for (;;) {
        const leftNext = leftPoints.next();
        const rightNext = rightPoints.next();
        if (leftNext.done || rightNext.done) {
            return Number(!leftNext.done) - Number(!rightNext.done);
        }
        const difference =
            leftNext.value.codePointAt(0)! - rightNext.value.codePointAt(0)!;
        if (difference !== 0) return difference;
    }
}

function pick(characters: string, randomIndex: RandomIndexSource): string {
    const bound = characters.length;
    const index = randomIndex(bound);

    if (!Number.isInteger(index) || index < 0 || index >= bound) {
        throw new Error(
            `random source returned an index outside [0, ${bound})`,
        );
    }

    return characters[index];
}
