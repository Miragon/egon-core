import { describe, expect, it } from "vitest";

import { usedIconsOf } from "../UsedIconList";
import type { StoryGraph, StoryGraphElement } from "../storyGraph";

function shape(id: string, type: string): StoryGraphElement {
    return {
        id,
        type,
        label: undefined,
        containerId: "root",
        stackIndex: 0,
        bounds: { x: 0, y: 0, width: 50, height: 50 },
    };
}

function connection(
    id: string,
    type: string,
    sourceId: string,
    targetId: string,
): StoryGraphElement {
    return {
        id,
        type,
        label: undefined,
        containerId: "root",
        stackIndex: 0,
        sourceId,
        targetId,
    };
}

function graphOf(...elements: StoryGraphElement[]): StoryGraph {
    return { backgroundId: "root", elements };
}

describe("usedIconsOf", () => {
    it("lists no icon for an empty domain story", () => {
        expect(usedIconsOf(graphOf())).toEqual({ actors: [], workObjects: [] });
    });

    it("names the icon of every actor and every work object", () => {
        const graph = graphOf(
            shape("shape_1", "domainStory:actorPerson"),
            shape("shape_2", "domainStory:workObjectDocument"),
        );

        expect(usedIconsOf(graph)).toEqual({
            actors: ["Person"],
            workObjects: ["Document"],
        });
    });

    it("keeps the order of the elements within each icon category", () => {
        const graph = graphOf(
            shape("shape_1", "domainStory:workObjectEmail"),
            shape("shape_2", "domainStory:actorSystem"),
            shape("shape_3", "domainStory:workObjectDocument"),
            shape("shape_4", "domainStory:actorPerson"),
        );

        expect(usedIconsOf(graph)).toEqual({
            actors: ["System", "Person"],
            workObjects: ["Email", "Document"],
        });
    });

    it("names an icon once for every element that uses it", () => {
        const graph = graphOf(
            shape("shape_1", "domainStory:actorPerson"),
            shape("shape_2", "domainStory:workObjectDocument"),
            shape("shape_3", "domainStory:actorPerson"),
            shape("shape_4", "domainStory:workObjectDocument"),
        );

        expect(usedIconsOf(graph)).toEqual({
            actors: ["Person", "Person"],
            workObjects: ["Document", "Document"],
        });
    });

    it("leaves out activities, annotations, annotation links and groups", () => {
        const graph = graphOf(
            shape("shape_1", "domainStory:actorPerson"),
            shape("shape_2", "domainStory:workObjectDocument"),
            shape("shape_3", "domainStory:textAnnotation"),
            shape("shape_4", "domainStory:group"),
            connection(
                "connection_1",
                "domainStory:activity",
                "shape_1",
                "shape_2",
            ),
            connection(
                "connection_2",
                "domainStory:connection",
                "shape_3",
                "shape_1",
            ),
        );

        expect(usedIconsOf(graph)).toEqual({
            actors: ["Person"],
            workObjects: ["Document"],
        });
    });
});
