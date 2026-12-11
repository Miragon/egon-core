import { describe, expect, it } from "vitest";

import { ElementRegistryService } from "../ElementRegistryService";
import type { ElementRegistryPort } from "../../domain/ports/ElementRegistryPort";
import type {
    ActivityCanvasObject,
    CanvasObject,
} from "../../../story/domain/canvasObject";
import { aStory } from "../../../__tests__/builders/aStory";
import type { ElementGraph } from "../../../__tests__/builders/elementGraph";

/**
 * Unit tier: the service only reads the element registry port, so linked
 * element records stand in for the canvas (ADR TST-2, TST-5).
 */
function serviceOver(graph: ElementGraph): ElementRegistryService {
    const port: ElementRegistryPort = {
        getAll: () => [...graph.elements],
        find: (predicate) => graph.elements.find(predicate),
    };
    return new ElementRegistryService(port);
}

describe("ElementRegistryService", () => {
    describe("sequencedActivities", () => {
        it("lists every activity with the type of its source and its recorded sequence number and allowance", () => {
            const graph = aStory()
                .actor("actor_alice")
                .workObject("work_invoice", { icon: "Document" })
                .workObject("work_receipt", { icon: "Document" })
                .activity("actor_alice", "work_invoice", {
                    id: "activity_sends",
                    number: 3,
                    multipleNumberAllowed: true,
                })
                .activity("work_invoice", "work_receipt", {
                    id: "activity_becomes",
                    number: null,
                    multipleNumberAllowed: false,
                })
                .annotation("annotation_note", { annotates: "actor_alice" })
                .group(["actor_alice"], { id: "group_team" })
                .buildGraph();

            expect(serviceOver(graph).sequencedActivities()).toEqual([
                {
                    id: "activity_sends",
                    sourceType: "domainStory:actorPerson",
                    sequenceNumber: 3,
                    allowsParallelActivities: true,
                },
                {
                    id: "activity_becomes",
                    sourceType: "domainStory:workObjectDocument",
                    sequenceNumber: null,
                    allowsParallelActivities: false,
                },
            ]);
        });

        it("copies the recorded values verbatim, a missing field and an invalid sequence number included", () => {
            const graph = aStory()
                .actor("actor_alice")
                .workObject("work_invoice")
                .activity("actor_alice", "work_invoice", { id: "activity_a" })
                .activity("actor_alice", "work_invoice", {
                    id: "activity_b",
                    number: 0,
                })
                .activity("actor_alice", "work_invoice", {
                    id: "activity_c",
                    number: 10000,
                })
                .buildGraph();

            const snapshot = serviceOver(graph).sequencedActivities();

            expect(snapshot.map((activity) => activity.sequenceNumber)).toEqual(
                [undefined, 0, 10000],
            );
            expect("sequenceNumber" in snapshot[0]).toBe(true);
            expect(snapshot[0].allowsParallelActivities).toBeUndefined();
        });

        it("gives no source type for an activity whose source is not in the story", () => {
            const graph = aStory()
                .actor("actor_alice")
                .workObject("work_invoice")
                .activity("actor_alice", "work_invoice", {
                    id: "activity_sends",
                    number: 1,
                })
                .buildGraph();
            const activity = graph.element(
                "activity_sends",
            ) as ActivityCanvasObject;
            (activity as { source?: CanvasObject }).source = undefined;

            expect(serviceOver(graph).sequencedActivities()).toEqual([
                {
                    id: "activity_sends",
                    sourceType: undefined,
                    sequenceNumber: 1,
                    allowsParallelActivities: undefined,
                },
            ]);
        });
    });

    describe("labeledElements", () => {
        it("lists the activities and work objects in registry order, each work object with its icon name", () => {
            const graph = aStory()
                .actor("actor_alice", { label: "Alice" })
                .workObject("work_invoice", {
                    icon: "Document",
                    label: "invoice",
                })
                .activity("actor_alice", "work_invoice", {
                    id: "activity_sends",
                    label: "sends",
                })
                .workObject("work_parcel", { icon: "Parcel", label: "parcel" })
                .annotation("annotation_note", {
                    text: "a note",
                    annotates: "actor_alice",
                })
                .group(["actor_alice"], { id: "group_team", label: "team" })
                .buildGraph();

            expect(serviceOver(graph).labeledElements()).toEqual([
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
            ]);
        });

        it("copies a label verbatim, so an empty label stays empty and a missing one stays undefined", () => {
            const graph = aStory()
                .actor("actor_alice")
                .workObject("work_invoice")
                .workObject("work_receipt")
                .activity("actor_alice", "work_invoice", {
                    id: "activity_sends",
                })
                .buildGraph();
            delete (
                graph.element("work_receipt").businessObject as {
                    name?: string;
                }
            ).name;
            delete (
                graph.element("activity_sends").businessObject as {
                    name?: string;
                }
            ).name;

            const snapshot = serviceOver(graph).labeledElements();

            expect(snapshot.map((element) => element.label)).toEqual([
                "",
                undefined,
                undefined,
            ]);
            expect(snapshot.every((element) => "label" in element)).toBe(true);
        });
    });
});
