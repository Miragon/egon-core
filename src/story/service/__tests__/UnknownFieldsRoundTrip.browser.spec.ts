import { afterEach, describe, expect, it } from "vitest";
import type CommandStack from "diagram-js/lib/command/CommandStack";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type Canvas from "diagram-js/lib/core/Canvas";
import type CopyPaste from "diagram-js/lib/features/copy-paste/CopyPaste";
import type Dragging from "diagram-js/lib/features/dragging/Dragging";
import type { Shape } from "diagram-js/lib/model/Types";

import {
    createTestDiagram,
    type TestDiagram,
} from "../../../__tests__/helpers/createTestDiagram";
import { importFixture } from "../../../__tests__/helpers/importFixture";
import { canvasEvent } from "../../../__tests__/helpers/canvasEvent";
import { aStory } from "../../../__tests__/builders/aStory";
import type { DomainStoryDocument } from "../../domain/DomainStoryDocument";
import { PointInTime } from "../../domain/scope";
import type { DomainStoryElementFactory } from "../../../modeler/infrastructure/element-factory/DomainStoryElementFactory";
import type { DomainStoryModeling } from "../../../modeler/infrastructure/modeling/DomainStoryModeling";
import type { DomainStoryReplace } from "../../../modeler/infrastructure/replace/DomainStoryReplace";

/**
 * A story document keeps its unknown fields on every level from import to
 * export, through the edits a user and a host make (ADR DOC-4).
 *
 * Browser tier (ADR TST-2): `client.import` reaches `canvas.addShape`, and
 * the edits run diagram-js commands.
 */

const ICONS = importFixture<any>("egn_export_version_4_0_0.json").iconSet;

/** Alice writes an invoice, with an unknown field on every level. */
function storyWithUnknownFields(): any {
    const document: any = aStory()
        .titled("Invoicing")
        .scoped({ pointInTime: PointInTime.TO_BE })
        .actor("alice", { label: "Alice", at: { x: 100, y: 100 } })
        .workObject("invoice", { label: "Invoice", at: { x: 400, y: 100 } })
        .activity("alice", "invoice", { label: "writes", number: 1 })
        .toDocument(ICONS);
    document["x-vendor-envelope"] = "kept";
    document.iconSet["x-vendor-icons"] = { license: "CC-BY" };
    document.domainStory["x-vendor-story"] = ["kept", 1];
    document.domainStory.scope["x-vendor-scope"] = "kept";
    const [alice, , writes] = document.domainStory.businessObjects;
    alice["x-vendor-element"] = { ref: "A-17" };
    writes.waypoints[0].curve = "smooth";
    writes.waypoints[1].original = {
        ...writes.waypoints[1],
        snapped: true,
    };
    return document;
}

/** The one exported element with `id`. */
function exported(document: any, id: string): any {
    const found = document.domainStory.businessObjects.find(
        (element: any) => element.id === id,
    );
    if (!found) throw new Error(`the export carries no element ${id}`);
    return found;
}

/** Asserts every unknown field of {@link storyWithUnknownFields}. */
function expectEveryUnknownField(document: any): void {
    expect(document["x-vendor-envelope"]).toBe("kept");
    expect(document.iconSet["x-vendor-icons"]).toEqual({ license: "CC-BY" });
    expect(document.domainStory["x-vendor-story"]).toEqual(["kept", 1]);
    expect(document.domainStory.scope).toEqual({
        pointInTime: "to-be",
        "x-vendor-scope": "kept",
    });
    expect(exported(document, "alice")["x-vendor-element"]).toEqual({
        ref: "A-17",
    });
    const waypoints = exported(document, "activity_1").waypoints;
    expect(waypoints[0].curve).toBe("smooth");
    expect(waypoints[1].original.snapped).toBe(true);
}

describe("unknown fields round trip (browser)", () => {
    let diagram: TestDiagram | undefined;

    afterEach(() => {
        diagram?.cleanup();
        diagram = undefined;
    });

    async function importStory(document: unknown): Promise<TestDiagram> {
        diagram = await createTestDiagram();
        diagram.client.import(document as DomainStoryDocument);
        return diagram;
    }

    function addActor(booted: TestDiagram): Shape {
        const shape = booted.services
            .get<DomainStoryElementFactory>("elementFactory")
            .create("shape", {
                type: "domainStory:actorPerson",
                name: "Bob",
            } as Partial<Shape>);
        return booted.services
            .get<DomainStoryModeling>("modeling")
            .createShape(
                shape,
                { x: 250, y: 400 },
                booted.services
                    .get<Canvas>("canvas")
                    .getRootElement() as unknown as Shape,
            );
    }

    function element(booted: TestDiagram, id: string): Shape {
        return booted.services
            .get<ElementRegistry>("elementRegistry")
            .get(id) as Shape;
    }

    function undo(booted: TestDiagram): void {
        booted.services.get<CommandStack>("commandStack").undo();
    }

    it("writes back the unknown fields of every level", async () => {
        const booted = await importStory(storyWithUnknownFields());

        expectEveryUnknownField(booted.client.export());
    });

    it("writes the unknown fields after the known fields of their level", async () => {
        const booted = await importStory(storyWithUnknownFields());

        const document = booted.client.export() as any;

        expect(Object.keys(document)).toEqual([
            "iconSet",
            "domainStory",
            "x-vendor-envelope",
        ]);
        expect(Object.keys(document.domainStory)).toEqual([
            "businessObjects",
            "title",
            "description",
            "version",
            "scope",
            "x-vendor-story",
        ]);
    });

    it("keeps them through an unrelated edit and its undo", async () => {
        const booted = await importStory(storyWithUnknownFields());

        addActor(booted);
        expectEveryUnknownField(booted.client.export());

        undo(booted);
        expectEveryUnknownField(booted.client.export());
    });

    it("keeps them when the user edits the element that carries them", async () => {
        const booted = await importStory(storyWithUnknownFields());

        booted.services
            .get<DomainStoryModeling>("modeling")
            .moveShape(element(booted, "alice"), { x: 0, y: 40 });

        expect(
            exported(booted.client.export(), "alice")["x-vendor-element"],
        ).toEqual({ ref: "A-17" });
    });

    it("keeps a waypoint's unknown fields while the connection moves as a whole", async () => {
        const booted = await importStory(storyWithUnknownFields());

        booted.services
            .get<DomainStoryModeling>("modeling")
            .moveElements(
                [
                    element(booted, "alice"),
                    element(booted, "invoice"),
                    element(booted, "activity_1"),
                ],
                { x: 30, y: 30 },
            );

        const waypoints = exported(
            booted.client.export(),
            "activity_1",
        ).waypoints;
        expect(waypoints[0].curve).toBe("smooth");
        expect(waypoints[1].original.snapped).toBe(true);
    });

    it("keeps a waypoint's field order while diagram-js moves it in place, and after its undo", async () => {
        const document = storyWithUnknownFields();
        const writes = document.domainStory.businessObjects[2];
        const [start, end] = writes.waypoints;
        writes.waypoints = [
            { curve: "smooth", y: start.y, x: start.x },
            {
                y: end.y,
                original: { snapped: true, y: end.y, x: end.x },
                x: end.x,
            },
        ];
        const booted = await importStory(document);

        booted.services
            .get<DomainStoryModeling>("modeling")
            .moveElements(
                [
                    element(booted, "alice"),
                    element(booted, "invoice"),
                    element(booted, "activity_1"),
                ],
                { x: 30, y: 40 },
            );

        const moved = exported(booted.client.export(), "activity_1").waypoints;
        expect(moved).toEqual([
            { curve: "smooth", y: start.y + 40, x: start.x + 30 },
            {
                y: end.y + 40,
                original: { snapped: true, y: end.y + 40, x: end.x + 30 },
                x: end.x + 30,
            },
        ]);
        expect(Object.keys(moved[0])).toEqual(["curve", "y", "x"]);
        expect(Object.keys(moved[1])).toEqual(["y", "original", "x"]);
        expect(Object.keys(moved[1].original)).toEqual(["snapped", "y", "x"]);

        undo(booted);
        const restored = exported(
            booted.client.export(),
            "activity_1",
        ).waypoints;
        expect(Object.keys(restored[0])).toEqual(["curve", "y", "x"]);
        expect(Object.keys(restored[1])).toEqual(["y", "original", "x"]);
    });

    it("drops a waypoint's unknown fields with the route a layout replaces, and undo brings them back", async () => {
        const booted = await importStory(storyWithUnknownFields());

        booted.services
            .get<DomainStoryModeling>("modeling")
            .moveShape(element(booted, "invoice"), { x: 0, y: 200 });

        const rerouted = exported(booted.client.export(), "activity_1");
        // A laid-out point carries only what the editor knows, nothing
        // diagram-js keeps at runtime.
        for (const point of rerouted.waypoints) {
            expect(
                Object.keys(point).filter(
                    (name) => !["original", "x", "y"].includes(name),
                ),
            ).toEqual([]);
            if (point.original) {
                expect(Object.keys(point.original).sort()).toEqual(["x", "y"]);
            }
        }

        undo(booted);
        expectEveryUnknownField(booted.client.export());
    });

    it("keeps a waypoint's unknown fields when the activity's direction is reversed, and after its undo", async () => {
        const booted = await importStory(storyWithUnknownFields());
        const activity = element(booted, "activity_1");

        booted.services
            .get<CommandStack>("commandStack")
            .execute("activity.directionChange", {
                businessObject: activity.businessObject,
                element: activity,
            });

        const reversed = exported(
            booted.client.export(),
            "activity_1",
        ).waypoints;
        expect(reversed[0].original.snapped).toBe(true);
        expect(reversed[1].curve).toBe("smooth");

        undo(booted);
        expectEveryUnknownField(booted.client.export());
    });

    it("keeps an element's unknown fields when its icon changes, and after its undo", async () => {
        const booted = await importStory(storyWithUnknownFields());

        const replaced = booted.services
            .get<DomainStoryReplace>("domainStoryReplace")
            .replaceElement(element(booted, "alice"), {
                type: "domainStory:actorSystem",
            } as Partial<Shape>);

        const record = exported(booted.client.export(), replaced.id);
        expect(record.type).toBe("domainStory:actorSystem");
        expect(record["x-vendor-element"]).toEqual({ ref: "A-17" });

        undo(booted);
        expectEveryUnknownField(booted.client.export());
    });

    it("keeps the unknown icon set fields through every icon set edit", async () => {
        const booted = await importStory(storyWithUnknownFields());
        const svg = ICONS.actors.Person as string;

        booted.client.addIcon("actor", "Robot", svg);
        booted.client.setIconOrder("actor", [
            "Robot",
            "Person",
            "Group",
            "System",
        ]);
        booted.client.removeIcon("actor", "Robot");
        booted.client.loadIcons({
            actors: { Person: svg },
            workObjects: {},
        });

        expect(booted.client.export().iconSet).toMatchObject({
            "x-vendor-icons": { license: "CC-BY" },
        });
    });

    it("gives a pasted copy none of the unknown fields of its original", async () => {
        const booted = await importStory(storyWithUnknownFields());
        const dragging = booted.services.get<Dragging>("dragging");
        dragging.setOptions({ manual: true });
        const canvas = booted.services.get<Canvas>("canvas");
        const copyPaste = booted.services.get<CopyPaste>("copyPaste");

        copyPaste.copy([element(booted, "alice")] as never);
        copyPaste.paste();
        dragging.hover({
            element: canvas.getRootElement() as never,
            gfx: canvas.getGraphics(canvas.getRootElement() as never),
        } as never);
        (dragging.move as (event: unknown) => void)(
            canvasEvent(canvas, { x: 300, y: 450 }),
        );
        (dragging.end as () => void)();

        const document = booted.client.export() as any;
        const actors = document.domainStory.businessObjects.filter(
            (record: any) => record.type === "domainStory:actorPerson",
        );
        const pasted = actors.find((record: any) => record.id !== "alice");
        expect(pasted.name).toBe("Alice");
        expect("x-vendor-element" in pasted).toBe(false);
        expect(exported(document, "alice")["x-vendor-element"]).toEqual({
            ref: "A-17",
        });
    });

    it("never writes the keys import repair strips", async () => {
        const document = storyWithUnknownFields();
        Object.assign(document.domainStory.businessObjects[2], {
            $type: "bpmn:SequenceFlow",
            $descriptor: {},
            di: {},
            children: ["alice"],
        });
        const booted = await importStory(document);

        const writes = exported(booted.client.export(), "activity_1");

        expect(Object.keys(writes)).not.toContain("$type");
        expect(Object.keys(writes)).not.toContain("$descriptor");
        expect(Object.keys(writes)).not.toContain("di");
        expect(Object.keys(writes)).not.toContain("children");
    });

    it("forgets the unknown fields once a story document without them is imported", async () => {
        const booted = await importStory(storyWithUnknownFields());

        booted.client.import(
            aStory().actor("bob").toDocument(ICONS) as DomainStoryDocument,
        );

        const document = booted.client.export() as any;
        expect("x-vendor-envelope" in document).toBe(false);
        expect("x-vendor-icons" in document.iconSet).toBe(false);
        expect("x-vendor-story" in document.domainStory).toBe(false);
    });

    it("keeps the unknown fields of a legacy { domain, dst } file on the levels it has", async () => {
        const legacy: any = importFixture("dst_export_version_2_2_0.json");
        legacy["x-vendor-envelope"] = "kept";
        legacy.domain["x-vendor-icons"] = "kept";
        const booted = await importStory(legacy);

        const document = booted.client.export() as any;

        expect(document["x-vendor-envelope"]).toBe("kept");
        expect(document.iconSet["x-vendor-icons"]).toBe("kept");
        expect("domain" in document).toBe(false);
        expect("dst" in document).toBe(false);
    });

    it("keeps the unknown fields of a v1.x icon set written as JSON text", async () => {
        const legacy: any = importFixture("dst_export_version_1_5_0.json");
        const iconSet = JSON.parse(legacy.domain);
        iconSet["x-vendor-icons"] = "kept";
        legacy.domain = JSON.stringify(iconSet);
        const booted = await importStory(legacy);

        expect(booted.client.export().iconSet).toMatchObject({
            "x-vendor-icons": "kept",
        });
    });

    it("exports the same document again after re-importing its own export", async () => {
        const booted = await importStory(storyWithUnknownFields());
        const first = booted.client.export();

        booted.client.import(first);

        expect(booted.client.export()).toEqual(first);
    });
});
