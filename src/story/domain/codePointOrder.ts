/**
 * Orders texts by code point, so a sort gives the same order in every
 * runtime. `localeCompare()` follows the runtime's locale, and plain `<`
 * compares UTF-16 code units, which puts astral characters too early.
 */
export function compareByCodePoint(left: string, right: string): number {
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
