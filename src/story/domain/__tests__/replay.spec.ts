import { describe, expect, it } from "vitest";

import { ElementTypes } from "../elementTypes";
import { createReplayStory } from "../replay";
import type { StoryGraph, StoryGraphElement } from "../storyGraph";

const BACKGROUND = "__implicitroot_1";
const ACTOR = `${ElementTypes.ACTOR}Person`;
const WORK_OBJECT = `${ElementTypes.WORKOBJECT}Document`;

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
    return shape(id, ElementTypes.TEXTANNOTATION);
}

function group(id: string): StoryGraphElement {
    return shape(id, ElementTypes.GROUP);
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
        ElementTypes.ACTIVITY,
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
    return connection(id, ElementTypes.CONNECTION, sourceId, targetId);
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

        expect(createReplayStory(graph).steps[0].visibleElementIds).toEqual([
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
        expect(createReplayStory(story())).toEqual({
            steps: [],
            groupElementIds: [],
        });

        const graph = story(
            actor("actor"),
            workObject("work"),
            activity("unnumbered", "actor", "work"),
            activity("no-number", "actor", "work", null),
            activity("non-finite", "actor", "work", Infinity),
            activity("from-work", "work", "actor", 1),
        );

        expect(createReplayStory(graph).steps).toEqual([]);
    });

    it("starts no replay step at an activity whose source is missing", () => {
        const graph = story(
            activity("orphan", "gone", "work", 1),
            workObject("work"),
        );

        expect(createReplayStory(graph).steps).toEqual([]);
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

        const replay = createReplayStory(graph);

        expect(replay.steps.map((step) => step.activityNumber)).toEqual([
            1, 9, 10,
        ]);
        expect(replay.steps[0].highlightedElementIds).toEqual([
            "actor",
            "first-a",
            "work-a",
            "first-b",
            "work-b",
        ]);
        expect(replay.steps[1].visibleElementIds).toEqual([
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

        expect(createReplayStory(graph).steps[0].highlightedElementIds).toEqual(
            ["actor", "activity_B", "work-b", "activity_a", "work-a"],
        );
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

        const replay = createReplayStory(graph);

        expect(replay.steps).toEqual([
            {
                activityNumber: 3,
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

    it("keeps group presentation separate from story steps", () => {
        const graph = story(
            actor("actor"),
            workObject("work"),
            activity("activity_1", "actor", "work", 1),
            group("group"),
        );

        const replay = createReplayStory(graph);

        expect(replay.groupElementIds).toEqual(["group"]);
        expect(replay.steps[0].visibleElementIds).not.toContain("group");
    });

    it("stops at an actor until that actor's own numbered step", () => {
        const graph = story(
            actor("first-actor"),
            actor("second-actor"),
            workObject("work"),
            activity("first", "first-actor", "second-actor", 1),
            activity("second", "second-actor", "work", 2),
        );

        const replay = createReplayStory(graph);

        expect(replay.steps[0].visibleElementIds).toEqual([
            "first-actor",
            "first",
            "second-actor",
        ]);
        expect(replay.steps[1].highlightedElementIds).toEqual([
            "second-actor",
            "second",
            "work",
        ]);
        expect(replay.steps[1].visibleElementIds).toEqual([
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

        expect(createReplayStory(graph).steps[0]).toEqual({
            activityNumber: 1,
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

        expect(createReplayStory(graph).steps[0]).toEqual({
            activityNumber: 1,
            visibleElementIds: ["actor", "root"],
            highlightedElementIds: ["actor", "root"],
        });
    });

    it("tells no sentence for an annotation link from an actor, even one whose record carries a number", () => {
        const graph = story(
            actor("actor"),
            connection(
                "note-link",
                ElementTypes.CONNECTION,
                "actor",
                "note",
                1,
            ),
            annotation("note"),
        );

        expect(createReplayStory(graph)).toEqual({
            steps: [],
            groupElementIds: [],
        });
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

        expect(createReplayStory(graph).steps).toEqual([
            {
                activityNumber: 1,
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

        expect(createReplayStory(graph).steps).toEqual([
            {
                activityNumber: 1,
                visibleElementIds: ["actor", "first", "work"],
                highlightedElementIds: ["actor", "first", "work"],
            },
            {
                activityNumber: 2,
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

        expect(createReplayStory(graph)).toEqual({
            steps: [],
            groupElementIds: ["group", "link-0", "note"],
        });
    });
});
