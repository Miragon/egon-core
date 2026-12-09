import { describe, expect, it } from "vitest";
import {
    isSequenceNumber,
    MAX_SEQUENCE_NUMBER,
    sequenceNumberFromInput,
} from "../sequenceNumber";

describe("MAX_SEQUENCE_NUMBER", () => {
    it("allows four digits", () => {
        expect(MAX_SEQUENCE_NUMBER).toBe(9999);
    });
});

describe("isSequenceNumber", () => {
    it.each([
        { value: 1, why: "the first sentence" },
        { value: 2, why: "a later sentence" },
        { value: 9998, why: "just below the bound" },
        { value: 9999, why: "the bound itself" },
    ])("accepts $value ($why)", ({ value }) => {
        expect(isSequenceNumber(value)).toBe(true);
    });

    it.each([
        { value: 0, why: "zero means no sequence number" },
        { value: -1, why: "negative" },
        { value: 0.5, why: "fractional below 1" },
        { value: 2.5, why: "fractional" },
        { value: 10000, why: "just above the bound" },
        { value: 4294967294, why: "huge" },
        { value: Number.NaN, why: "not a number" },
        { value: Number.POSITIVE_INFINITY, why: "infinite" },
        { value: "3", why: "a string" },
        { value: null, why: "null" },
        { value: undefined, why: "missing" },
    ])("rejects $value ($why)", ({ value }) => {
        expect(isSequenceNumber(value)).toBe(false);
    });
});

describe("sequenceNumberFromInput", () => {
    it.each([
        { input: 1, expected: 1, why: "a sequence number stays as it is" },
        { input: 9999, expected: 9999, why: "the bound stays as it is" },
        { input: 10000, expected: 9999, why: "above the bound is clamped" },
        { input: 4294967294, expected: 9999, why: "a huge number is clamped" },
        {
            input: Number.POSITIVE_INFINITY,
            expected: 9999,
            why: "infinity is clamped",
        },
        { input: -1, expected: 1, why: "a negative number is clamped" },
        { input: 0.4, expected: 1, why: "a fraction below 1 is clamped" },
        { input: 2.4, expected: 2, why: "a fraction below .5 rounds down" },
        { input: 2.5, expected: 3, why: "a fraction from .5 rounds up" },
    ])("turns $input into $expected ($why)", ({ input, expected }) => {
        expect(sequenceNumberFromInput(input)).toBe(expected);
    });

    it.each([
        { input: 0, why: "the popup reads an empty field as 0" },
        { input: Number.NaN, why: "not a number" },
        { input: undefined, why: "no field" },
    ])("gives no sequence number for $input ($why)", ({ input }) => {
        expect(sequenceNumberFromInput(input)).toBeUndefined();
    });
});
