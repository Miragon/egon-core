import { describe, expect, it } from "vitest";

import {
    aFlatStory,
    aGroupChain,
    anIconSet,
    aNestedValue,
    aStoryDocument,
    aStoryGraphOf,
    aStoryWithoutSequenceNumbers,
    aStoryWithSentences,
} from "../largeStories";

/** Runs in the `domain` project (node), like the spec of `aStory`. */
describe("largeStories", () => {
    it("nests a value, each object the field a of the one before", () => {
        expect(aNestedValue(1)).toEqual({});
        expect(aNestedValue(3)).toEqual({ a: { a: {} } });
    });

    it("chains groups, each inside the one before", () => {
        expect(aGroupChain(2, "outermost-first")).toEqual([
            {
                id: "g0",
                type: "domainStory:group",
                name: "",
                x: 0,
                y: 0,
                width: 140,
                height: 140,
            },
            {
                id: "g1",
                type: "domainStory:group",
                name: "",
                x: 10,
                y: 10,
                width: 120,
                height: 120,
                parent: "g0",
            },
        ]);
    });

    it("lists a chain innermost first", () => {
        expect(
            aGroupChain(3, "innermost-first").map((group) => group.id),
        ).toEqual(["g2", "g1", "g0"]);
    });

    it("lays a flat story out on a grid of 100 columns", () => {
        const story = aFlatStory(102);

        expect(story.slice(0, 2)).toEqual([
            {
                id: "actor_0",
                type: "domainStory:actorPerson",
                name: "",
                x: 0,
                y: 0,
                width: 75,
                height: 75,
            },
            {
                id: "workObject_1",
                type: "domainStory:workObjectDocument",
                name: "",
                x: 150,
                y: 0,
                width: 75,
                height: 75,
            },
        ]);
        expect(story[100]).toMatchObject({ id: "actor_100", x: 0, y: 150 });
    });

    it("numbers each sentence after the one before", () => {
        expect(aStoryWithSentences(2)[5]).toEqual({
            id: "activity_1",
            type: "domainStory:activity",
            name: "",
            source: "actor_1",
            target: "workObject_1",
            number: 2,
            waypoints: [
                { x: 375, y: 37.5 },
                { x: 450, y: 37.5 },
            ],
        });
    });

    it("leaves the sequence numbers out where asked", () => {
        expect(aStoryWithoutSequenceNumbers(1)[2]).not.toHaveProperty("number");
    });

    it("gives every icon artwork of its own", () => {
        const { actors, workObjects } = anIconSet(12);

        expect(Object.keys(actors)).toHaveLength(12);
        expect(new Set(Object.values(actors)).size).toBe(12);
        expect(workObjects).toEqual({});
    });

    it("wraps elements in a story document", () => {
        const elements = aFlatStory(1);

        expect(aStoryDocument(elements, { actors: { a: "<svg/>" } })).toEqual({
            iconSet: { name: "", actors: { a: "<svg/>" }, workObjects: {} },
            domainStory: {
                title: "",
                description: "",
                version: "4.0.0",
                businessObjects: elements,
            },
        });
    });

    it("stacks each element in the group it lies in, in document order", () => {
        const graph = aStoryGraphOf([
            ...aGroupChain(2, "outermost-first"),
            ...aStoryWithSentences(1),
        ]);

        expect(graph.backgroundId).toBe("background");
        expect(
            graph.elements.map(({ id, containerId, stackIndex }) => [
                id,
                containerId,
                stackIndex,
            ]),
        ).toEqual([
            ["g0", "background", 0],
            ["g1", "g0", 0],
            ["actor_0", "background", 1],
            ["workObject_0", "background", 2],
            ["activity_0", "background", 3],
        ]);
        expect(graph.elements[4]).toMatchObject({
            sourceId: "actor_0",
            targetId: "workObject_0",
            sequenceNumber: 1,
        });
        expect(graph.elements[1]).toMatchObject({
            bounds: { x: 10, y: 10, width: 120, height: 120 },
        });
    });
});
