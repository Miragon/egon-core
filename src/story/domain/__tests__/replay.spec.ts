import { describe, expect, it } from "vitest";

import { ElementType } from "../elementTypes";
import { createReplayStory, replayStepAt, type ReplayStep } from "../replay";
import type { StoryGraph, StoryGraphElement } from "../storyGraph";

const BACKGROUND = "__implicitroot_1";
const ACTOR = `${ElementType.ACTOR}Person`;
const WORK_OBJECT = `${ElementType.WORK_OBJECT}Document`;

/** The elements in the order given; containers and outlines play no part. */
function story(...elements: StoryGraphElement[]): StoryGraph {
    return { backgroundId: BACKGROUND, elements };
}

function shape(id: string, type: string): StoryGraphElement {
    return {
        id,
        type,
        label: "",
        containerId: BACKGROUND,
        stackIndex: 0,
        bounds: { x: 0, y: 0, width: 75, height: 75 },
    };
}

function actor(id: string): StoryGraphElement {
    return shape(id, ACTOR);
}

function workObject(id: string): StoryGraphElement {
    return shape(id, WORK_OBJECT);
}

function annotation(id: string): StoryGraphElement {
    return shape(id, ElementType.ANNOTATION);
}

function group(id: string): StoryGraphElement {
    return shape(id, ElementType.GROUP);
}

function connection(
    id: string,
    type: string,
    sourceId: string,
    targetId: string,
    sequenceNumber?: number | null,
): StoryGraphElement {
    return {
        id,
        type,
        label: "",
        containerId: BACKGROUND,
        stackIndex: 0,
        sourceId,
        targetId,
        sequenceNumber,
        allowsParallelActivities: false,
    };
}

function activity(
    id: string,
    sourceId: string,
    targetId: string,
    sequenceNumber?: number | null,
): StoryGraphElement {
    return connection(
        id,
        ElementType.ACTIVITY,
        sourceId,
        targetId,
        sequenceNumber,
    );
}

function annotationLink(
    id: string,
    sourceId: string,
    targetId: string,
): StoryGraphElement {
    return connection(id, ElementType.ANNOTATION_LINK, sourceId, targetId);
}

/** Every replay step of the graph, in order, as a replay presents it. */
function replayStepsOf(graph: StoryGraph): ReplayStep[] {
    const replay = createReplayStory(graph);
    return replay.steps.map((_, index) => replayStepAt(replay, index));
}

describe("createReplayStory", () => {
    it("follows an unnumbered activity to the next actor and keeps the annotations of the work object between", () => {
        const graph = story(
            actor("actor"),
            activity("root", "actor", "work", 1),
            workObject("work"),
            annotationLink("note-link", "work", "note"),
            activity("downstream", "work", "receiver"),
            actor("receiver"),
            annotation("note"),
        );

        expect(replayStepsOf(graph)[0].visibleElementIds).toEqual([
            "actor",
            "root",
            "work",
            "note-link",
            "note",
            "downstream",
            "receiver",
        ]);
    });

    it("returns no steps without finite numbered activities", () => {
        expect(replayStepsOf(story())).toEqual([]);
        expect(createReplayStory(story()).groupElementIds).toEqual([]);

        const graph = story(
            actor("actor"),
            workObject("work"),
            activity("unnumbered", "actor", "work"),
            activity("no-number", "actor", "work", null),
            activity("non-finite", "actor", "work", Infinity),
            activity("from-work", "work", "actor", 1),
        );

        expect(replayStepsOf(graph)).toEqual([]);
    });

    it("starts no replay step at an activity whose source is missing", () => {
        const graph = story(
            activity("orphan", "gone", "work", 1),
            workObject("work"),
        );

        expect(replayStepsOf(graph)).toEqual([]);
    });

    it("sorts roots numerically, groups equal numbers, and accumulates", () => {
        const graph = story(
            actor("actor"),
            workObject("work-a"),
            workObject("work-b"),
            activity("tenth", "actor", "work-b", 10),
            activity("second", "actor", "work-a", 9),
            activity("first-b", "actor", "work-b", 1),
            activity("first-a", "actor", "work-a", 1),
        );

        const steps = replayStepsOf(graph);

        expect(steps.map((step) => step.sequenceNumber)).toEqual([1, 9, 10]);
        expect(steps[0].highlightedElementIds).toEqual([
            "actor",
            "first-a",
            "work-a",
            "first-b",
            "work-b",
        ]);
        expect(steps[1].visibleElementIds).toEqual([
            "actor",
            "first-a",
            "work-a",
            "first-b",
            "work-b",
            "second",
        ]);
    });

    it("tells parallel activities in the code-point order of their ids", () => {
        // A locale-aware order would put "activity_a" before "activity_B".
        const graph = story(
            actor("actor"),
            workObject("work-a"),
            workObject("work-b"),
            activity("activity_a", "actor", "work-a", 1),
            activity("activity_B", "actor", "work-b", 1),
        );

        expect(replayStepsOf(graph)[0].highlightedElementIds).toEqual([
            "actor",
            "activity_B",
            "work-b",
            "activity_a",
            "work-a",
        ]);
    });

    it("traces downstream work objects, includes annotations, and terminates cycles", () => {
        const graph = story(
            actor("actor"),
            workObject("work"),
            annotation("note"),
            annotationLink("annotation_link_1", "actor", "note"),
            activity("root", "actor", "work", 3),
            activity("cycle", "work", "work"),
        );

        const steps = replayStepsOf(graph);

        expect(steps).toEqual([
            {
                sequenceNumber: 3,
                visibleElementIds: [
                    "actor",
                    "annotation_link_1",
                    "note",
                    "root",
                    "work",
                    "cycle",
                ],
                highlightedElementIds: [
                    "actor",
                    "annotation_link_1",
                    "note",
                    "root",
                    "work",
                    "cycle",
                ],
            },
        ]);
    });

    it("keeps group presentation separate from the replay steps", () => {
        const graph = story(
            actor("actor"),
            workObject("work"),
            activity("activity_1", "actor", "work", 1),
            group("group"),
        );

        expect(createReplayStory(graph).groupElementIds).toEqual(["group"]);
        expect(replayStepsOf(graph)[0].visibleElementIds).not.toContain(
            "group",
        );
    });

    it("stops at an actor until that actor's own numbered step", () => {
        const graph = story(
            actor("first-actor"),
            actor("second-actor"),
            workObject("work"),
            activity("first", "first-actor", "second-actor", 1),
            activity("second", "second-actor", "work", 2),
        );

        const steps = replayStepsOf(graph);

        expect(steps[0].visibleElementIds).toEqual([
            "first-actor",
            "first",
            "second-actor",
        ]);
        expect(steps[1].highlightedElementIds).toEqual([
            "second-actor",
            "second",
            "work",
        ]);
        expect(steps[1].visibleElementIds).toEqual([
            "first-actor",
            "first",
            "second-actor",
            "second",
            "work",
        ]);
    });

    it("includes the annotations of a terminal work object without changing the story graph", () => {
        const graph = story(
            actor("actor"),
            workObject("work"),
            annotation("note"),
            annotationLink("note-link", "work", "note"),
            activity("root", "actor", "work", 1),
        );
        const before = structuredClone(graph);

        expect(replayStepsOf(graph)[0]).toEqual({
            sequenceNumber: 1,
            visibleElementIds: ["actor", "root", "work", "note-link", "note"],
            highlightedElementIds: [
                "actor",
                "root",
                "work",
                "note-link",
                "note",
            ],
        });
        expect(graph).toEqual(before);
    });

    it("terminates a dangling activity while retaining its identifiable source", () => {
        const graph = story(
            actor("actor"),
            activity("root", "actor", "gone", 1),
        );

        expect(replayStepsOf(graph)[0]).toEqual({
            sequenceNumber: 1,
            visibleElementIds: ["actor", "root"],
            highlightedElementIds: ["actor", "root"],
        });
    });

    it("tells no sentence for an annotation link from an actor, even one whose record carries a number", () => {
        const graph = story(
            actor("actor"),
            connection(
                "note-link",
                ElementType.ANNOTATION_LINK,
                "actor",
                "note",
                1,
            ),
            annotation("note"),
        );

        expect(replayStepsOf(graph)).toEqual([]);
        expect(createReplayStory(graph).groupElementIds).toEqual([]);
    });

    // The grammar denies both connections, but a story document can hold them.
    it("continues a sentence only along activities, not along a connection into an actor", () => {
        const graph = story(
            actor("actor"),
            activity("root", "actor", "work", 1),
            workObject("work"),
            annotationLink("stray-link", "work", "receiver"),
            actor("receiver"),
        );

        expect(replayStepsOf(graph)).toEqual([
            {
                sequenceNumber: 1,
                visibleElementIds: ["actor", "root", "work"],
                highlightedElementIds: ["actor", "root", "work"],
            },
        ]);
    });

    it("counts an activity into an annotation as no annotation of its actor", () => {
        const graph = story(
            actor("actor"),
            activity("first", "actor", "work", 1),
            workObject("work"),
            activity("second", "actor", "note", 2),
            annotation("note"),
        );

        expect(replayStepsOf(graph)).toEqual([
            {
                sequenceNumber: 1,
                visibleElementIds: ["actor", "first", "work"],
                highlightedElementIds: ["actor", "first", "work"],
            },
            {
                sequenceNumber: 2,
                visibleElementIds: ["actor", "first", "work", "second", "note"],
                highlightedElementIds: ["actor", "second", "note"],
            },
        ]);
    });

    it("includes group annotations but ignores non-groups and unrelated connections", () => {
        const graph = story(
            workObject("work"),
            group("group"),
            annotation("note"),
            annotationLink("link-0", "group", "note"),
            annotationLink("link-1", "group", "work"),
            annotationLink("link-2", "group", "gone"),
        );

        expect(replayStepsOf(graph)).toEqual([]);
        expect(createReplayStory(graph).groupElementIds).toEqual([
            "group",
            "link-0",
            "note",
        ]);
    });

    it("reveals a worked story one replay step at a time, parallel activities in one step", () => {
        const graph = story(
            actor("alice"),
            actor("bob"),
            workObject("order"),
            workObject("invoice"),
            workObject("archive"),
            workObject("copy"),
            annotation("order-note"),
            annotationLink("order-note-link", "order", "order-note"),
            annotation("bob-note"),
            annotationLink("bob-note-link", "bob", "bob-note"),
            group("team"),
            annotation("team-note"),
            annotationLink("team-note-link", "team", "team-note"),
            activity("a1", "alice", "order", 1),
            activity("order-forward", "order", "bob"),
            activity("b1", "bob", "invoice", 1),
            activity("a2", "alice", "invoice", 2),
            activity("invoice-forward", "invoice", "archive"),
            activity("invoice-copy", "invoice", "copy"),
            activity("archive-return", "archive", "bob"),
            activity("b3", "bob", "order", 3),
        );
        const firstStep = [
            "alice",
            "a1",
            "order",
            "order-note-link",
            "order-note",
            "order-forward",
            "bob",
            "bob-note-link",
            "bob-note",
            "b1",
            "invoice",
            "invoice-forward",
            "archive",
            "archive-return",
            "invoice-copy",
            "copy",
        ];

        expect(replayStepsOf(graph)).toEqual([
            {
                sequenceNumber: 1,
                visibleElementIds: firstStep,
                highlightedElementIds: firstStep,
            },
            {
                sequenceNumber: 2,
                visibleElementIds: [...firstStep, "a2"],
                highlightedElementIds: [
                    "alice",
                    "a2",
                    "invoice",
                    "invoice-forward",
                    "archive",
                    "archive-return",
                    "bob",
                    "bob-note-link",
                    "bob-note",
                    "invoice-copy",
                    "copy",
                ],
            },
            {
                sequenceNumber: 3,
                visibleElementIds: [...firstStep, "a2", "b3"],
                highlightedElementIds: [
                    "bob",
                    "bob-note-link",
                    "bob-note",
                    "b3",
                    "order",
                    "order-note-link",
                    "order-note",
                    "order-forward",
                ],
            },
        ]);
        expect(createReplayStory(graph).groupElementIds).toEqual([
            "team",
            "team-note-link",
            "team-note",
        ]);
    });

    it("a chain of 20,000 activities is replayed without a RangeError", () => {
        const length = 20_000;
        const elements = [actor("actor")];
        for (let index = 0; index < length; index++) {
            elements.push(
                activity(
                    `activity_${index}`,
                    index === 0 ? "actor" : `work_${index - 1}`,
                    `work_${index}`,
                    index === 0 ? 1 : undefined,
                ),
                workObject(`work_${index}`),
            );
        }

        const [step] = replayStepsOf(story(...elements));

        expect(step.highlightedElementIds).toHaveLength(2 * length + 1);
        expect(step.highlightedElementIds.slice(0, 3)).toEqual([
            "actor",
            "activity_0",
            "work_0",
        ]);
        expect(step.highlightedElementIds.at(-1)).toBe("work_19999");
    });
});
