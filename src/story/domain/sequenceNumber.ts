/**
 * The sequence numbers import and the activity popup accept: whole numbers
 * from 1 up to a bound
 * (ADR DOC-2). The bound lies far above the number of sentences a domain
 * story is told in, and keeps the per-number state small, since the editor
 * keeps the parallel-activities allowance in an array indexed by sequence
 * number.
 */
export const MAX_SEQUENCE_NUMBER = 9999;

export function isSequenceNumber(value: unknown): value is number {
    return (
        Number.isInteger(value) &&
        (value as number) >= 1 &&
        (value as number) <= MAX_SEQUENCE_NUMBER
    );
}

/**
 * What a typed number means in the activity popup. The popup reads an empty
 * field as 0, which asks for no sequence number, so the activity gets the
 * next free one. Any other number is rounded and clamped into the range,
 * because the field's `min` does not stop a typed value.
 */
export function sequenceNumberFromInput(
    value: number | undefined,
): number | undefined {
    if (value === undefined || value === 0 || Number.isNaN(value)) {
        return undefined;
    }
    return Math.min(Math.max(Math.round(value), 1), MAX_SEQUENCE_NUMBER);
}
