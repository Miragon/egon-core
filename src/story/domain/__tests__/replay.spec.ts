import { describe, expect, it } from "vitest";

import type { ActivityCanvasObject, CanvasObject } from "../canvasObject";
import { ElementTypes } from "../elementTypes";
import { createReplayStory } from "../replay";
import { aStory } from "../../../__tests__/builders/aStory";

/**
 * Hand-built canvas objects remain for the malformed shapes the builder
 * refuses to produce: missing sources, dangling targets and stray attachers.
 */
function shape(id: string, type: string): CanvasObject {
    return {
        id,
        type,
        businessObject: { id, type, name: "" },
        outgoing: [],
    } as unknown as CanvasObject;
}

function activity(
    id: string,
    source: CanvasObject,
    target: CanvasObject,
    number?: number,
): ActivityCanvasObject {
    const edge = {
        id,
        type: ElementTypes.ACTIVITY,
        source,
        target,
        outgoing: [],
        businessObject: {
            id,
            type: ElementTypes.ACTIVITY,
            name: "",
            number,
        },
    } as unknown as ActivityCanvasObject;
    source.outgoing = [...(source.outgoing ?? []), edge];
    return edge;
}

describe("createReplayStory", () => {
    it("keeps work-object annotations while tolerating malformed downstream metadata", () => {
        const actor = shape("actor", ElementTypes.ACTOR + "Person");
        const receiver = shape("receiver", ElementTypes.ACTOR + "Person");
        const work = shape("work", ElementTypes.WORKOBJECT + "Document");
        const note = shape("note", ElementTypes.TEXTANNOTATION);
        const root = activity("root", actor, work, 1);
        const downstream = {
            ...activity("downstream", work, receiver),
            source: undefined,
        } as unknown as ActivityCanvasObject;
        const noteLink = {
            id: "note-link",
            type: ElementTypes.CONNECTION,
            target: note,
        } as unknown as ActivityCanvasObject;
        work.outgoing = [noteLink, downstream];
        work.attachers = [shape("", ElementTypes.TEXTANNOTATION)];

        const replay = createReplayStory([actor, root, work], []);
        expect(replay.steps[0].visibleElementIds).toEqual([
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
        expect(createReplayStory([], [])).toEqual({
            steps: [],
            groupElementIds: [],
        });

        const graph = aStory()
            .actor("actor")
            .workObject("work")
            .activity("actor", "work", { id: "unnumbered" })
            .activity("actor", "work", { id: "non-finite", number: Infinity })
            .activity("work", "actor", { id: "from-work", number: 1 })
            .buildGraph();

        expect(createReplayStory(graph.elements, []).steps).toEqual([]);
    });

    it("starts no replay step at an activity whose source is missing", () => {
        const actor = shape("actor", ElementTypes.ACTOR + "Person");
        const work = shape("work", ElementTypes.WORKOBJECT + "Document");
        const orphan = {
            ...activity("orphan", actor, work, 1),
            source: undefined,
        } as unknown as ActivityCanvasObject;

        expect(createReplayStory([actor, orphan, work], []).steps).toEqual([]);
    });

    it("sorts roots numerically, groups equal numbers, and accumulates", () => {
        const graph = aStory()
            .actor("actor")
            .workObject("work-a")
            .workObject("work-b")
            .activity("actor", "work-a", { id: "second", number: 9 })
            .activity("actor", "work-b", { id: "first-b", number: 1 })
            .activity("actor", "work-a", { id: "first-a", number: 1 })
            .buildGraph();

        const replay = createReplayStory(graph.elements, []);

        expect(replay.steps.map((step) => step.activityNumber)).toEqual([1, 9]);
        expect(replay.steps[0].highlightedElementIds).toEqual([
            "actor",
            "first-a",
            "work-a",
            "first-b",
            "work-b",
        ]);
        expect(replay.steps[1].visibleElementIds).toEqual(
            expect.arrayContaining(["first-a", "first-b", "second"]),
        );
    });

    it("tells parallel activities in the code-point order of their ids", () => {
        // A locale-aware order would put "activity_a" before "activity_B".
        const graph = aStory()
            .actor("actor")
            .workObject("work-a")
            .workObject("work-b")
            .activity("actor", "work-a", { id: "activity_a", number: 1 })
            .activity("actor", "work-b", { id: "activity_B", number: 1 })
            .buildGraph();

        const replay = createReplayStory(graph.elements, []);

        expect(replay.steps[0].highlightedElementIds).toEqual([
            "actor",
            "activity_B",
            "work-b",
            "activity_a",
            "work-a",
        ]);
    });

    it("traces downstream work objects, includes annotations, and terminates cycles", () => {
        const graph = aStory()
            .actor("actor")
            .workObject("work")
            .annotation("note", { annotates: "actor" })
            .activity("actor", "work", { id: "root", number: 3 })
            .activity("work", "work", { id: "cycle" })
            .buildGraph();

        const replay = createReplayStory(graph.elements, []);

        expect(replay.steps).toHaveLength(1);
        expect(replay.steps[0].visibleElementIds).toEqual(
            expect.arrayContaining([
                "actor",
                "root",
                "work",
                "cycle",
                "annotation_link_1",
                "note",
            ]),
        );
    });

    it("keeps group presentation separate from story steps", () => {
        const graph = aStory()
            .actor("actor")
            .workObject("work")
            .activity("actor", "work", { number: 1 })
            .group([], { id: "group" })
            .buildGraph();

        const replay = createReplayStory(graph.elements, graph.groups);

        expect(replay.groupElementIds).toEqual(["group"]);
        expect(replay.steps[0].visibleElementIds).not.toContain("group");
    });

    it("stops at an actor until that actor's own numbered step", () => {
        const graph = aStory()
            .actor("first-actor")
            .actor("second-actor")
            .workObject("work")
            .activity("first-actor", "second-actor", { id: "first", number: 1 })
            .activity("second-actor", "work", { id: "second", number: 2 })
            .buildGraph();

        const replay = createReplayStory(graph.elements, []);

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

    it("includes attached annotations on terminal work objects without mutating them", () => {
        const actor = shape("actor", ElementTypes.ACTOR + "Person");
        const work = shape("work", ElementTypes.WORKOBJECT + "Document");
        const note = shape("note", ElementTypes.TEXTANNOTATION);
        work.outgoing = undefined;
        work.attachers = [note];
        const root = activity("root", actor, work, 1);
        const elements = [actor, work, note, root];
        const before = structuredClone(elements);

        expect(createReplayStory(elements, []).steps[0]).toEqual({
            activityNumber: 1,
            visibleElementIds: ["actor", "root", "work", "note"],
            highlightedElementIds: ["actor", "root", "work", "note"],
        });
        expect(elements).toEqual(before);
    });

    it("terminates a dangling activity while retaining its identifiable source", () => {
        const actor = shape("actor", ElementTypes.ACTOR + "Person");
        const work = shape("work", ElementTypes.WORKOBJECT + "Document");
        const root = activity("root", actor, work, 1);
        const dangling = {
            ...root,
            target: undefined,
        } as unknown as ActivityCanvasObject;

        expect(createReplayStory([actor, dangling], []).steps[0]).toEqual({
            activityNumber: 1,
            visibleElementIds: ["actor", "root"],
            highlightedElementIds: ["actor", "root"],
        });
    });

    it("tells no sentence for an annotation link from an actor, even one whose record carries a number", () => {
        const actor = shape("actor", ElementTypes.ACTOR + "Person");
        const note = shape("note", ElementTypes.TEXTANNOTATION);
        const noteLink = {
            id: "note-link",
            type: ElementTypes.CONNECTION,
            source: actor,
            target: note,
            businessObject: {
                id: "note-link",
                type: ElementTypes.CONNECTION,
                number: 1,
            },
        } as unknown as ActivityCanvasObject;
        actor.outgoing = [noteLink];

        expect(createReplayStory([actor, noteLink, note], [])).toEqual({
            steps: [],
            groupElementIds: [],
        });
    });

    // The grammar denies both connections, but a story document can hold them.
    it("continues a sentence only along activities, not along a connection into an actor", () => {
        const actor = shape("actor", ElementTypes.ACTOR + "Person");
        const receiver = shape("receiver", ElementTypes.ACTOR + "Person");
        const work = shape("work", ElementTypes.WORKOBJECT + "Document");
        const root = activity("root", actor, work, 1);
        work.outgoing = [
            {
                id: "stray-link",
                type: ElementTypes.CONNECTION,
                target: receiver,
            } as unknown as ActivityCanvasObject,
        ];

        expect(
            createReplayStory([actor, root, work, receiver], []).steps,
        ).toEqual([
            {
                activityNumber: 1,
                visibleElementIds: ["actor", "root", "work"],
                highlightedElementIds: ["actor", "root", "work"],
            },
        ]);
    });

    it("counts an activity into an annotation as no annotation of its actor", () => {
        const actor = shape("actor", ElementTypes.ACTOR + "Person");
        const work = shape("work", ElementTypes.WORKOBJECT + "Document");
        const note = shape("note", ElementTypes.TEXTANNOTATION);
        const first = activity("first", actor, work, 1);
        const second = activity("second", actor, note, 2);

        expect(
            createReplayStory([actor, first, work, second, note], []).steps,
        ).toEqual([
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
        const group = shape("group", ElementTypes.GROUP);
        const note = shape("note", ElementTypes.TEXTANNOTATION);
        const work = shape("work", ElementTypes.WORKOBJECT + "Document");
        group.outgoing = [note, work, undefined].map(
            (target, index) =>
                ({
                    id: `link-${index}`,
                    type: ElementTypes.CONNECTION,
                    source: group,
                    target,
                }) as unknown as ActivityCanvasObject,
        );

        expect(createReplayStory([], [work, group])).toEqual({
            steps: [],
            groupElementIds: ["group", "link-0", "note"],
        });
    });
});
