import { describe, expect, it } from "vitest";

import { starterIcons } from "../starterIcons";

describe("starterIcons", () => {
    it("exposes the frozen demo-derived starter pack", () => {
        expect(starterIcons.name).toBe("egon-default");
        expect(Object.keys(starterIcons.actors ?? {})).toEqual(["Person"]);
        expect(Object.keys(starterIcons.workObjects ?? {})).toEqual([
            "Document",
        ]);
        expect(starterIcons.actors?.["Person"]).toContain(
            "M12 4a4 4 0 1 1 0 8",
        );
        expect(starterIcons.workObjects?.["Document"]).toContain(
            "M6 2h8l6 6v16",
        );
        expect(Object.isFrozen(starterIcons)).toBe(true);
        expect(Object.isFrozen(starterIcons.actors)).toBe(true);
        expect(Object.isFrozen(starterIcons.workObjects)).toBe(true);
    });
});
