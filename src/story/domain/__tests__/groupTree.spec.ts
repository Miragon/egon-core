import { describe, expect, it } from "vitest";

import { ElementType } from "../elementTypes";
import type { GroupBounds } from "../groupMembership";
import { GroupTree, type PlacedElement } from "../groupTree";

const BACKGROUND = "__implicitroot_1";
const ACTOR = `${ElementType.ACTOR}Person`;
const WORK_OBJECT = `${ElementType.WORK_OBJECT}Document`;
const GROUP: string = ElementType.GROUP;

/** An outline by its top-left corner; actors and work objects are 75 square. */
function at(x: number, y: number, width = 75, height = 75): GroupBounds {
    return { x, y, width, height };
}

function background(...contents: PlacedElement[]): PlacedElement {
    return { id: BACKGROUND, type: "__implicitroot", contents };
}

function group(
    id: string,
    bounds: GroupBounds,
    contents: PlacedElement[] = [],
): PlacedElement {
    return { id, type: GROUP, bounds, contents };
}

/** An actor holds nothing in a story; the contents model a damaged one. */
function actor(
    id: string,
    bounds: GroupBounds,
    contents: PlacedElement[] = [],
): PlacedElement {
    return { id, type: ACTOR, bounds, contents };
}

function workObject(id: string, bounds: GroupBounds): PlacedElement {
    return { id, type: WORK_OBJECT, bounds, contents: [] };
}

function activity(id: string): PlacedElement {
    return { id, type: ElementType.ACTIVITY, contents: [] };
}

function annotationLink(id: string): PlacedElement {
    return { id, type: ElementType.ANNOTATION_LINK, contents: [] };
}

function aGroup(id: string) {
    return { id, type: GROUP };
}

function anActor(id: string) {
    return { id, type: ACTOR };
}

/**
 * billing holds alice, the invoice, the activity between them and the nested
 * group drafts, which holds a draft; carol and the empty group archive lie
 * on the background.
 */
const STORY = background(
    group("billing", at(0, 0, 500, 400), [
        actor("alice", at(50, 50)),
        workObject("invoice", at(300, 50)),
        activity("writes"),
        group("drafts", at(50, 200, 300, 150), [
            workObject("draft", at(100, 250)),
        ]),
    ]),
    actor("carol", at(700, 50)),
    group("archive", at(700, 300, 300, 200)),
);

describe("GroupTree.landingContainer", () => {
    const tree = new GroupTree(STORY);

    it("lands a group dropped on the background there", () => {
        expect(
            tree.landingContainer({
                elements: [aGroup("new")],
                targetId: BACKGROUND,
            }),
        ).toBe(BACKGROUND);
        expect(
            tree.landingContainer({
                elements: [aGroup("archive")],
                targetId: BACKGROUND,
            }),
        ).toBe(BACKGROUND);
    });

    it("lands a group dropped on a group in that group", () => {
        expect(
            tree.landingContainer({
                elements: [aGroup("new")],
                targetId: "billing",
            }),
        ).toBe("billing");
        expect(
            tree.landingContainer({
                elements: [aGroup("archive")],
                targetId: "drafts",
            }),
        ).toBe("drafts");
    });

    it("lands a group dropped on an actor in the actor's container", () => {
        expect(
            tree.landingContainer({
                elements: [aGroup("new")],
                targetId: "alice",
            }),
        ).toBe("billing");
        expect(
            tree.landingContainer({
                elements: [aGroup("new")],
                targetId: "carol",
            }),
        ).toBe(BACKGROUND);
        expect(
            tree.landingContainer({
                elements: [aGroup("archive")],
                targetId: "draft",
            }),
        ).toBe("drafts");
    });

    it("lands a group dropped on an activity in the activity's container", () => {
        expect(
            tree.landingContainer({
                elements: [aGroup("new")],
                targetId: "writes",
            }),
        ).toBe("billing");
    });

    it("lands a group dropped on itself while it is created on the background", () => {
        expect(
            tree.landingContainer({
                elements: [aGroup("new")],
                targetId: "new",
            }),
        ).toBe(BACKGROUND);
    });

    it("keeps a group dropped on its own direct member in its container", () => {
        expect(
            tree.landingContainer({
                elements: [aGroup("drafts")],
                targetId: "draft",
            }),
        ).toBe("billing");
        expect(
            tree.landingContainer({
                elements: [aGroup("billing")],
                targetId: "alice",
            }),
        ).toBe(BACKGROUND);
    });

    it("keeps a group dropped on a nested member in its container", () => {
        expect(
            tree.landingContainer({
                elements: [aGroup("billing")],
                targetId: "draft",
            }),
        ).toBe(BACKGROUND);
    });

    it("keeps a group dropped on itself in its container", () => {
        expect(
            tree.landingContainer({
                elements: [aGroup("drafts")],
                targetId: "drafts",
            }),
        ).toBe("billing");
    });

    it("keeps the first group whose member is the target in its container", () => {
        expect(
            tree.landingContainer({
                elements: [aGroup("archive"), aGroup("drafts")],
                targetId: "draft",
            }),
        ).toBe("billing");
    });

    it("lands several groups on a target that none of them holds", () => {
        expect(
            tree.landingContainer({
                elements: [aGroup("archive"), aGroup("drafts")],
                targetId: "carol",
            }),
        ).toBe(BACKGROUND);
        expect(
            tree.landingContainer({
                elements: [anActor("carol"), aGroup("archive")],
                targetId: "alice",
            }),
        ).toBe("billing");
    });

    it("keeps the first selected group in its container when there is no target", () => {
        expect(
            tree.landingContainer({
                elements: [aGroup("drafts"), aGroup("archive")],
                targetId: undefined,
            }),
        ).toBe("billing");
        expect(
            tree.landingContainer({
                elements: [anActor("carol"), aGroup("drafts")],
                targetId: undefined,
            }),
        ).toBe("billing");
    });

    it("lands a group that is not in the tree yet on the background when there is no target", () => {
        expect(
            tree.landingContainer({
                elements: [aGroup("new")],
                targetId: undefined,
            }),
        ).toBe(BACKGROUND);
    });

    it("lands a group dropped on an unknown target on the background", () => {
        expect(
            tree.landingContainer({
                elements: [aGroup("drafts")],
                targetId: "ghost",
            }),
        ).toBe(BACKGROUND);
    });

    it("leaves a drop without a group to the rules", () => {
        expect(
            tree.landingContainer({
                elements: [anActor("carol"), anActor("alice")],
                targetId: "drafts",
            }),
        ).toBeUndefined();
        expect(
            tree.landingContainer({ elements: [], targetId: "billing" }),
        ).toBeUndefined();
    });

    describe("with a group lying in an actor", () => {
        // A damaged story: bob holds the group stray, which holds tiny.
        const damaged = new GroupTree(
            background(
                group("outer", at(0, 0, 800, 600), [
                    actor("bob", at(100, 100), [
                        group("stray", at(150, 150, 200, 200), [
                            actor("tiny", at(200, 200)),
                        ]),
                    ]),
                ]),
            ),
        );

        it("lands a group dropped on the actor in the nearest container above", () => {
            expect(
                damaged.landingContainer({
                    elements: [aGroup("new")],
                    targetId: "bob",
                }),
            ).toBe("outer");
        });

        it("keeps a group dropped on its own member in the nearest container above it", () => {
            expect(
                damaged.landingContainer({
                    elements: [aGroup("stray")],
                    targetId: "tiny",
                }),
            ).toBe("outer");
        });
    });
});

describe("GroupTree.membersTakenIn", () => {
    it("takes in an element whose top-left corner lies on the outline, and none one unit outside", () => {
        const tree = new GroupTree(
            background(
                group("billing", at(100, 100, 200, 200)),
                actor("onLeftEdge", at(100, 150)),
                actor("leftOutside", at(99, 150)),
                actor("onTopEdge", at(150, 100)),
                actor("topOutside", at(150, 99)),
                actor("onRightEdge", at(300, 150)),
                actor("rightOutside", at(301, 150)),
                actor("onBottomEdge", at(150, 300)),
                actor("bottomOutside", at(150, 301)),
                actor("onCorner", at(300, 300)),
            ),
        );

        expect(
            tree.membersTakenIn({ changedIds: ["billing"], shiftedIds: [] }),
        ).toEqual([
            { elementId: "onLeftEdge", containerId: "billing" },
            { elementId: "onTopEdge", containerId: "billing" },
            { elementId: "onRightEdge", containerId: "billing" },
            { elementId: "onBottomEdge", containerId: "billing" },
            { elementId: "onCorner", containerId: "billing" },
        ]);
    });

    it("judges an element by its top-left corner only, whatever its size", () => {
        const tree = new GroupTree(
            background(
                group("billing", at(100, 100, 200, 200)),
                workObject("overlapping", at(50, 150, 200, 75)),
                workObject("spilling", at(250, 250, 400, 400)),
            ),
        );

        expect(
            tree.membersTakenIn({ changedIds: ["billing"], shiftedIds: [] }),
        ).toEqual([{ elementId: "spilling", containerId: "billing" }]);
    });

    it("never takes in a connection or the group itself", () => {
        const tree = new GroupTree(
            background(
                group("billing", at(0, 0, 500, 400)),
                actor("alice", at(50, 50)),
                activity("writes"),
                annotationLink("explains"),
            ),
        );

        expect(
            tree.membersTakenIn({ changedIds: ["billing"], shiftedIds: [] }),
        ).toEqual([{ elementId: "alice", containerId: "billing" }]);
    });

    it("takes in only elements that lie in the group's own container", () => {
        const tree = new GroupTree(
            background(
                group("billing", at(0, 0, 600, 600), [
                    group("drafts", at(100, 100, 200, 200)),
                    actor("beside", at(400, 400)),
                    actor("covered", at(150, 150)),
                ]),
                actor("outside", at(120, 120)),
            ),
        );

        expect(
            tree.membersTakenIn({ changedIds: ["drafts"], shiftedIds: [] }),
        ).toEqual([{ elementId: "covered", containerId: "drafts" }]);
    });

    it("never releases a member that a shrunken group no longer covers", () => {
        const tree = new GroupTree(
            background(
                group("billing", at(100, 100, 100, 100), [
                    actor("alice", at(400, 400)),
                ]),
            ),
        );

        expect(
            tree.membersTakenIn({ changedIds: ["billing"], shiftedIds: [] }),
        ).toEqual([]);
    });

    describe("with two queued groups", () => {
        // outer covers inner, a and b; inner covers only a.
        const tree = new GroupTree(
            background(
                group("outer", at(0, 0, 600, 600)),
                group("inner", at(100, 100, 200, 200)),
                actor("a", at(150, 150)),
                actor("b", at(400, 400)),
            ),
        );

        it("lets a later group take in from the container an earlier one moved it to", () => {
            expect(
                tree.membersTakenIn({
                    changedIds: ["outer", "inner"],
                    shiftedIds: [],
                }),
            ).toEqual([
                { elementId: "inner", containerId: "outer" },
                { elementId: "a", containerId: "outer" },
                { elementId: "b", containerId: "outer" },
                { elementId: "a", containerId: "inner" },
            ]);
        });

        it("lets an earlier group keep what it took in from a later one", () => {
            expect(
                tree.membersTakenIn({
                    changedIds: ["inner", "outer"],
                    shiftedIds: [],
                }),
            ).toEqual([
                { elementId: "a", containerId: "inner" },
                { elementId: "inner", containerId: "outer" },
                { elementId: "b", containerId: "outer" },
            ]);
        });

        it("lets a group that is taken in but not queued take in nothing", () => {
            expect(
                tree.membersTakenIn({ changedIds: ["outer"], shiftedIds: [] }),
            ).toEqual([
                { elementId: "inner", containerId: "outer" },
                { elementId: "a", containerId: "outer" },
                { elementId: "b", containerId: "outer" },
            ]);
        });
    });

    it("leaves what a group did not take in to a later group in drawing order", () => {
        // mid takes x out from between a and b; big then takes a and b.
        const tree = new GroupTree(
            background(
                group("big", at(0, 0, 300, 300)),
                group("mid", at(500, 100, 200, 200)),
                actor("a", at(150, 150)),
                actor("x", at(600, 150)),
                actor("b", at(160, 160)),
            ),
        );

        expect(
            tree.membersTakenIn({
                changedIds: ["mid", "big"],
                shiftedIds: [],
            }),
        ).toEqual([
            { elementId: "x", containerId: "mid" },
            { elementId: "a", containerId: "big" },
            { elementId: "b", containerId: "big" },
        ]);
    });

    it("processes a repeated group once, at its first place", () => {
        const tree = new GroupTree(
            background(
                group("outer", at(0, 0, 600, 600), [
                    group("inner", at(100, 100, 200, 200)),
                ]),
                actor("c", at(150, 150)),
            ),
        );

        expect(
            tree.membersTakenIn({
                changedIds: ["inner", "outer", "inner"],
                shiftedIds: [],
            }),
        ).toEqual([{ elementId: "c", containerId: "outer" }]);
    });

    it("ignores unknown ids and elements that are no group", () => {
        const tree = new GroupTree(
            background(
                actor("big", at(0, 0, 300, 300)),
                actor("small", at(50, 50)),
            ),
        );

        expect(
            tree.membersTakenIn({
                changedIds: ["ghost", "big", BACKGROUND],
                shiftedIds: ["ghost", BACKGROUND],
            }),
        ).toEqual([]);
    });

    it("skips a group that lies in no container", () => {
        const tree = new GroupTree(
            background(
                actor("bob", at(100, 100), [
                    group("stray", at(150, 150, 200, 200)),
                    actor("tiny", at(200, 200)),
                ]),
            ),
        );

        expect(
            tree.membersTakenIn({ changedIds: ["stray"], shiftedIds: [] }),
        ).toEqual([]);
    });

    describe("after the space tool", () => {
        it("queues the groups a shifted element entered after the changed groups", () => {
            const tree = new GroupTree(
                background(
                    group("billing", at(0, 0, 300, 300)),
                    group("archive", at(500, 0, 300, 300)),
                    actor("shifted", at(100, 100)),
                    actor("resting", at(600, 100)),
                ),
            );

            expect(
                tree.membersTakenIn({
                    changedIds: ["archive"],
                    shiftedIds: ["shifted"],
                }),
            ).toEqual([
                { elementId: "resting", containerId: "archive" },
                { elementId: "shifted", containerId: "billing" },
            ]);
        });

        it("queues every entered group in drawing order", () => {
            // Each outline holds the shifted actor but not the other's corner.
            const tree = new GroupTree(
                background(
                    group("west", at(0, 100, 300, 300)),
                    group("north", at(100, 0, 300, 300)),
                    actor("shifted", at(150, 150)),
                ),
            );

            expect(
                tree.membersTakenIn({
                    changedIds: [],
                    shiftedIds: ["shifted"],
                }),
            ).toEqual([{ elementId: "shifted", containerId: "west" }]);
        });

        it("queues a shifted group, which takes in what it now covers", () => {
            const tree = new GroupTree(
                background(
                    group("billing", at(0, 0, 300, 300)),
                    actor("resting", at(100, 100)),
                ),
            );

            expect(
                tree.membersTakenIn({
                    changedIds: [],
                    shiftedIds: ["billing"],
                }),
            ).toEqual([{ elementId: "resting", containerId: "billing" }]);
        });

        it("leaves an element shifted beside a group out", () => {
            const tree = new GroupTree(
                background(
                    group("billing", at(0, 0, 300, 300)),
                    actor("shifted", at(301, 100)),
                    activity("writes"),
                ),
            );

            expect(
                tree.membersTakenIn({
                    changedIds: [],
                    shiftedIds: ["shifted", "writes"],
                }),
            ).toEqual([]);
        });

        it("queues only groups that lie beside the shifted element", () => {
            const tree = new GroupTree(
                background(
                    group("billing", at(0, 0, 600, 600), [
                        actor("shifted", at(100, 100)),
                    ]),
                    group("archive", at(50, 50, 300, 300)),
                    actor("resting", at(60, 60)),
                ),
            );

            expect(
                tree.membersTakenIn({
                    changedIds: [],
                    shiftedIds: ["shifted"],
                }),
            ).toEqual([]);
        });
    });

    it("leaves the snapshot it was given as it was", () => {
        const story = background(
            group("outer", at(0, 0, 600, 600)),
            group("inner", at(100, 100, 200, 200)),
            actor("a", at(150, 150)),
        );
        const before = structuredClone(story);
        const tree = new GroupTree(story);

        tree.membersTakenIn({ changedIds: ["outer", "inner"], shiftedIds: [] });

        expect(story).toEqual(before);
        expect(
            tree.membersTakenIn({ changedIds: ["inner"], shiftedIds: [] }),
        ).toEqual([{ elementId: "a", containerId: "inner" }]);
    });
});

describe("GroupTree.membersKeptOnRemoval", () => {
    // STORY lists billing's members in drawing order: alice, the invoice, the
    // activity writes and the nested group drafts with its draft.
    const tree = new GroupTree(STORY);

    it("lifts every member of a removed group into the group's enclosing group or background", () => {
        expect(tree.membersKeptOnRemoval(["billing"])).toEqual([
            { elementId: "alice", containerId: BACKGROUND },
            { elementId: "invoice", containerId: BACKGROUND },
            { elementId: "writes", containerId: BACKGROUND },
            { elementId: "drafts", containerId: BACKGROUND },
        ]);
    });

    it("keeps a nested group's members inside it when only the outer group goes", () => {
        const lifted = tree
            .membersKeptOnRemoval(["billing"])
            .map((change) => change.elementId);

        expect(lifted).not.toContain("draft");
    });

    it("removes a selected member with its group instead of lifting it", () => {
        expect(tree.membersKeptOnRemoval(["billing", "alice"])).toEqual([
            { elementId: "invoice", containerId: BACKGROUND },
            { elementId: "writes", containerId: BACKGROUND },
            { elementId: "drafts", containerId: BACKGROUND },
        ]);
    });

    it("lifts the members of nested removed groups past every removed ancestor", () => {
        expect(tree.membersKeptOnRemoval(["billing", "drafts"])).toEqual([
            { elementId: "alice", containerId: BACKGROUND },
            { elementId: "invoice", containerId: BACKGROUND },
            { elementId: "writes", containerId: BACKGROUND },
            { elementId: "draft", containerId: BACKGROUND },
        ]);
    });

    it("lifts the members of an inner group into the outer group that stays", () => {
        expect(tree.membersKeptOnRemoval(["drafts"])).toEqual([
            { elementId: "draft", containerId: "billing" },
        ]);
    });

    it("lifts nothing when no group is removed", () => {
        expect(tree.membersKeptOnRemoval(["alice", "carol"])).toEqual([]);
        expect(tree.membersKeptOnRemoval([])).toEqual([]);
    });

    it("always keeps the background, even when its id is listed", () => {
        expect(
            tree.membersKeptOnRemoval([BACKGROUND, "billing", "drafts"]),
        ).toEqual([
            { elementId: "alice", containerId: BACKGROUND },
            { elementId: "invoice", containerId: BACKGROUND },
            { elementId: "writes", containerId: BACKGROUND },
            { elementId: "draft", containerId: BACKGROUND },
        ]);
    });

    it("lifts nothing out of a removed element that is no group", () => {
        const notAGroup = new GroupTree(
            background(
                actor("alice", at(0, 0), [workObject("label", at(0, 80))]),
            ),
        );

        expect(notAGroup.membersKeptOnRemoval(["alice"])).toEqual([]);
    });

    it("lists the members of a nested removed group where that group is drawn", () => {
        // drafts is drawn below alice, so its draft comes before alice.
        const nested = new GroupTree(
            background(
                group("billing", at(0, 0, 500, 400), [
                    group("drafts", at(50, 200, 300, 150), [
                        workObject("draft", at(100, 250)),
                    ]),
                    actor("alice", at(50, 50)),
                ]),
            ),
        );

        expect(nested.membersKeptOnRemoval(["billing", "drafts"])).toEqual([
            { elementId: "draft", containerId: BACKGROUND },
            { elementId: "alice", containerId: BACKGROUND },
        ]);
    });

    it("lifts the members of a removed group into the nearest ancestor that stays, even one that is no group", () => {
        const damaged = new GroupTree(
            background(
                actor("bob", at(100, 100), [
                    group("stray", at(150, 150, 200, 200), [
                        actor("tiny", at(200, 200)),
                    ]),
                ]),
            ),
        );

        expect(damaged.membersKeptOnRemoval(["stray"])).toEqual([
            { elementId: "tiny", containerId: "bob" },
        ]);
    });
});

describe("GroupTree on a chain of 20,000 nested groups", () => {
    // A story document is untrusted: a deep chain of groups must not hold up
    // a drop or a removal (ADR ARC-11). Each group `g<n>` holds the actor
    // `actor_<n>` beside the next group.
    const depth = 20_000;
    const story = background(aChainWithActors(depth));

    it("is indexed", () => {
        const tree = new GroupTree(story);

        expect(
            tree.landingContainer({
                elements: [aGroup("new")],
                targetId: "actor_19999",
            }),
        ).toBe("g998");
        expect(
            tree.landingContainer({
                elements: [aGroup("g0")],
                targetId: "actor_19999",
            }),
        ).toBe(BACKGROUND);
    });

    it("keeps its members when its groups are removed", () => {
        const innerGroupIds = Array.from(
            { length: depth - 1 },
            (_, index) => `g${index + 1}`,
        );
        const tree = new GroupTree(story);

        const kept = tree.membersKeptOnRemoval(innerGroupIds);

        expect(kept).toHaveLength(depth - 1);
        expect(kept[0]).toEqual({ elementId: "actor_1", containerId: "g0" });
        expect(kept[depth - 2]).toEqual({
            elementId: "actor_19999",
            containerId: "g0",
        });
    });
});

describe("GroupTree at the nesting limit", () => {
    // Groups nest at most GROUP_NESTING_LIMIT deep (ADR EDT-9). A group on
    // the background lies at depth 1, so `g<n>` of a chain lies at n + 1.
    describe("a drop", () => {
        // g999, the innermost group of a 1,000-deep chain, lies at depth
        // 1,000. single, pair (which holds pairInner) and carol lie on the
        // background.
        const tree = new GroupTree(
            background(
                aChain(1000),
                group("single", at(30_000, 0, 100, 100)),
                group("pair", at(30_000, 500, 300, 300), [
                    group("pairInner", at(30_050, 550, 100, 100)),
                ]),
                actor("carol", at(30_000, 1000)),
            ),
        );

        it("a group dropped on the innermost group of a 1,000-deep chain lands in the group at depth 999", () => {
            expect(
                tree.landingContainer({
                    elements: [aGroup("single")],
                    targetId: "g999",
                }),
            ).toBe("g998");
            expect(
                tree.landingContainer({
                    elements: [aGroup("new")],
                    targetId: "g999",
                }),
            ).toBe("g998");
        });

        it("a group dropped on the group at depth 999 lands in it", () => {
            expect(
                tree.landingContainer({
                    elements: [aGroup("single")],
                    targetId: "g998",
                }),
            ).toBe("g998");
        });

        it("a group holding a group (height 2) dropped there lands in the group at depth 998", () => {
            expect(
                tree.landingContainer({
                    elements: [aGroup("pair")],
                    targetId: "g999",
                }),
            ).toBe("g997");
            expect(
                tree.landingContainer({
                    elements: [aGroup("single"), aGroup("pair")],
                    targetId: "g999",
                }),
            ).toBe("g997");
        });

        it("a created group holding a created group lands in the group at depth 998", () => {
            expect(
                tree.landingContainer({
                    elements: [
                        {
                            ...aGroup("pasted"),
                            contents: [
                                anActor("pastedActor"),
                                {
                                    ...aGroup("pastedInner"),
                                    contents: [anActor("innerActor")],
                                },
                            ],
                        },
                    ],
                    targetId: "g999",
                }),
            ).toBe("g997");
        });

        it("a created group holding only an actor lands in the group at depth 999", () => {
            expect(
                tree.landingContainer({
                    elements: [
                        { ...aGroup("pasted"), contents: [anActor("inside")] },
                    ],
                    targetId: "g999",
                }),
            ).toBe("g998");
        });

        it("a group in the tree is measured by what lies in it there", () => {
            expect(
                tree.landingContainer({
                    elements: [{ ...aGroup("pair"), contents: [] }],
                    targetId: "g999",
                }),
            ).toBe("g997");
        });

        it("an actor dropped there is left to the rules, which land it in the innermost group", () => {
            expect(
                tree.landingContainer({
                    elements: [anActor("carol")],
                    targetId: "g999",
                }),
            ).toBeUndefined();
        });

        it("an actor dropped with a group does not count", () => {
            expect(
                tree.landingContainer({
                    elements: [anActor("carol"), aGroup("single")],
                    targetId: "g999",
                }),
            ).toBe("g998");
        });

        it("a group kept out of a dropped group climbs on to fit", () => {
            // pair is the target's group: it stays in its container, the
            // background.
            expect(
                tree.landingContainer({
                    elements: [aGroup("pairInner")],
                    targetId: "pairInner",
                }),
            ).toBe("pair");
        });
    });

    describe("the background", () => {
        // g0 of a 1,001-deep chain has height 1,001: no group can hold it.
        const tree = new GroupTree(
            background(aChain(1001), group("side", at(30_000, 0, 300, 300))),
        );

        it("always takes a drop", () => {
            expect(
                tree.landingContainer({
                    elements: [aGroup("g0")],
                    targetId: "side",
                }),
            ).toBe(BACKGROUND);
            expect(
                tree.landingContainer({
                    elements: [aGroup("g0")],
                    targetId: undefined,
                }),
            ).toBe(BACKGROUND);
        });

        it("a group without a target climbs from where it lies until it fits", () => {
            expect(
                tree.landingContainer({
                    elements: [aGroup("g1000")],
                    targetId: undefined,
                }),
            ).toBe("g998");
        });
    });

    describe("taking in", () => {
        // g998, the innermost group of a 999-deep chain, lies at depth 999.
        // Each candidate lies in g997, beside g998, with its top-left corner
        // inside g998's outline.
        const chain = aChain(999, {
            997: [
                group("plain", at(9_985, 9_985, 50, 50)),
                group("nested", at(9_990, 9_990, 50, 50), [
                    group("nestedInner", at(9_995, 9_995, 20, 20)),
                ]),
                actor("dave", at(9_990, 9_990)),
            ],
        });
        const tree = new GroupTree(background(chain));

        it("resizing the innermost group of a 999-deep chain does not take in a group with a group inside", () => {
            const taken = tree
                .membersTakenIn({ changedIds: ["g998"], shiftedIds: [] })
                .map(({ elementId }) => elementId);

            expect(taken).not.toContain("nested");
        });

        it("a group at depth 999 takes in a group with no group inside", () => {
            expect(
                tree.membersTakenIn({ changedIds: ["g998"], shiftedIds: [] }),
            ).toEqual([
                { elementId: "plain", containerId: "g998" },
                { elementId: "dave", containerId: "g998" },
            ]);
        });

        it("a group at depth 1,000 takes in an actor, and one at 1,001 nothing", () => {
            const deep = new GroupTree(
                background(
                    aChain(1001, {
                        998: [actor("near", at(9_995, 9_995))],
                        999: [actor("far", at(10_005, 10_005))],
                    }),
                ),
            );

            expect(
                deep.membersTakenIn({
                    changedIds: ["g999", "g1000"],
                    shiftedIds: [],
                }),
            ).toEqual([{ elementId: "near", containerId: "g999" }]);
        });

        it("a group judged later sees the height an earlier group gained", () => {
            // In g997: holder takes in box first, so g998 may not take in
            // holder after it.
            const growing = new GroupTree(
                background(
                    aChain(999, {
                        997: [
                            group("holder", at(9_985, 9_985, 50, 50)),
                            group("box", at(9_990, 9_990, 20, 20)),
                        ],
                    }),
                ),
            );

            expect(
                growing.membersTakenIn({
                    changedIds: ["holder", "g998"],
                    shiftedIds: [],
                }),
            ).toEqual([{ elementId: "box", containerId: "holder" }]);
        });

        it("a group judged later sees the height an enclosing group gained", () => {
            // In g996, beside g997: frame holds holder and box. holder takes
            // in box, so frame grows to height 3 and g997, at depth 998, may
            // not take it in.
            const growing = new GroupTree(
                background(
                    aChain(999, {
                        996: [
                            group("frame", at(9_972, 9_972, 100, 100), [
                                group("holder", at(9_975, 9_975, 50, 50)),
                                group("box", at(9_980, 9_980, 20, 20)),
                            ]),
                        ],
                    }),
                ),
            );

            expect(
                growing.membersTakenIn({
                    changedIds: ["holder", "g997"],
                    shiftedIds: [],
                }),
            ).toEqual([{ elementId: "box", containerId: "holder" }]);
        });

        it("a group that takes in a shorter member keeps its height", () => {
            // In g997: tall holds tallInner and takes in the actor ed first,
            // so g998, at depth 999, still may not take tall in after it.
            const keeping = new GroupTree(
                background(
                    aChain(999, {
                        997: [
                            group("tall", at(9_985, 9_985, 50, 50), [
                                group("tallInner", at(9_990, 9_990, 20, 20)),
                            ]),
                            actor("ed", at(9_995, 9_995)),
                        ],
                    }),
                ),
            );

            expect(
                keeping.membersTakenIn({
                    changedIds: ["tall", "g998"],
                    shiftedIds: [],
                }),
            ).toEqual([{ elementId: "ed", containerId: "tall" }]);
        });

        it("an element that is no group adds no level to the groups above it", () => {
            // A damaged story: in g994, beside g995, frame holds the actor
            // bob, which holds the group crate. holder takes in box, so
            // frame grows to height 4, and g995, at depth 996, takes it in.
            const damaged = new GroupTree(
                background(
                    aChain(999, {
                        994: [
                            group("frame", at(9_955, 9_955, 100, 100), [
                                actor("bob", at(9_960, 9_960), [
                                    group("crate", at(9_962, 9_962, 80, 80), [
                                        group(
                                            "holder",
                                            at(9_965, 9_965, 50, 50),
                                        ),
                                        group("box", at(9_970, 9_970, 20, 20)),
                                    ]),
                                ]),
                            ]),
                        ],
                    }),
                ),
            );

            expect(
                damaged.membersTakenIn({
                    changedIds: ["holder", "g995"],
                    shiftedIds: [],
                }),
            ).toEqual([
                { elementId: "box", containerId: "holder" },
                { elementId: "frame", containerId: "g995" },
            ]);
        });

        it("a group judged later sees the depth it was taken in to", () => {
            // In g997: outer takes in inner and box first, so inner lies at
            // depth 1,000 when its turn comes and may not take in box.
            const sinking = new GroupTree(
                background(
                    aChain(999, {
                        997: [
                            group("outer", at(9_985, 9_985, 80, 80)),
                            group("inner", at(9_986, 9_986, 60, 60)),
                            group("box", at(9_990, 9_990, 20, 20)),
                        ],
                    }),
                ),
            );

            expect(
                sinking.membersTakenIn({
                    changedIds: ["outer", "inner"],
                    shiftedIds: [],
                }),
            ).toEqual([
                { elementId: "inner", containerId: "outer" },
                { elementId: "box", containerId: "outer" },
            ]);
        });
    });
});

/**
 * `depth` groups, `g0` outermost, each `g<n>` lying in `g<n-1>` and drawn 10
 * inside it on every side; `extras[n]` lies in `g<n>` before `g<n+1>`. Built
 * from the innermost group out, so building it never recurses.
 */
function aChain(
    depth: number,
    extras: Readonly<Record<number, PlacedElement[]>> = {},
): PlacedElement {
    let inner: PlacedElement | undefined;
    for (let level = depth - 1; level >= 0; level--) {
        const size = 20 * (depth - level) + 100;
        inner = group(`g${level}`, at(10 * level, 10 * level, size, size), [
            ...(extras[level] ?? []),
            ...(inner ? [inner] : []),
        ]);
    }
    return inner!;
}

/** Built from the innermost group out, so building it never recurses. */
function aChainWithActors(depth: number): PlacedElement {
    let inner: PlacedElement | undefined;
    for (let level = depth - 1; level >= 0; level--) {
        const size = 20 * (depth - level) + 100;
        const member = actor(
            `actor_${level}`,
            at(10 * level + 5, 10 * level + 5),
        );
        inner = group(
            `g${level}`,
            at(10 * level, 10 * level, size, size),
            inner ? [member, inner] : [member],
        );
    }
    return inner!;
}
