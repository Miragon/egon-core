import { describe, expect, it } from "vitest";

import type {
    StoryGraph,
    StoryGraphElement,
} from "../../../story/domain/storyGraph";
import { labeledElementsOf } from "../labeledElement";

function shape(
    id: string,
    type: string,
    label: string | undefined,
): StoryGraphElement {
    return {
        id,
        type,
        label,
        containerId: "root",
        stackIndex: 0,
        bounds: { x: 0, y: 0, width: 50, height: 50 },
    };
}

function connection(
    id: string,
    type: string,
    label: string | undefined,
): StoryGraphElement {
    return {
        id,
        type,
        label,
        containerId: "root",
        stackIndex: 0,
        sourceId: "actor_alice",
        targetId: "work_invoice",
    };
}

function graphOf(...elements: StoryGraphElement[]): StoryGraph {
    return { backgroundId: "root", elements };
}

describe("labeledElementsOf", () => {
    it("lists the activities and work objects in the order of the graph, each work object with its icon name", () => {
        const graph = graphOf(
            shape("actor_alice", "domainStory:actorPerson", "Alice"),
            shape("work_invoice", "domainStory:workObjectDocument", "invoice"),
            connection("activity_sends", "domainStory:activity", "sends"),
            shape("work_parcel", "domainStory:workObjectParcel", "parcel"),
            connection("activity_gets", "domainStory:activity", "gets"),
        );

        expect(labeledElementsOf(graph)).toStrictEqual([
            {
                id: "work_invoice",
                category: "workObject",
                label: "invoice",
                iconName: "Document",
            },
            { id: "activity_sends", category: "activity", label: "sends" },
            {
                id: "work_parcel",
                category: "workObject",
                label: "parcel",
                iconName: "Parcel",
            },
            { id: "activity_gets", category: "activity", label: "gets" },
        ]);
    });

    it("leaves out actors, annotations, annotation links and groups, even when they carry a label", () => {
        const graph = graphOf(
            shape("actor_alice", "domainStory:actorPerson", "Alice"),
            shape("annotation_note", "domainStory:textAnnotation", "a note"),
            connection("link_note", "domainStory:connection", "linked"),
            shape("group_team", "domainStory:group", "team"),
        );

        expect(labeledElementsOf(graph)).toStrictEqual([]);
    });

    it("copies a label verbatim, so an empty label stays empty and a missing one stays undefined", () => {
        const graph = graphOf(
            shape("work_invoice", "domainStory:workObjectDocument", ""),
            shape("work_receipt", "domainStory:workObjectDocument", undefined),
            connection("activity_sends", "domainStory:activity", ""),
            connection("activity_gets", "domainStory:activity", undefined),
        );

        const labeled = labeledElementsOf(graph);

        expect(labeled.map((element) => element.label)).toStrictEqual([
            "",
            undefined,
            "",
            undefined,
        ]);
        expect(labeled.every((element) => "label" in element)).toBe(true);
    });

    it("gives a work object without an icon suffix an empty icon name", () => {
        const graph = graphOf(
            shape("work_bare", "domainStory:workObject", "bare"),
        );

        expect(labeledElementsOf(graph)).toStrictEqual([
            {
                id: "work_bare",
                category: "workObject",
                label: "bare",
                iconName: "",
            },
        ]);
    });

    it("lists nothing for a graph without elements", () => {
        expect(labeledElementsOf(graphOf())).toStrictEqual([]);
    });
});
