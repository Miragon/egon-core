import { describe, expect, it } from "vitest";

import { ElementType } from "../elementTypes";
import { placedStoryOf } from "../placedStory";
import type { StoryGraph, StoryGraphElement } from "../storyGraph";

const BACKGROUND = "__implicitroot_1";
const ACTOR = `${ElementType.ACTOR}Person`;
const WORK_OBJECT = `${ElementType.WORK_OBJECT}Document`;
const GROUP: string = ElementType.GROUP;

function graphOf(...elements: StoryGraphElement[]): StoryGraph {
    return { backgroundId: BACKGROUND, elements };
}

function shape(
    id: string,
    type: string,
    containerId: string,
    stackIndex: number,
    x: number,
    y: number,
): StoryGraphElement {
    return {
        id,
        type,
        label: id,
        containerId,
        stackIndex,
        bounds: { x, y, width: 75, height: 75 },
    };
}

function activity(
    id: string,
    containerId: string,
    stackIndex: number,
    sourceId: string,
    targetId: string,
): StoryGraphElement {
    return {
        id,
        type: ElementType.ACTIVITY,
        label: "writes",
        containerId,
        stackIndex,
        sourceId,
        targetId,
        sequenceNumber: 1,
        allowsParallelActivities: false,
    };
}

describe("placedStoryOf", () => {
    it("starts at the background, which has no outline and no type", () => {
        expect(placedStoryOf(graphOf())).toStrictEqual({
            id: BACKGROUND,
            type: "",
            contents: [],
        });
    });

    it("lists what lies on the background in drawing order, not in creation order", () => {
        // Created as alice, bob, carol; drawn as carol, alice, bob.
        const placed = placedStoryOf(
            graphOf(
                shape("alice", ACTOR, BACKGROUND, 1, 100, 100),
                shape("bob", ACTOR, BACKGROUND, 2, 300, 100),
                shape("carol", ACTOR, BACKGROUND, 0, 500, 100),
            ),
        );

        expect(placed.contents.map(({ id }) => id)).toEqual([
            "carol",
            "alice",
            "bob",
        ]);
    });

    it("keeps a shape's type and outline, and nothing else of the graph", () => {
        const placed = placedStoryOf(
            graphOf(shape("invoice", WORK_OBJECT, BACKGROUND, 0, 120, 80)),
        );

        expect(placed.contents).toStrictEqual([
            {
                id: "invoice",
                type: WORK_OBJECT,
                bounds: { x: 120, y: 80, width: 75, height: 75 },
                contents: [],
            },
        ]);
    });

    it("nests every member in its group, even one created before its group", () => {
        // An undo brought billing and drafts back after their members, so the
        // graph lists the draft first and billing last.
        const placed = placedStoryOf(
            graphOf(
                shape("draft", WORK_OBJECT, "drafts", 0, 400, 300),
                shape("carol", ACTOR, BACKGROUND, 1, 900, 100),
                shape("drafts", GROUP, "billing", 0, 350, 250),
                shape("alice", ACTOR, "billing", 1, 250, 150),
                shape("billing", GROUP, BACKGROUND, 0, 200, 100),
            ),
        );

        expect(placed).toStrictEqual({
            id: BACKGROUND,
            type: "",
            contents: [
                {
                    id: "billing",
                    type: GROUP,
                    bounds: { x: 200, y: 100, width: 75, height: 75 },
                    contents: [
                        {
                            id: "drafts",
                            type: GROUP,
                            bounds: { x: 350, y: 250, width: 75, height: 75 },
                            contents: [
                                {
                                    id: "draft",
                                    type: WORK_OBJECT,
                                    bounds: {
                                        x: 400,
                                        y: 300,
                                        width: 75,
                                        height: 75,
                                    },
                                    contents: [],
                                },
                            ],
                        },
                        {
                            id: "alice",
                            type: ACTOR,
                            bounds: { x: 250, y: 150, width: 75, height: 75 },
                            contents: [],
                        },
                    ],
                },
                {
                    id: "carol",
                    type: ACTOR,
                    bounds: { x: 900, y: 100, width: 75, height: 75 },
                    contents: [],
                },
            ],
        });
    });

    it("lists the members of each group in the order that group draws them", () => {
        // Bob was moved into the group before alice, so the group draws alice
        // on top of bob although alice was created first.
        const placed = placedStoryOf(
            graphOf(
                shape("alice", ACTOR, "billing", 2, 250, 150),
                shape("bob", ACTOR, "billing", 1, 400, 150),
                shape("billing", GROUP, BACKGROUND, 0, 200, 100),
                shape("carol", ACTOR, "billing", 0, 550, 150),
            ),
        );

        expect(placed.contents[0].contents.map(({ id }) => id)).toEqual([
            "carol",
            "bob",
            "alice",
        ]);
    });

    it("lists an activity without an outline, in the one drawing order it shares with shapes", () => {
        const placed = placedStoryOf(
            graphOf(
                shape("alice", ACTOR, "billing", 0, 250, 150),
                activity("writes", "billing", 2, "alice", "invoice"),
                shape("invoice", WORK_OBJECT, "billing", 1, 450, 150),
                shape("billing", GROUP, BACKGROUND, 0, 200, 100),
            ),
        );

        expect(placed.contents[0].contents).toStrictEqual([
            {
                id: "alice",
                type: ACTOR,
                bounds: { x: 250, y: 150, width: 75, height: 75 },
                contents: [],
            },
            {
                id: "invoice",
                type: WORK_OBJECT,
                bounds: { x: 450, y: 150, width: 75, height: 75 },
                contents: [],
            },
            { id: "writes", type: ElementType.ACTIVITY, contents: [] },
        ]);
    });
});

describe("placedStoryOf on a deep nesting", () => {
    // A story document is untrusted: a deep chain of groups must not hold up
    // the group decisions read from it (ADR ARC-11).
    it("a chain of 20,000 nested groups is placed", () => {
        const depth = 20_000;
        const innermostFirst = Array.from({ length: depth }, (_, index) => {
            const level = depth - 1 - index;
            return shape(
                `g${level}`,
                GROUP,
                level === 0 ? BACKGROUND : `g${level - 1}`,
                0,
                10 * level,
                10 * level,
            );
        });

        const placed = placedStoryOf({
            backgroundId: BACKGROUND,
            elements: innermostFirst,
        });

        const chain: string[] = [];
        for (let node = placed.contents[0]; node; node = node.contents[0]) {
            chain.push(node.id);
        }
        expect(chain).toHaveLength(depth);
        expect(chain.slice(0, 2)).toEqual(["g0", "g1"]);
        expect(chain[depth - 1]).toBe("g19999");
    });
});
