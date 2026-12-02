import { describe, expect, it } from "vitest";

import { aStory } from "../aStory";
import type { ActivityCanvasObject } from "../../../story/domain/canvasObject";
import { PointInTime } from "../../../story/domain/scope";

/**
 * Runs in the `domain` project (node), which proves the builder is usable in
 * every tier: it imports nothing but domain files.
 */
describe("aStory", () => {
    describe("element records", () => {
        it("builds an actor with the default icon, size and first grid slot", () => {
            expect(aStory().actor("alice").build()).toEqual([
                {
                    id: "alice",
                    type: "domainStory:actorPerson",
                    name: "",
                    x: 100,
                    y: 100,
                    width: 75,
                    height: 75,
                },
            ]);
        });

        it("builds a work object with the default icon in the next grid slot", () => {
            expect(
                aStory().actor("alice").workObject("invoice").build()[1],
            ).toEqual({
                id: "invoice",
                type: "domainStory:workObjectDocument",
                name: "",
                x: 300,
                y: 100,
                width: 75,
                height: 75,
            });
        });

        it("takes the label, icon, position, size and color of an actor or work object", () => {
            expect(
                aStory()
                    .actor("alice", {
                        label: "Alice",
                        icon: "Group",
                        at: { x: -20, y: 40 },
                        size: { width: 60, height: 50 },
                        color: "#123456",
                    })
                    .build(),
            ).toEqual([
                {
                    id: "alice",
                    type: "domainStory:actorGroup",
                    name: "Alice",
                    x: -20,
                    y: 40,
                    width: 60,
                    height: 50,
                    pickedColor: "#123456",
                },
            ]);
        });

        it("builds a numbered activity with waypoints docked on the facing borders", () => {
            const [, , activity] = aStory()
                .actor("alice")
                .workObject("invoice")
                .activity("alice", "invoice", { label: "sends", number: 1 })
                .build();

            expect(activity).toEqual({
                id: "activity_1",
                type: "domainStory:activity",
                name: "sends",
                source: "alice",
                target: "invoice",
                number: 1,
                waypoints: [
                    { x: 175, y: 137.5, original: { x: 175, y: 137.5 } },
                    { x: 300, y: 137.5, original: { x: 300, y: 137.5 } },
                ],
            });
        });

        it("docks on the top and bottom borders when the target lies below", () => {
            const [, , activity] = aStory()
                .actor("alice")
                .workObject("invoice", { at: { x: 100, y: 300 } })
                .activity("invoice", "alice")
                .build();

            expect(
                (activity as unknown as ActivityCanvasObject).waypoints,
            ).toEqual([
                { x: 137.5, y: 300, original: { x: 137.5, y: 300 } },
                { x: 137.5, y: 175, original: { x: 137.5, y: 175 } },
            ]);
        });

        it("leaves an activity without a sequence number unnumbered and gives the next activity the next id", () => {
            const records = aStory()
                .actor("alice")
                .workObject("invoice")
                .activity("alice", "invoice", { number: 1 })
                .activity("invoice", "alice")
                .build();

            expect(records[3]).not.toHaveProperty("number");
            expect(records[3].id).toBe("activity_2");
        });

        it("keeps an explicit activity id, a null sequence number and the parallel-activities allowance", () => {
            const [, activity] = aStory()
                .actor("alice")
                .activity("alice", "alice", {
                    id: "loop",
                    number: null,
                    multipleNumberAllowed: true,
                })
                .build();

            expect(activity).toMatchObject({
                id: "loop",
                number: null,
                multipleNumberAllowed: true,
            });
        });

        it("rejects an activity whose source or target was never added", () => {
            const story = aStory().actor("alice");

            expect(() => story.activity("alice", "nobody")).toThrow(
                new Error('No element "nobody" in the story'),
            );
            expect(() => story.activity("nobody", "alice")).toThrow(
                new Error('No element "nobody" in the story'),
            );
        });

        it("draws a group around its members and records it as their group", () => {
            const records = aStory()
                .actor("alice")
                .workObject("invoice")
                .group(["alice", "invoice"], { label: "Billing" })
                .build();

            expect(records[2]).toEqual({
                id: "group_1",
                type: "domainStory:group",
                name: "Billing",
                x: 60,
                y: 60,
                width: 355,
                height: 155,
            });
            expect(records[0]).toMatchObject({ parent: "group_1" });
            expect(records[1]).toMatchObject({ parent: "group_1" });
        });

        it("gives a group without members the default size in the next grid slot", () => {
            expect(
                aStory()
                    .actor("alice")
                    .group([], { id: "empty", color: "#ff0000" })
                    .build()[1],
            ).toEqual({
                id: "empty",
                type: "domainStory:group",
                name: "",
                x: 300,
                y: 100,
                width: 300,
                height: 200,
                pickedColor: "#ff0000",
            });
        });

        it("nests a group inside another group", () => {
            const records = aStory()
                .actor("alice")
                .group(["alice"], { id: "inner" })
                .group(["inner"], { id: "outer" })
                .build();

            expect(records[1]).toMatchObject({ id: "inner", parent: "outer" });
            expect(records[2]).toMatchObject({
                x: 20,
                y: 20,
                width: 235,
                height: 235,
            });
        });

        it("takes an explicit position and size for a group instead of enclosing its members", () => {
            expect(
                aStory()
                    .actor("alice")
                    .group(["alice"], {
                        at: { x: -160, y: -100 },
                        size: { width: 700, height: 350 },
                    })
                    .build()[1],
            ).toEqual({
                id: "group_1",
                type: "domainStory:group",
                name: "",
                x: -160,
                y: -100,
                width: 700,
                height: 350,
            });
        });

        it("rejects a group member that was never added", () => {
            expect(() => aStory().group(["nobody"])).toThrow(
                new Error('No element "nobody" in the story'),
            );
        });

        it("builds an annotation with its default size and a link from the annotated element", () => {
            const records = aStory()
                .actor("alice")
                .annotation("note", {
                    text: "only on Mondays",
                    annotates: "alice",
                })
                .build();

            expect(records.slice(1)).toEqual([
                {
                    id: "note",
                    type: "domainStory:textAnnotation",
                    name: "",
                    text: "only on Mondays",
                    x: 300,
                    y: 100,
                    width: 100,
                    height: 30,
                },
                {
                    id: "annotation_link_1",
                    type: "domainStory:connection",
                    name: "",
                    source: "alice",
                    target: "note",
                    waypoints: [
                        { x: 175, y: 137.5, original: { x: 175, y: 137.5 } },
                        { x: 300, y: 115, original: { x: 300, y: 115 } },
                    ],
                },
            ]);
        });

        it("builds an annotation without a link when it annotates nothing", () => {
            expect(aStory().annotation("note").build()).toEqual([
                {
                    id: "note",
                    type: "domainStory:textAnnotation",
                    name: "",
                    text: "",
                    x: 100,
                    y: 100,
                    width: 100,
                    height: 30,
                },
            ]);
        });

        it("returns fresh records on every build", () => {
            const story = aStory().actor("alice");
            const first = story.build();

            first[0].name = "changed";

            expect(story.build()[0].name).toBe("");
        });
    });

    describe("story document", () => {
        it("wraps the records and metadata in an EGN v4 story document", () => {
            const document = aStory()
                .titled("Billing")
                .described("How an invoice is paid")
                .scoped({ pointInTime: PointInTime.TO_BE })
                .actor("alice")
                .toDocument({
                    name: "office",
                    actors: { Person: "<svg/>" },
                    workObjects: {},
                });

            expect(document).toEqual({
                iconSet: {
                    name: "office",
                    actors: { Person: "<svg/>" },
                    workObjects: {},
                },
                domainStory: {
                    title: "Billing",
                    description: "How an invoice is paid",
                    version: "4.0.0",
                    scope: { pointInTime: "to-be" },
                    businessObjects: aStory().actor("alice").build(),
                },
            });
        });

        it("fills an icon set that names no categories with empty ones", () => {
            const document = aStory().toDocument({});

            expect(document).toEqual({
                iconSet: { name: "", actors: {}, workObjects: {} },
                domainStory: {
                    title: "",
                    description: "",
                    version: "4.0.0",
                    businessObjects: [],
                },
            });
        });
    });

    describe("element graph", () => {
        it("links every connection to its source and target", () => {
            const graph = aStory()
                .actor("alice")
                .workObject("invoice")
                .activity("alice", "invoice", { number: 1 })
                .annotation("note", { annotates: "invoice" })
                .buildGraph();

            const alice = graph.element("alice");
            const invoice = graph.element("invoice");
            const activity = graph.element(
                "activity_1",
            ) as ActivityCanvasObject;

            expect(activity.source).toBe(alice);
            expect(activity.target).toBe(invoice);
            expect(activity.businessObject.number).toBe(1);
            expect(alice.outgoing).toEqual([activity]);
            expect(invoice.incoming).toEqual([activity]);
            expect(invoice.outgoing?.map((link) => link.id)).toEqual([
                "annotation_link_1",
            ]);
            expect(graph.elements.map((element) => element.id)).toEqual([
                "alice",
                "invoice",
                "activity_1",
                "note",
                "annotation_link_1",
            ]);
        });

        it("lists groups apart and links members to their group", () => {
            const graph = aStory()
                .actor("alice")
                .group(["alice"], { id: "team" })
                .buildGraph();

            expect(graph.groups.map((group) => group.id)).toEqual(["team"]);
            expect(graph.element("alice").parent).toBe(graph.element("team"));
        });

        it("rejects an id that is not in the graph", () => {
            expect(() => aStory().buildGraph().element("nobody")).toThrow(
                new Error('No element "nobody" in the story'),
            );
        });
    });
});
