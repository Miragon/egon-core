import { describe, expect, it } from "vitest";

import { containerAt } from "../dropTarget";
import { ElementType } from "../elementTypes";
import type { PlacedElement } from "../groupTree";

const ACTOR = `${ElementType.ACTOR}Person`;

function group(
    id: string,
    [x, y, width, height]: [number, number, number, number],
    contents: PlacedElement[] = [],
): PlacedElement {
    return {
        id,
        type: ElementType.GROUP,
        bounds: { x, y, width, height },
        contents,
    };
}

function actor(id: string, x: number, y: number): PlacedElement {
    return {
        id,
        type: ACTOR,
        bounds: { x, y, width: 75, height: 75 },
        contents: [],
    };
}

function storyOf(...contents: PlacedElement[]): PlacedElement {
    return { id: "background", type: "", contents };
}

const POINT = { x: 200, y: 200 };

describe("the container an element is placed in", () => {
    it("is the background of an empty story", () => {
        expect(containerAt(storyOf(), POINT)).toBe("background");
    });

    it("is the group that lies there", () => {
        const story = storyOf(group("g", [100, 100, 300, 200]));

        expect(containerAt(story, POINT)).toBe("g");
        expect(containerAt(story, { x: 401, y: 200 })).toBe("background");
    });

    it("is never an actor or an activity that lies there", () => {
        const activity: PlacedElement = {
            id: "activity",
            type: ElementType.ACTIVITY,
            contents: [],
        };

        expect(
            containerAt(
                storyOf(
                    group("g", [100, 100, 300, 200], [actor("a", 180, 180)]),
                    activity,
                ),
                POINT,
            ),
        ).toBe("g");
        expect(containerAt(storyOf(actor("a", 180, 180)), POINT)).toBe(
            "background",
        );
    });

    it("is the innermost of nested groups", () => {
        const inner = group("inner", [150, 150, 150, 150]);

        expect(
            containerAt(
                storyOf(group("outer", [100, 100, 300, 300], [inner])),
                POINT,
            ),
        ).toBe("inner");
    });

    it("is a member that reaches out of its group", () => {
        const inner = group("inner", [150, 150, 150, 150]);

        expect(
            containerAt(
                storyOf(group("outer", [100, 100, 80, 80], [inner])),
                POINT,
            ),
        ).toBe("inner");
    });

    it("is the group drawn last of those that overlap there", () => {
        const back = group(
            "back",
            [100, 100, 300, 300],
            [group("member of back", [150, 150, 150, 150])],
        );
        const front = group("front", [120, 120, 300, 300]);

        expect(containerAt(storyOf(back, front), POINT)).toBe("front");
        expect(containerAt(storyOf(front, back), POINT)).toBe("member of back");
    });

    it("finds a group 20,000 levels deep", () => {
        let nested = group("g0", [100, 100, 300, 300]);
        for (let level = 1; level < 20_000; level++) {
            nested = group(`g${level}`, [100, 100, 300, 300], [nested]);
        }

        expect(containerAt(storyOf(nested), POINT)).toBe("g0");
    });
});
