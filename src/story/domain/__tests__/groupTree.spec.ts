import { describe, expect, it } from "vitest";

import { ElementTypes } from "../elementTypes";
import type { GroupBounds } from "../groupMembership";
import { GroupTree, type PlacedElement } from "../groupTree";

const BACKGROUND = "__implicitroot_1";
const ACTOR = `${ElementTypes.ACTOR}Person`;
const WORK_OBJECT = `${ElementTypes.WORKOBJECT}Document`;
const GROUP: string = ElementTypes.GROUP;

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
    return { id, type: ElementTypes.ACTIVITY, contents: [] };
}

function annotationLink(id: string): PlacedElement {
    return { id, type: ElementTypes.CONNECTION, contents: [] };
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
