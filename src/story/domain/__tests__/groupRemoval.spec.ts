import { describe, expect, it } from "vitest";

import { ElementTypes } from "../elementTypes";
import { membersKeptOnRemoval, type StoryTreeNode } from "../groupRemoval";

const ACTOR = `${ElementTypes.ACTOR}Person`;
const WORK_OBJECT = `${ElementTypes.WORKOBJECT}Document`;
const BACKGROUND = "__implicitroot_1";

function node(id: string, type: string, parentId?: string): StoryTreeNode {
    return parentId === undefined ? { id, type } : { id, type, parentId };
}

/**
 * billing holds alice, the invoice, the activity between them and the nested
 * group `drafts`, which holds a draft; carol stands on the background.
 */
const STORY: readonly StoryTreeNode[] = [
    node(BACKGROUND, "__implicitroot"),
    node("billing", ElementTypes.GROUP, BACKGROUND),
    node("alice", ACTOR, "billing"),
    node("invoice", WORK_OBJECT, "billing"),
    node("writes", ElementTypes.ACTIVITY, "billing"),
    node("drafts", ElementTypes.GROUP, "billing"),
    node("draft", WORK_OBJECT, "drafts"),
    node("carol", ACTOR, BACKGROUND),
];

describe("membersKeptOnRemoval", () => {
    it("lifts every member of a removed group into the group's parent", () => {
        expect(membersKeptOnRemoval(["billing"], STORY)).toEqual([
            { memberId: "alice", newParentId: BACKGROUND },
            { memberId: "invoice", newParentId: BACKGROUND },
            { memberId: "writes", newParentId: BACKGROUND },
            { memberId: "drafts", newParentId: BACKGROUND },
        ]);
    });

    it("keeps a nested group's members inside it when only the outer group goes", () => {
        const lifted = membersKeptOnRemoval(["billing"], STORY).map(
            (lift) => lift.memberId,
        );

        expect(lifted).not.toContain("draft");
    });

    it("removes a selected member with its group instead of lifting it", () => {
        expect(membersKeptOnRemoval(["billing", "alice"], STORY)).toEqual([
            { memberId: "invoice", newParentId: BACKGROUND },
            { memberId: "writes", newParentId: BACKGROUND },
            { memberId: "drafts", newParentId: BACKGROUND },
        ]);
    });

    it("lifts the members of nested removed groups past every removed ancestor", () => {
        expect(membersKeptOnRemoval(["billing", "drafts"], STORY)).toEqual([
            { memberId: "alice", newParentId: BACKGROUND },
            { memberId: "invoice", newParentId: BACKGROUND },
            { memberId: "writes", newParentId: BACKGROUND },
            { memberId: "draft", newParentId: BACKGROUND },
        ]);
    });

    it("lifts the members of an inner group into the outer group that stays", () => {
        expect(membersKeptOnRemoval(["drafts"], STORY)).toEqual([
            { memberId: "draft", newParentId: "billing" },
        ]);
    });

    it("lifts nothing when no group is removed", () => {
        expect(membersKeptOnRemoval(["alice", "carol"], STORY)).toEqual([]);
        expect(membersKeptOnRemoval([], STORY)).toEqual([]);
    });

    it("lifts into a parent the tree does not list, such as an unlisted background", () => {
        const withoutBackground = STORY.filter(({ id }) => id !== BACKGROUND);

        expect(
            membersKeptOnRemoval(["billing", "drafts"], withoutBackground),
        ).toEqual([
            { memberId: "alice", newParentId: BACKGROUND },
            { memberId: "invoice", newParentId: BACKGROUND },
            { memberId: "writes", newParentId: BACKGROUND },
            { memberId: "draft", newParentId: BACKGROUND },
        ]);
    });

    it("lifts nothing out of a removed group that has no parent to lift into", () => {
        const orphanGroup: readonly StoryTreeNode[] = [
            node("loose", ElementTypes.GROUP),
            node("erin", ACTOR, "loose"),
        ];

        expect(membersKeptOnRemoval(["loose"], orphanGroup)).toEqual([]);
    });

    it("lifts nothing out of a removed element that is no group", () => {
        const notAGroup: readonly StoryTreeNode[] = [
            node(BACKGROUND, "__implicitroot"),
            node("alice", ACTOR, BACKGROUND),
            node("label", "label", "alice"),
        ];

        expect(membersKeptOnRemoval(["alice"], notAGroup)).toEqual([]);
    });
});
