import { describe, expect, it } from "vitest";

import { elementConflictName, fieldConflictName } from "../mergeConflictName";

/** Worked examples of what the text merge names a conflict by (ADR DOC-7). */
describe("the name of a merge conflict", () => {
    it("names an element by its id", () => {
        expect(elementConflictName("shape_customer")).toBe("shape_customer");
    });

    it("names an element whose id begins with a slash behind a tilde", () => {
        expect(elementConflictName("/iconSet/name")).toBe("~/iconSet/name");
    });

    it("names a field by the JSON Pointer to it", () => {
        expect(fieldConflictName(["iconSet", "actors", "Cash.desk/2"])).toBe(
            "/iconSet/actors/Cash.desk~12",
        );
    });
});
