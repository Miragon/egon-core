import { describe, expect, it } from "vitest";
import {
    activitiesFromActors,
    nextAvailableActivityNumber,
    numberingOnDirectionChange,
    renumberOnNumberEdit,
    restoredNumberAssignments,
} from "../activityNumbering";
import { ElementTypes } from "../elementTypes";
import type { ActivityCanvasObject } from "../canvasObject";
import { aStory } from "../../../__tests__/builders/aStory";
import type { ElementGraph } from "../../../__tests__/builders/elementGraph";

describe("numberingOnDirectionChange", () => {
    it("generates a number when the new source is an actor", () => {
        expect(numberingOnDirectionChange({ type: ElementTypes.ACTOR })).toBe(
            "generate",
        );
    });

    it("recognizes icon-suffixed actor types by prefix", () => {
        expect(
            numberingOnDirectionChange({
                type: ElementTypes.ACTOR + "SalesPerson",
            }),
        ).toBe("generate");
    });

    it.each([
        { type: ElementTypes.WORKOBJECT + "Document" },
        { type: ElementTypes.ACTIVITY },
        {},
        null,
        undefined,
    ])("clears the number when the new source is $type", (source) => {
        expect(numberingOnDirectionChange(source)).toBe("clear");
    });
});

describe("nextAvailableActivityNumber", () => {
    it.each([
        { used: [], expected: 1, why: "an empty story starts at 1" },
        { used: [1, 2], expected: 3, why: "a contiguous sequence grows" },
        { used: [1, 3], expected: 2, why: "a gap is refilled first" },
        { used: [2, 3], expected: 1, why: "a leading gap is refilled first" },
        { used: [5], expected: 1, why: "sparse numbers leave 1 free" },
        { used: [1, 1], expected: 2, why: "duplicates count as one number" },
        { used: [3, 1, 2], expected: 4, why: "order of use does not matter" },
    ])("returns $expected for $used ($why)", ({ used, expected }) => {
        expect(nextAvailableActivityNumber(used)).toBe(expected);
    });

    it("ignores activities without a number (undefined, null, 0)", () => {
        expect(nextAvailableActivityNumber([undefined, null, 0, 2])).toBe(1);
    });
});

describe("renumberOnNumberEdit", () => {
    const activity = (id: string, number?: number | null) => ({ id, number });

    /** The edited activity, addressed by an id no fixture below reuses. */
    const edit = (number: number, multipleAllowed = false) => ({
        id: "edited",
        number,
        multipleAllowed,
    });

    it("returns no assignments when the edited number is free", () => {
        const result = renumberOnNumberEdit(
            [activity("a", 1), activity("b", 2)],
            edit(3),
            [],
        );

        expect(result.assignments).toEqual([]);
        // The edit's own allowance is still recorded: it is the caller's only
        // channel for the flag.
        expect(result.multipleAllowedUpdates).toEqual([
            { number: 3, allowed: false },
        ]);
    });

    it("shifts every occupied number at or above the edited one up by one", () => {
        const result = renumberOnNumberEdit(
            [activity("a", 1), activity("b", 2), activity("c", 3)],
            edit(2),
            [],
        );

        expect(result.assignments).toEqual([
            { id: "b", newNumber: 3 },
            { id: "c", newNumber: 4 },
        ]);
    });

    it("compacts gaps above the edited number into consecutive slots", () => {
        // numbers {1, 2, 5}, another activity takes 2: 2 → 3 and 5 → 4
        const result = renumberOnNumberEdit(
            [activity("a", 1), activity("b", 2), activity("c", 5)],
            edit(2),
            [],
        );

        expect(result.assignments).toEqual([
            { id: "b", newNumber: 3 },
            { id: "c", newNumber: 4 },
        ]);
    });

    it("moves the occupied numbers in ascending order, whatever the input order", () => {
        const result = renumberOnNumberEdit(
            [activity("c", 5), activity("a", 2), activity("b", 3)],
            edit(2),
            [],
        );

        expect(result.assignments).toEqual([
            { id: "a", newNumber: 3 },
            { id: "b", newNumber: 4 },
            { id: "c", newNumber: 5 },
        ]);
    });

    // Visiting every number up to the largest one froze the editor for
    // minutes on a number this large.
    it("visits only the occupied numbers, however far apart they are", () => {
        const result = renumberOnNumberEdit(
            [activity("a", 1), activity("b", 4294967294)],
            edit(1),
            [],
        );

        expect(result.assignments).toEqual([
            { id: "a", newNumber: 2 },
            { id: "b", newNumber: 3 },
        ]);
    }, 1000);

    it("leaves numbers below the edited one untouched", () => {
        const result = renumberOnNumberEdit(
            [activity("a", 1), activity("b", 2), activity("c", 4)],
            edit(3),
            [],
        );

        expect(result.assignments).toEqual([{ id: "c", newNumber: 4 }]);
    });

    it("moves activities sharing one number together", () => {
        const result = renumberOnNumberEdit(
            [activity("a", 2), activity("b", 2), activity("c", 3)],
            edit(2),
            [],
        );

        expect(result.assignments).toEqual([
            { id: "a", newNumber: 3 },
            { id: "b", newNumber: 3 },
            { id: "c", newNumber: 4 },
        ]);
    });

    it("carries the multiple-number allowance from old slot to new slot", () => {
        const multipleAllowed: boolean[] = [];
        multipleAllowed[2] = true;
        multipleAllowed[3] = false;

        const result = renumberOnNumberEdit(
            [activity("a", 2), activity("b", 3)],
            edit(2),
            multipleAllowed,
        );

        expect(result.multipleAllowedUpdates).toEqual([
            { number: 2, allowed: false },
            { number: 3, allowed: true },
            { number: 4, allowed: false },
        ]);
    });

    it("defaults an unset allowance flag to false", () => {
        const result = renumberOnNumberEdit([activity("a", 2)], edit(2), []);

        expect(result.multipleAllowedUpdates).toEqual([
            { number: 2, allowed: false },
            { number: 3, allowed: false },
        ]);
    });

    it("ignores activities without a number", () => {
        const result = renumberOnNumberEdit(
            [activity("a", undefined), activity("b", null), activity("c", 1)],
            edit(1),
            [],
        );

        expect(result.assignments).toEqual([{ id: "c", newNumber: 2 }]);
    });

    it("returns nothing for an empty story", () => {
        const result = renumberOnNumberEdit([], edit(1), []);

        expect(result.assignments).toEqual([]);
        expect(result.multipleAllowedUpdates).toEqual([
            { number: 1, allowed: false },
        ]);
    });

    it("excludes the edited activity from its own cascade", () => {
        const result = renumberOnNumberEdit(
            [activity("edited", 3), activity("a", 1), activity("b", 2)],
            edit(1),
            [],
        );

        expect(result.assignments).toEqual([
            { id: "a", newNumber: 2 },
            { id: "b", newNumber: 3 },
        ]);
    });

    it("suppresses the cascade entirely when the number may be shared", () => {
        const result = renumberOnNumberEdit(
            [activity("a", 1), activity("b", 2)],
            edit(1, true),
            [],
        );

        expect(result.assignments).toEqual([]);
        expect(result.multipleAllowedUpdates).toEqual([
            { number: 1, allowed: true },
        ]);
    });

    it("emits the edited number's allowance before the shifted ones", () => {
        const result = renumberOnNumberEdit([activity("a", 1)], edit(1), [
            false,
            true,
        ]);

        expect(result.multipleAllowedUpdates[0]).toEqual({
            number: 1,
            allowed: false,
        });
    });

    // `multipleAllowedByNumber` is read pre-edit, so slot 1 still holds the
    // previous occupant's flag, which moves up with it.
    it("carries the previous occupant's flag upward, not the edit's", () => {
        const multipleAllowed: boolean[] = [];
        multipleAllowed[1] = true;

        const result = renumberOnNumberEdit(
            [activity("a", 1)],
            edit(1, false),
            multipleAllowed,
        );

        expect(result.multipleAllowedUpdates).toEqual([
            { number: 1, allowed: false },
            { number: 2, allowed: true },
        ]);
    });
});

describe("restoredNumberAssignments", () => {
    it("restores each live activity's number from its snapshot entry", () => {
        const assignments = restoredNumberAssignments(
            [
                { id: "a", number: 1 },
                { id: "b", number: 2 },
            ],
            ["a", "b"],
        );

        expect(assignments).toEqual([
            { id: "a", number: 1 },
            { id: "b", number: 2 },
        ]);
    });

    it("matches ids exactly, not by substring", () => {
        const assignments = restoredNumberAssignments(
            [
                { id: "activity_12", number: 12 },
                { id: "activity_1", number: 1 },
            ],
            ["activity_1", "activity_12"],
        );

        expect(assignments).toEqual([
            { id: "activity_1", number: 1 },
            { id: "activity_12", number: 12 },
        ]);
    });

    it("consumes each snapshot entry at most once", () => {
        const assignments = restoredNumberAssignments(
            [{ id: "a", number: 1 }],
            ["a", "a"],
        );

        expect(assignments).toEqual([{ id: "a", number: 1 }]);
    });

    it("skips live activities without a snapshot entry", () => {
        expect(
            restoredNumberAssignments([{ id: "a", number: 1 }], ["b"]),
        ).toEqual([]);
    });

    it("restores 'had no number' as undefined", () => {
        expect(restoredNumberAssignments([{ id: "a" }], ["a"])).toEqual([
            { id: "a", number: undefined },
        ]);
    });
});

describe("activitiesFromActors", () => {
    const activitiesOf = (graph: ElementGraph) =>
        graph.elements.filter(
            (element) => element.type === ElementTypes.ACTIVITY,
        ) as ActivityCanvasObject[];
    const ids = (activities: readonly ActivityCanvasObject[]) =>
        activities.map((activity) => activity.id);

    it("keeps only numbered activities, which start at an actor", () => {
        const graph = aStory()
            .actor("alice")
            .workObject("invoice")
            .activity("alice", "invoice", { id: "numbered", number: 1 })
            .activity("invoice", "alice", { id: "unnumbered", number: 2 })
            .buildGraph();

        expect(ids(activitiesFromActors(activitiesOf(graph)))).toEqual([
            "numbered",
        ]);
    });

    it("sorts ascending by sequence number", () => {
        const graph = aStory()
            .actor("alice")
            .workObject("invoice")
            .activity("alice", "invoice", { id: "third", number: 3 })
            .activity("alice", "invoice", { id: "first", number: 1 })
            .activity("alice", "invoice", { id: "second", number: 2 })
            .buildGraph();

        expect(ids(activitiesFromActors(activitiesOf(graph)))).toEqual([
            "first",
            "second",
            "third",
        ]);
    });

    it("does not mutate the input array", () => {
        const input = activitiesOf(
            aStory()
                .actor("alice")
                .workObject("invoice")
                .activity("alice", "invoice", { id: "b", number: 2 })
                .activity("alice", "invoice", { id: "a", number: 1 })
                .buildGraph(),
        );

        activitiesFromActors(input);

        expect(ids(input)).toEqual(["b", "a"]);
    });

    // The builder refuses an activity without a source, so this malformed
    // one is written by hand.
    it("drops activities without a source", () => {
        expect(
            activitiesFromActors([
                { id: "a", source: null, businessObject: { number: 1 } },
            ]),
        ).toEqual([]);
    });
});
