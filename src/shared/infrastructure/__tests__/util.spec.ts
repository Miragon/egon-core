import { describe, expect, it } from "vitest";

import { getAnnotationBracketSvg } from "../util";

describe("getAnnotationBracketSvg", () => {
    it("returns the bracket path for the default 30px height", () => {
        expect(getAnnotationBracketSvg(30)).toBe(
            "m 0, 0 m 10,0 l -10,0 l 0,30 l 10,0",
        );
    });

    it("scales the bracket spine to a non-default height", () => {
        expect(getAnnotationBracketSvg(85)).toBe(
            "m 0, 0 m 10,0 l -10,0 l 0,85 l 10,0",
        );
    });
});
