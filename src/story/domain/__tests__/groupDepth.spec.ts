import { describe, expect, it } from "vitest";

import { ElementType } from "../elementTypes";
import {
    GROUP_NESTING_LIMIT,
    groupLevelsOf,
    nestsWithinLimit,
} from "../groupDepth";

const GROUP: string = ElementType.GROUP;
const ACTOR = `${ElementType.ACTOR}Person`;

function group(id: string) {
    return { id, type: GROUP };
}

function actor(id: string) {
    return { id, type: ACTOR };
}

/** The group each element lies in, by id; absent ids lie on the background. */
function lyingIn(groups: Record<string, string>) {
    return (id: string): string | undefined => groups[id];
}

describe("GROUP_NESTING_LIMIT", () => {
    it("is 1,000 levels", () => {
        expect(GROUP_NESTING_LIMIT).toBe(1000);
    });
});

describe("nestsWithinLimit", () => {
    it.each([
        [999, 1, true],
        [998, 2, true],
        [1000, 0, true],
        [0, 1000, true],
        [999, 2, false],
        [1000, 1, false],
        [1001, 0, false],
        [0, 1001, false],
    ])(
        "a container at depth %i takes an element of height %i: %s",
        (depth, height, fits) => {
            expect(nestsWithinLimit(depth, height)).toBe(fits);
        },
    );
});

describe("groupLevelsOf", () => {
    // billing holds alice and drafts; drafts holds the group archive and the
    // actor bob; carol and the empty group loose lie on the background.
    const levels = groupLevelsOf(
        [
            group("billing"),
            actor("alice"),
            group("drafts"),
            group("archive"),
            actor("bob"),
            actor("carol"),
            group("loose"),
        ],
        lyingIn({
            alice: "billing",
            drafts: "billing",
            archive: "drafts",
            bob: "drafts",
        }),
    );

    it("gives a group on the background depth 1 and the background depth 0", () => {
        expect(levels.depthOf("billing")).toBe(1);
        expect(levels.depthOf("loose")).toBe(1);
        expect(levels.depthOf("background")).toBe(0);
    });

    it("gives a group one level more than the group it lies in", () => {
        expect(levels.depthOf("drafts")).toBe(2);
        expect(levels.depthOf("archive")).toBe(3);
    });

    it("gives an element that is no group depth 0 and height 0", () => {
        expect(levels.depthOf("alice")).toBe(0);
        expect(levels.depthOf("bob")).toBe(0);
        expect(levels.heightOf("alice")).toBe(0);
        expect(levels.heightOf("carol")).toBe(0);
    });

    it("gives a group without a group inside height 1, whatever else lies in it", () => {
        expect(levels.heightOf("loose")).toBe(1);
        expect(levels.heightOf("archive")).toBe(1);
    });

    it("gives a group one level more than its tallest member", () => {
        expect(levels.heightOf("drafts")).toBe(2);
        expect(levels.heightOf("billing")).toBe(3);
    });

    it("gives the background and an unknown id height 0", () => {
        expect(levels.heightOf("background")).toBe(0);
        expect(levels.heightOf("ghost")).toBe(0);
        expect(levels.depthOf("ghost")).toBe(0);
    });

    it("follows the tallest member, whichever is listed first", () => {
        // short holds nothing; tall holds a group that holds a group.
        const tallLast = groupLevelsOf(
            [
                group("outer"),
                group("short"),
                group("tall"),
                group("mid"),
                group("deep"),
            ],
            lyingIn({
                short: "outer",
                tall: "outer",
                mid: "tall",
                deep: "mid",
            }),
        );

        expect(tallLast.heightOf("outer")).toBe(4);
        expect(tallLast.depthOf("deep")).toBe(4);
    });

    it("reads a chain listed innermost first", () => {
        const chain = groupLevelsOf(
            [group("g2"), group("g1"), group("g0")],
            lyingIn({ g2: "g1", g1: "g0" }),
        );

        expect([0, 1, 2].map((level) => chain.depthOf(`g${level}`))).toEqual([
            1, 2, 3,
        ]);
        expect([0, 1, 2].map((level) => chain.heightOf(`g${level}`))).toEqual([
            3, 2, 1,
        ]);
    });

    it("reads a chain of 20,000 groups without overflowing the stack", () => {
        // A story document may nest its groups that deep (ADR ARC-11).
        const depth = 20_000;
        const groups = Array.from({ length: depth }, (_, level) =>
            group(`g${level}`),
        );

        const chain = groupLevelsOf(groups, (id) => {
            const level = Number(id.slice(1));
            return level > 0 ? `g${level - 1}` : undefined;
        });

        expect(chain.depthOf("g0")).toBe(1);
        expect(chain.depthOf("g19999")).toBe(20_000);
        expect(chain.heightOf("g0")).toBe(20_000);
        expect(chain.heightOf("g19999")).toBe(1);
    });
});
