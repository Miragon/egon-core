import { describe, expect, it } from "vitest";

import {
    ActivitySequence,
    isNumberedActivity,
    isSequenceNumber,
    MAX_SEQUENCE_NUMBER,
    sequencedActivitiesOf,
    sequenceNumberFromInput,
    shownSequenceNumber,
} from "../activitySequence";
import type { SequencedActivity } from "../activitySequence";
import type { StoryGraph, StoryGraphElement } from "../storyGraph";

const ACTOR = "domainStory:actorPerson";
const WORK_OBJECT = "domainStory:workObjectDocument";

describe("isNumberedActivity", () => {
    it.each([
        { sourceType: ACTOR, numbered: true },
        { sourceType: "domainStory:actor", numbered: true },
        { sourceType: WORK_OBJECT, numbered: false },
        { sourceType: "domainStory:activity", numbered: false },
        { sourceType: "", numbered: false },
        { sourceType: undefined, numbered: false },
    ])(
        "an activity that starts at $sourceType is numbered: $numbered",
        ({ sourceType, numbered }) => {
            expect(isNumberedActivity(sourceType)).toBe(numbered);
        },
    );
});

describe("sequencedActivitiesOf", () => {
    const BACKGROUND = "__implicitroot";
    const outline = { x: 0, y: 0, width: 50, height: 50 };

    function shape(id: string, type: string): StoryGraphElement {
        return {
            id,
            type,
            label: undefined,
            containerId: BACKGROUND,
            stackIndex: 0,
            bounds: outline,
        };
    }

    function line(
        id: string,
        type: string,
        sourceId: string,
        fields: Pick<
            StoryGraphElement,
            "sequenceNumber" | "allowsParallelActivities"
        > = {},
    ): StoryGraphElement {
        return {
            id,
            type,
            label: undefined,
            containerId: BACKGROUND,
            stackIndex: 0,
            sourceId,
            targetId: "target",
            ...fields,
        };
    }

    const graphOf = (...elements: StoryGraphElement[]): StoryGraph => ({
        backgroundId: BACKGROUND,
        elements,
    });

    it("an empty domain story has no activities", () => {
        expect(sequencedActivitiesOf(graphOf())).toStrictEqual([]);
    });

    it("lists only the activities, in the order of the graph", () => {
        const graph = graphOf(
            shape("actor", ACTOR),
            line("second", "domainStory:activity", "actor"),
            shape("document", WORK_OBJECT),
            shape("note", "domainStory:textAnnotation"),
            line("link", "domainStory:connection", "note"),
            shape("group", "domainStory:group"),
            line("first", "domainStory:activity", "document"),
        );

        expect(
            sequencedActivitiesOf(graph).map((activity) => activity.id),
        ).toStrictEqual(["second", "first"]);
    });

    it("gives each activity the type of the element it starts at", () => {
        const graph = graphOf(
            line("from actor", "domainStory:activity", "actor"),
            line("from work object", "domainStory:activity", "document"),
            line("from group", "domainStory:activity", "group"),
            shape("actor", ACTOR),
            shape("document", WORK_OBJECT),
            shape("group", "domainStory:group"),
        );

        expect(
            sequencedActivitiesOf(graph).map((activity) => activity.sourceType),
        ).toStrictEqual([ACTOR, WORK_OBJECT, "domainStory:group"]);
    });

    it("has no source type for an activity whose source is not in the domain story", () => {
        const graph = graphOf(
            shape("actor", ACTOR),
            line("dangling", "domainStory:activity", "gone"),
        );

        expect(sequencedActivitiesOf(graph)).toStrictEqual([
            {
                id: "dangling",
                sourceType: undefined,
                sequenceNumber: undefined,
                allowsParallelActivities: undefined,
            },
        ]);
    });

    it("copies the sequence fields verbatim, missing, empty and invalid ones included", () => {
        const graph = graphOf(
            shape("actor", ACTOR),
            line("missing", "domainStory:activity", "actor"),
            line("none", "domainStory:activity", "actor", {
                sequenceNumber: null,
                allowsParallelActivities: null,
            }),
            line("parallel", "domainStory:activity", "actor", {
                sequenceNumber: 2,
                allowsParallelActivities: true,
            }),
            line("invalid", "domainStory:activity", "actor", {
                sequenceNumber: 1.5,
                allowsParallelActivities: false,
            }),
        );

        expect(sequencedActivitiesOf(graph)).toStrictEqual([
            {
                id: "missing",
                sourceType: ACTOR,
                sequenceNumber: undefined,
                allowsParallelActivities: undefined,
            },
            {
                id: "none",
                sourceType: ACTOR,
                sequenceNumber: null,
                allowsParallelActivities: null,
            },
            {
                id: "parallel",
                sourceType: ACTOR,
                sequenceNumber: 2,
                allowsParallelActivities: true,
            },
            {
                id: "invalid",
                sourceType: ACTOR,
                sequenceNumber: 1.5,
                allowsParallelActivities: false,
            },
        ]);
    });
});

describe("shownSequenceNumber", () => {
    it.each([
        { recorded: undefined, shown: null },
        { recorded: null, shown: null },
        { recorded: 0, shown: null },
        { recorded: -1, shown: null },
        { recorded: 1.5, shown: null },
        { recorded: 1, shown: 1 },
        { recorded: 3, shown: 3 },
        // The cascade may move a sequence number past what import accepts.
        { recorded: 10000, shown: 10000 },
    ])(
        "a numbered activity recording $recorded shows $shown",
        ({ recorded, shown }) => {
            expect(shownSequenceNumber(ACTOR, recorded)).toBe(shown);
        },
    );

    it.each([
        { sourceType: WORK_OBJECT, recorded: undefined },
        { sourceType: WORK_OBJECT, recorded: null },
        { sourceType: WORK_OBJECT, recorded: 0 },
        { sourceType: WORK_OBJECT, recorded: -1 },
        { sourceType: WORK_OBJECT, recorded: 1.5 },
        { sourceType: WORK_OBJECT, recorded: 1 },
        { sourceType: WORK_OBJECT, recorded: 3 },
        { sourceType: WORK_OBJECT, recorded: 10000 },
        { sourceType: undefined, recorded: undefined },
        { sourceType: undefined, recorded: null },
        { sourceType: undefined, recorded: 0 },
        { sourceType: undefined, recorded: -1 },
        { sourceType: undefined, recorded: 1.5 },
        { sourceType: undefined, recorded: 1 },
        { sourceType: undefined, recorded: 3 },
        { sourceType: undefined, recorded: 10000 },
    ])(
        "an activity from $sourceType recording $recorded shows no sequence number",
        ({ sourceType, recorded }) => {
            expect(shownSequenceNumber(sourceType, recorded)).toBe(null);
        },
    );
});

/** A numbered activity; `sequenceNumber` is left out unless given, as a missing field. */
function fromActor(
    id: string,
    sequenceNumber?: number | null,
    allowsParallelActivities?: boolean | null,
): SequencedActivity {
    return {
        id,
        sourceType: ACTOR,
        ...(sequenceNumber === undefined ? {} : { sequenceNumber }),
        ...(allowsParallelActivities === undefined
            ? {}
            : { allowsParallelActivities }),
    };
}

/** An unnumbered activity; `sequenceNumber` is left out unless given. */
function fromWorkObject(
    id: string,
    sequenceNumber?: number | null,
): SequencedActivity {
    return {
        id,
        sourceType: WORK_OBJECT,
        ...(sequenceNumber === undefined ? {} : { sequenceNumber }),
    };
}

describe("ActivitySequence, as a snapshot", () => {
    it("decides from the activities as they were when it was built", () => {
        const record = { id: "b", sourceType: ACTOR, sequenceNumber: 2 };
        const activities: SequencedActivity[] = [
            fromActor("a", 1),
            record,
            fromActor("new"),
        ];
        const sequence = new ActivitySequence(activities);

        activities.push(fromActor("late", 3));
        record.sequenceNumber = 4;

        expect(
            sequence.changesFor({ type: "sourceChanged", activityId: "new" }),
        ).toEqual([{ activityId: "new", before: undefined, after: 3 }]);
    });

    it("leaves the activities it was built from as they are", () => {
        const activities = [
            fromActor("a", 2),
            fromActor("b", 2),
            fromActor("c"),
            fromWorkObject("unnumbered", 1),
        ];
        const copy = structuredClone(activities);
        const sequence = new ActivitySequence(activities);

        sequence.changesFor({ type: "imported" });
        sequence.changesFor({ type: "sourceChanged", activityId: "c" });
        sequence.changesFor({
            type: "edited",
            activityId: "a",
            sequenceNumber: 1,
            allowsParallelActivities: false,
        });

        expect(activities).toEqual(copy);
    });
});

describe("ActivitySequence, when an activity's source changed", () => {
    const sourceChanged = (activityId: string) =>
        ({ type: "sourceChanged", activityId }) as const;

    it("gives a numbered activity without a sequence number the next one", () => {
        const sequence = new ActivitySequence([
            fromActor("a", 1),
            fromActor("b", 2),
            fromActor("new"),
        ]);

        expect(sequence.changesFor(sourceChanged("new"))).toEqual([
            { activityId: "new", before: undefined, after: 3 },
        ]);
    });

    it("refills the lowest gap first", () => {
        // 2 was freed by a deleted activity; 5 holds no claim on 3 or 4.
        const sequence = new ActivitySequence([
            fromActor("a", 1),
            fromActor("b", 3),
            fromActor("c", 5),
            fromActor("new", null),
        ]);

        expect(sequence.changesFor(sourceChanged("new"))).toEqual([
            { activityId: "new", before: null, after: 2 },
        ]);
    });

    it("starts at 1 when no other numbered activity shows a sequence number", () => {
        // An unnumbered activity's leftover sequence number and a value no
        // reader shows block nothing.
        const sequence = new ActivitySequence([
            fromWorkObject("unnumbered", 1),
            fromActor("invalid", 0),
            fromActor("new"),
        ]);

        expect(sequence.changesFor(sourceChanged("new"))).toEqual([
            { activityId: "new", before: undefined, after: 1 },
        ]);
    });

    it("treats a sequence number above what import accepts as taken", () => {
        const sequence = new ActivitySequence([
            fromActor("a", 1),
            fromActor("b", 10000),
            fromActor("c", 2),
            fromActor("new"),
        ]);

        expect(sequence.changesFor(sourceChanged("new"))).toEqual([
            { activityId: "new", before: undefined, after: 3 },
        ]);
    });

    it.each([
        { recorded: 2, why: "a pasted duplicate" },
        { recorded: 7, why: "a sequence number past a gap" },
        { recorded: 10000, why: "a sequence number above what import accepts" },
        { recorded: 0, why: "a value no reader shows" },
    ])(
        "keeps the sequence number a numbered activity records: $why",
        ({ recorded }) => {
            const sequence = new ActivitySequence([
                fromActor("a", 1),
                fromActor("b", 2),
                fromActor("reconnected", recorded),
            ]);

            expect(sequence.changesFor(sourceChanged("reconnected"))).toEqual(
                [],
            );
        },
    );

    it.each([
        { recorded: 2, why: "a sequence number" },
        { recorded: 0, why: "a value no reader shows" },
        // Every command writes null over a missing field; only import keeps
        // it missing.
        { recorded: undefined, why: "a missing field" },
    ])(
        "takes $why off an activity that no longer starts at an actor",
        ({ recorded }) => {
            const sequence = new ActivitySequence([
                fromActor("a", 1),
                fromWorkObject("reversed", recorded),
            ]);

            expect(sequence.changesFor(sourceChanged("reversed"))).toEqual([
                { activityId: "reversed", before: recorded, after: null },
            ]);
        },
    );

    it("changes nothing on an unnumbered activity that records no sequence number", () => {
        const sequence = new ActivitySequence([
            fromActor("a", 1),
            fromWorkObject("unnumbered", null),
        ]);

        expect(sequence.changesFor(sourceChanged("unnumbered"))).toEqual([]);
    });

    it("clears an activity whose source is not in the story", () => {
        const sequence = new ActivitySequence([
            { id: "orphan", sourceType: undefined, sequenceNumber: 1 },
        ]);

        expect(sequence.changesFor(sourceChanged("orphan"))).toEqual([
            { activityId: "orphan", before: 1, after: null },
        ]);
    });

    it("changes nothing for an activity that is not in the sequence", () => {
        const sequence = new ActivitySequence([fromActor("a")]);

        expect(sequence.changesFor(sourceChanged("unknown"))).toEqual([]);
    });
});

describe("ActivitySequence, when the activity popup was confirmed", () => {
    const edited = (
        activityId: string,
        sequenceNumber: number | null,
        allowsParallelActivities = false,
    ) =>
        ({
            type: "edited",
            activityId,
            sequenceNumber,
            allowsParallelActivities,
        }) as const;

    it("gives the activity a free sequence number without moving the others", () => {
        const sequence = new ActivitySequence([
            fromActor("a", 1),
            fromActor("b", 2),
            fromActor("edited", 4),
        ]);

        expect(sequence.changesFor(edited("edited", 3))).toEqual([
            { activityId: "edited", before: 4, after: 3 },
        ]);
    });

    it("moves every sequence number at or above the typed one up by one", () => {
        const sequence = new ActivitySequence([
            fromActor("a", 1),
            fromActor("b", 2),
            fromActor("c", 3),
            fromActor("edited", 4),
        ]);

        expect(sequence.changesFor(edited("edited", 2))).toEqual([
            { activityId: "edited", before: 4, after: 2 },
            { activityId: "b", before: 2, after: 3 },
            { activityId: "c", before: 3, after: 4 },
        ]);
    });

    it("compacts the gaps above the typed sequence number", () => {
        // 1, 2, 5 and 6; the activity at 6 takes 2: 2 → 3 and 5 → 4.
        const sequence = new ActivitySequence([
            fromActor("a", 1),
            fromActor("b", 2),
            fromActor("c", 5),
            fromActor("edited", 6),
        ]);

        expect(sequence.changesFor(edited("edited", 2))).toEqual([
            { activityId: "edited", before: 6, after: 2 },
            { activityId: "b", before: 2, after: 3 },
            { activityId: "c", before: 5, after: 4 },
        ]);
    });

    it("moves the sequence numbers in ascending order, and reports only those that change", () => {
        const sequence = new ActivitySequence([
            fromActor("c", 5),
            fromActor("a", 2),
            fromActor("edited"),
            fromActor("b", 3),
        ]);

        // c lands on 5 again.
        expect(sequence.changesFor(edited("edited", 2))).toEqual([
            { activityId: "edited", before: undefined, after: 2 },
            { activityId: "a", before: 2, after: 3 },
            { activityId: "b", before: 3, after: 4 },
        ]);
    });

    it("leaves the sequence numbers below the typed one untouched", () => {
        const sequence = new ActivitySequence([
            fromActor("a", 1),
            fromActor("b", 2),
            fromActor("c", 4),
            fromActor("edited", 5),
        ]);

        expect(sequence.changesFor(edited("edited", 3))).toEqual([
            { activityId: "edited", before: 5, after: 3 },
        ]);
    });

    it("moves parallel activities together", () => {
        const sequence = new ActivitySequence([
            fromActor("a", 2),
            fromActor("b", 2),
            fromActor("c", 3),
            fromActor("edited", 1),
        ]);

        expect(sequence.changesFor(edited("edited", 2))).toEqual([
            { activityId: "edited", before: 1, after: 2 },
            { activityId: "a", before: 2, after: 3 },
            { activityId: "b", before: 2, after: 3 },
            { activityId: "c", before: 3, after: 4 },
        ]);
    });

    it("moves only the numbered activities that show a sequence number", () => {
        const sequence = new ActivitySequence([
            fromActor("a", 2),
            fromActor("invalid", 0),
            fromActor("fractional", 2.5),
            fromWorkObject("unnumbered", 3),
            fromActor("edited", 1),
        ]);

        expect(sequence.changesFor(edited("edited", 2))).toEqual([
            { activityId: "edited", before: 1, after: 2 },
            { activityId: "a", before: 2, after: 3 },
        ]);
    });

    // Visiting every sequence number up to the largest one froze the editor
    // for minutes on one this large; the growth case "renumbering activities
    // whose sequence numbers lie far apart" times the gaps.
    it("moves the occupied sequence numbers, however far apart they are", () => {
        const sequence = new ActivitySequence([
            fromActor("a", 1),
            fromActor("b", 4294967294),
            fromActor("edited"),
        ]);

        expect(sequence.changesFor(edited("edited", 1))).toEqual([
            { activityId: "edited", before: undefined, after: 1 },
            { activityId: "a", before: 1, after: 2 },
            { activityId: "b", before: 4294967294, after: 3 },
        ]);
    });

    it("moves no other activity when parallel activities may share the sequence number", () => {
        const sequence = new ActivitySequence([
            fromActor("a", 1),
            fromActor("b", 2),
            fromActor("c", 5),
            fromActor("edited", 3),
        ]);

        expect(sequence.changesFor(edited("edited", 2, true))).toEqual([
            { activityId: "edited", before: 3, after: 2 },
        ]);
    });

    it("renumbers nothing, not even across a gap, when neither the sequence number nor the allowance changed", () => {
        const sequence = new ActivitySequence([
            fromActor("a", 1),
            fromActor("edited", 3, false),
            fromActor("c", 5),
        ]);

        expect(sequence.changesFor(edited("edited", 3, false))).toEqual([]);
    });

    it("moves the parallel activities off the sequence number when the allowance is taken away", () => {
        const sequence = new ActivitySequence([
            fromActor("a", 1),
            fromActor("edited", 2, true),
            fromActor("parallel", 2, true),
            fromActor("c", 3),
        ]);

        expect(sequence.changesFor(edited("edited", 2, false))).toEqual([
            { activityId: "parallel", before: 2, after: 3 },
            { activityId: "c", before: 3, after: 4 },
        ]);
    });

    it("gives an activity whose sequence number was cleared the lowest free one, without moving the others", () => {
        const sequence = new ActivitySequence([
            fromActor("a", 1),
            fromActor("b", 3),
            fromActor("edited", 4),
            fromActor("c", 5),
        ]);

        expect(sequence.changesFor(edited("edited", null))).toEqual([
            { activityId: "edited", before: 4, after: 2 },
        ]);
    });

    it("counts the cleared activity's own sequence number as free", () => {
        const sequence = new ActivitySequence([
            fromActor("a", 1),
            fromActor("edited", 2),
            fromActor("c", 3),
        ]);

        expect(sequence.changesFor(edited("edited", null))).toEqual([]);
    });

    it("gives a cleared activity the lowest free sequence number even if it allows parallel activities", () => {
        const sequence = new ActivitySequence([
            fromActor("a", 1),
            fromActor("edited", 3, true),
        ]);

        expect(sequence.changesFor(edited("edited", null, true))).toEqual([
            { activityId: "edited", before: 3, after: 2 },
        ]);
    });

    it.each([
        { recorded: 2, why: "a sequence number" },
        { recorded: undefined, why: "a missing field" },
    ])(
        "ignores a typed sequence number on an unnumbered activity and takes $why off it",
        ({ recorded }) => {
            const sequence = new ActivitySequence([
                fromActor("a", 1),
                fromActor("b", 2),
                fromWorkObject("unnumbered", recorded),
            ]);

            expect(sequence.changesFor(edited("unnumbered", 1))).toEqual([
                { activityId: "unnumbered", before: recorded, after: null },
            ]);
        },
    );

    it("changes nothing on an unnumbered activity without a sequence number, whatever was typed", () => {
        const sequence = new ActivitySequence([
            fromActor("a", 1),
            fromWorkObject("unnumbered", null),
        ]);

        expect(sequence.changesFor(edited("unnumbered", 1))).toEqual([]);
    });

    it("changes nothing for an activity that is not in the sequence", () => {
        const sequence = new ActivitySequence([fromActor("a", 1)]);

        expect(sequence.changesFor(edited("unknown", 1))).toEqual([]);
    });

    it("reads a missing allowance as no parallel activities", () => {
        const sequence = new ActivitySequence([
            fromActor("a", 1),
            fromActor("edited", 3),
            fromActor("c", 5),
        ]);

        expect(sequence.changesFor(edited("edited", 3, false))).toEqual([]);
    });
});

describe("ActivitySequence, when a story document is imported", () => {
    const imported = { type: "imported" } as const;

    it("fills the gaps without renumbering the sequence already in the file", () => {
        // 1 and 3 are reserved first, so the activities without a sequence
        // number take 2, then 4.
        const sequence = new ActivitySequence([
            fromActor("a", 1),
            fromActor("missing"),
            fromActor("c", 3),
            fromActor("none", null),
        ]);

        expect(sequence.changesFor(imported)).toEqual([
            { activityId: "missing", before: undefined, after: 2 },
            { activityId: "none", before: null, after: 4 },
        ]);
    });

    it("numbers a story that carries no sequence numbers at all from 1", () => {
        const sequence = new ActivitySequence([fromActor("a"), fromActor("b")]);

        expect(sequence.changesFor(imported)).toEqual([
            { activityId: "a", before: undefined, after: 1 },
            { activityId: "b", before: undefined, after: 2 },
        ]);
    });

    it("fills the gaps between reserved sequence numbers in document order", () => {
        // 2, 5 and 6 are reserved, so the four activities without a valid
        // sequence number take 1, 3, 4 and then 7, past the reserved run.
        const sequence = new ActivitySequence([
            fromActor("first"),
            fromActor("five", 5),
            fromActor("second", null),
            fromActor("two", 2),
            fromActor("third", 0),
            fromActor("six", 6),
            fromActor("fourth"),
        ]);

        expect(sequence.changesFor(imported)).toEqual([
            { activityId: "first", before: undefined, after: 1 },
            { activityId: "second", before: null, after: 3 },
            { activityId: "third", before: 0, after: 4 },
            { activityId: "fourth", before: undefined, after: 7 },
        ]);
    });

    it("keeps reserved duplicates", () => {
        // Two activities share 2 without allowing it; import keeps the
        // sequence the file tells and numbers only around it.
        const sequence = new ActivitySequence([
            fromActor("a", 2),
            fromActor("b", 2),
            fromActor("c"),
            fromActor("d"),
        ]);

        expect(sequence.changesFor(imported)).toEqual([
            { activityId: "c", before: undefined, after: 1 },
            { activityId: "d", before: undefined, after: 3 },
        ]);
    });

    it("an unnumbered activity loses its sequence number", () => {
        // The sequence number it held is not reserved, so a numbered
        // activity takes it.
        const sequence = new ActivitySequence([
            fromWorkObject("unnumbered", 1),
            fromActor("missing"),
        ]);

        expect(sequence.changesFor(imported)).toEqual([
            { activityId: "unnumbered", before: 1, after: null },
            { activityId: "missing", before: undefined, after: 1 },
        ]);
    });

    it("keeps parallel activities that share a sequence number", () => {
        const sequence = new ActivitySequence([
            fromActor("a", 2, true),
            fromActor("b", 2, true),
            fromActor("c"),
        ]);

        expect(sequence.changesFor(imported)).toEqual([
            { activityId: "c", before: undefined, after: 1 },
        ]);
    });

    it.each([
        { invalid: 0, why: "zero" },
        { invalid: -1, why: "negative" },
        { invalid: 2.5, why: "fractional" },
        { invalid: 10000, why: "too large" },
        { invalid: 4294967294, why: "huge" },
    ])(
        "gives a numbered activity with a $why sequence number the lowest free one",
        ({ invalid }) => {
            const sequence = new ActivitySequence([
                fromActor("a", 1),
                fromActor("invalid", invalid),
                fromActor("c", 3),
            ]);

            expect(sequence.changesFor(imported)).toEqual([
                { activityId: "invalid", before: invalid, after: 2 },
            ]);
        },
    );

    it("does not reserve an invalid sequence number for the activities it numbers", () => {
        const sequence = new ActivitySequence([
            fromActor("fractional", 2.5),
            fromActor("missing"),
        ]);

        expect(sequence.changesFor(imported)).toEqual([
            { activityId: "fractional", before: 2.5, after: 1 },
            { activityId: "missing", before: undefined, after: 2 },
        ]);
    });

    it("lets a sequence number above what import accepts be taken again", () => {
        // Only a full sequence from 1 to 9999 reaches the bound, so only
        // there does it show that 10000 was never reserved: the activity
        // that recorded it takes it back as the lowest free one.
        const valid = Array.from({ length: 9999 }, (_, index) =>
            fromActor(`valid_${index + 1}`, index + 1),
        );
        const sequence = new ActivitySequence([
            ...valid,
            fromActor("too-large", 10000),
            fromActor("missing"),
        ]);

        expect(sequence.changesFor(imported)).toEqual([
            { activityId: "missing", before: undefined, after: 10001 },
        ]);
    });

    it.each([
        { recorded: 1, why: "a sequence number" },
        { recorded: -1, why: "an invalid sequence number" },
    ])(
        "takes $why off an activity that does not start at an actor",
        ({ recorded }) => {
            // Earlier versions saved one when a direction change made a work
            // object the source; a later reconnect onto an actor would keep
            // it as a second numbered activity with that sequence number.
            const sequence = new ActivitySequence([
                fromActor("a", 1),
                fromWorkObject("unnumbered", recorded),
            ]);

            expect(sequence.changesFor(imported)).toEqual([
                { activityId: "unnumbered", before: recorded, after: null },
            ]);
        },
    );

    it("reports the changes in the order of the story document", () => {
        const sequence = new ActivitySequence([
            fromActor("missing"),
            fromWorkObject("unnumbered", 5),
        ]);

        expect(sequence.changesFor(imported)).toEqual([
            { activityId: "missing", before: undefined, after: 1 },
            { activityId: "unnumbered", before: 5, after: null },
        ]);
    });

    it.each([
        { recorded: undefined, why: "a missing field" },
        { recorded: null, why: "no sequence number" },
    ])("keeps $why on an unnumbered activity as it stands", ({ recorded }) => {
        // A file's missing field stays missing (ADR DOC-1).
        const sequence = new ActivitySequence([
            fromWorkObject("unnumbered", recorded),
            { id: "orphan", sourceType: undefined, sequenceNumber: recorded },
        ]);

        expect(sequence.changesFor(imported)).toEqual([]);
    });
});

describe("MAX_SEQUENCE_NUMBER", () => {
    it("allows four digits", () => {
        expect(MAX_SEQUENCE_NUMBER).toBe(9999);
    });
});

describe("isSequenceNumber", () => {
    it.each([
        { value: 1, why: "the first sentence" },
        { value: 2, why: "a later sentence" },
        { value: 9998, why: "just below the bound" },
        { value: 9999, why: "the bound itself" },
    ])("accepts $value ($why)", ({ value }) => {
        expect(isSequenceNumber(value)).toBe(true);
    });

    it.each([
        { value: 0, why: "zero means no sequence number" },
        { value: -1, why: "negative" },
        { value: 0.5, why: "fractional below 1" },
        { value: 2.5, why: "fractional" },
        { value: 10000, why: "just above the bound" },
        { value: 4294967294, why: "huge" },
        { value: Number.NaN, why: "not a number" },
        { value: Number.POSITIVE_INFINITY, why: "infinite" },
        { value: "3", why: "a string" },
        { value: null, why: "null" },
        { value: undefined, why: "missing" },
    ])("rejects $value ($why)", ({ value }) => {
        expect(isSequenceNumber(value)).toBe(false);
    });
});

describe("sequenceNumberFromInput", () => {
    it.each([
        { input: 1, expected: 1, why: "a sequence number stays as it is" },
        { input: 9999, expected: 9999, why: "the bound stays as it is" },
        { input: 10000, expected: 9999, why: "above the bound is clamped" },
        { input: 4294967294, expected: 9999, why: "a huge number is clamped" },
        {
            input: Number.POSITIVE_INFINITY,
            expected: 9999,
            why: "infinity is clamped",
        },
        { input: -1, expected: 1, why: "a negative number is clamped" },
        { input: 0.4, expected: 1, why: "a fraction below 1 is clamped" },
        { input: 2.4, expected: 2, why: "a fraction below .5 rounds down" },
        { input: 2.5, expected: 3, why: "a fraction from .5 rounds up" },
    ])("turns $input into $expected ($why)", ({ input, expected }) => {
        expect(sequenceNumberFromInput(input)).toBe(expected);
    });

    it.each([
        { input: 0, why: "the popup reads an empty field as 0" },
        { input: Number.NaN, why: "not a number" },
        { input: undefined, why: "no field" },
    ])("gives no sequence number for $input ($why)", ({ input }) => {
        expect(sequenceNumberFromInput(input)).toBeNull();
    });
});
