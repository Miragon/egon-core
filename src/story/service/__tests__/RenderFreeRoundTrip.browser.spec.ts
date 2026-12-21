import { afterEach, describe, expect, it, vi } from "vitest";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";

import {
    createTestDiagram,
    type TestDiagram,
} from "../../../__tests__/helpers/createTestDiagram";
import { importFixture } from "../../../__tests__/helpers/importFixture";
import type { DomainStoryDocument } from "../../domain/DomainStoryDocument";
import { ElementTypes } from "../../domain/elementTypes";

/**
 * What survives a save/open round trip (ADR DOC-1), given that drawing writes
 * nothing to the model. The format-matrix fixtures contain no text annotation
 * and every activity there is already numbered, so these cases build those
 * states instead.
 *
 * Browser tier (ADR TST-2): `client.import` reaches `canvas.addShape`, hence
 * `SVGSVGElement.createSVGTransform`.
 */

/** The services `EgonClient` hides, reached through the harness. */
function servicesOf(diagram: TestDiagram): {
    elementRegistry(): ElementRegistry;
    modeling(): any;
    elementFactory(): any;
    commandStack(): any;
} {
    return {
        elementRegistry: () =>
            diagram.services.get<ElementRegistry>("elementRegistry"),
        modeling: () => diagram.services.get("modeling"),
        elementFactory: () => diagram.services.get("elementFactory"),
        commandStack: () => diagram.services.get("commandStack"),
    };
}

/** The one exported business object with `id`. */
function exported(story: any, id: string): any {
    const found = story.domainStory.businessObjects.find(
        (element: any) => element.id === id,
    );
    if (!found) {
        throw new Error(`the export carries no element ${id}`);
    }
    return found;
}

/** A deliberately unsorted nested-group document with every shape family. */
function storyWithGroupMembership(): DomainStoryDocument {
    return {
        // A complete icon set: imported shapes go through the real renderer.
        iconSet: importFixture<any>("egn_export_version_4_0_0.json").iconSet,
        domainStory: {
            version: "4.0.0",
            title: "group membership",
            description: "",
            businessObjects: [
                {
                    id: "shape_inner_group",
                    type: ElementTypes.GROUP,
                    name: "inner",
                    x: 100,
                    y: 100,
                    width: 300,
                    height: 200,
                    parent: "shape_outer_group",
                },
                {
                    id: "shape_actor",
                    type: `${ElementTypes.ACTOR}Person`,
                    name: "Alice",
                    x: 150,
                    y: 150,
                    parent: "shape_inner_group",
                },
                {
                    id: "shape_outer_group",
                    type: ElementTypes.GROUP,
                    name: "outer",
                    x: 50,
                    y: 50,
                    width: 500,
                    height: 400,
                },
                {
                    id: "shape_document",
                    type: `${ElementTypes.WORKOBJECT}Document`,
                    name: "Report",
                    x: 400,
                    y: 300,
                    parent: "shape_outer_group",
                },
                {
                    id: "shape_note",
                    type: ElementTypes.TEXTANNOTATION,
                    name: "",
                    text: "note",
                    x: 180,
                    y: 250,
                    width: 100,
                    height: 40,
                    parent: "shape_inner_group",
                },
                {
                    id: "shape_ungrouped",
                    type: `${ElementTypes.ACTOR}Group`,
                    name: "Outside",
                    x: 650,
                    y: 100,
                },
            ],
        },
    } as DomainStoryDocument;
}

describe("render-free round trip (browser)", () => {
    let diagram: TestDiagram | undefined;

    afterEach(() => {
        diagram?.cleanup();
        diagram = undefined;
    });

    describe("annotation height", () => {
        /** Built through import, so no command is needed to place it. */
        function storyWithAnnotation(height: number, extra = {}) {
            return {
                domainStory: {
                    version: "4.0.0",
                    title: "",
                    description: "",
                    businessObjects: [
                        {
                            id: "shape_note",
                            type: ElementTypes.TEXTANNOTATION,
                            text: "a note",
                            name: "",
                            x: 100,
                            y: 100,
                            width: 100,
                            height,
                            ...extra,
                        },
                    ],
                },
                iconSet: { name: "default", actors: {}, workObjects: {} },
            };
        }

        it("keeps `height` and emits no `number` across open → save", async () => {
            diagram = await createTestDiagram();

            diagram.client.import(
                storyWithAnnotation(80) as unknown as DomainStoryDocument,
            );
            const story: any = diagram.client.export();

            const annotation = exported(story, "shape_note");
            expect(annotation.height).toBe(80);
            // Older versions also wrote the height to `number`.
            expect("number" in annotation).toBe(false);
        });

        it("survives a second round trip byte-identically", async () => {
            // A per-paint write shows up as drift between two saves, not as one
            // wrong value.
            diagram = await createTestDiagram();

            diagram.client.import(
                storyWithAnnotation(80) as unknown as DomainStoryDocument,
            );
            const first = JSON.stringify(diagram.client.export());

            diagram.client.import(JSON.parse(first) as DomainStoryDocument);
            const second = JSON.stringify(diagram.client.export());

            expect(second).toBe(first);
        });

        it("reads a legacy file's annotation height out of `number`", async () => {
            // Legacy files usually carry the height in both fields; the case
            // that needs repair is `number` alone.
            diagram = await createTestDiagram();
            const legacy = storyWithAnnotation(0, { number: 65 });
            delete (legacy.domainStory.businessObjects[0] as any).height;

            diagram.client.import(legacy as unknown as DomainStoryDocument);
            const story: any = diagram.client.export();

            const annotation = exported(story, "shape_note");
            expect(annotation.height).toBe(65);
            expect("number" in annotation).toBe(false);
        });
    });

    describe("activity numbering", () => {
        it("does not renumber an imported story by opening it", async () => {
            // The import repair only fills gaps: 1/2/3 on the actor-sourced
            // activities and `null` on the responses must come back untouched.
            diagram = await createTestDiagram();
            const services = servicesOf(diagram);
            const fixture = importFixture<any>("egn_export_version_4_0_0.json");

            diagram.client.import(fixture as DomainStoryDocument);

            const numbers = Object.fromEntries(
                services
                    .elementRegistry()
                    .getAll()
                    .filter((element) =>
                        (element["type"] ?? "").startsWith(
                            ElementTypes.ACTIVITY,
                        ),
                    )
                    .map((element) => [
                        element.id,
                        element.businessObject.number,
                    ]),
            );

            expect(numbers).toEqual({
                connection_5930: 1,
                connection_8174: 2,
                connection_6348: 3,
                connection_8014: null,
                connection_8064: null,
                connection_8994: null,
            });
        });

        it("completes a hand-made file's sequence on import, once", async () => {
            diagram = await createTestDiagram();
            // A real icon set: an unresolved actor icon makes `svgCreate("")`
            // throw before any assertion.
            const iconSet = importFixture<any>(
                "egn_export_version_4_0_0.json",
            ).iconSet;
            const handMade = {
                domainStory: {
                    version: "4.0.0",
                    title: "",
                    description: "",
                    businessObjects: [
                        {
                            id: "shape_actor",
                            type: `${ElementTypes.ACTOR}Person`,
                            name: "Anna",
                            x: 100,
                            y: 100,
                        },
                        {
                            id: "shape_doc",
                            type: `${ElementTypes.WORKOBJECT}Document`,
                            name: "form",
                            x: 400,
                            y: 100,
                        },
                        {
                            id: "connection_numbered",
                            type: ElementTypes.ACTIVITY,
                            name: "",
                            number: 2,
                            source: "shape_actor",
                            target: "shape_doc",
                            waypoints: [
                                { x: 137, y: 137 },
                                { x: 437, y: 137 },
                            ],
                        },
                        {
                            id: "connection_bare",
                            type: ElementTypes.ACTIVITY,
                            name: "",
                            source: "shape_actor",
                            target: "shape_doc",
                            waypoints: [
                                { x: 137, y: 150 },
                                { x: 437, y: 150 },
                            ],
                        },
                    ],
                },
                iconSet,
            };

            diagram.client.import(handMade as unknown as DomainStoryDocument);
            const story: any = diagram.client.export();

            // 2 is taken, so the gap at 1 is filled first.
            expect(exported(story, "connection_numbered").number).toBe(2);
            expect(exported(story, "connection_bare").number).toBe(1);
        });

        it("silently drops a sequence number saved on an activity between two work objects", async () => {
            // Earlier versions saved one when a direction change made a work
            // object the source.
            diagram = await createTestDiagram();
            const services = servicesOf(diagram);
            const iconSet = importFixture<any>(
                "egn_export_version_4_0_0.json",
            ).iconSet;
            const activityNumberedOne = (
                id: string,
                source: string,
                target: string,
                y: number,
            ) => ({
                id,
                type: ElementTypes.ACTIVITY,
                name: "",
                number: 1,
                source,
                target,
                waypoints: [
                    { x: 437, y },
                    { x: 437, y: 137 },
                ],
            });
            const affected = {
                domainStory: {
                    version: "4.0.0",
                    title: "",
                    description: "",
                    businessObjects: [
                        {
                            id: "shape_actor",
                            type: `${ElementTypes.ACTOR}Person`,
                            name: "Anna",
                            x: 100,
                            y: 100,
                        },
                        {
                            id: "shape_form",
                            type: `${ElementTypes.WORKOBJECT}Document`,
                            name: "form",
                            x: 400,
                            y: 100,
                        },
                        {
                            id: "shape_copy",
                            type: `${ElementTypes.WORKOBJECT}Document`,
                            name: "copy",
                            x: 400,
                            y: 300,
                        },
                        activityNumberedOne(
                            "connection_numbered_activity",
                            "shape_actor",
                            "shape_form",
                            137,
                        ),
                        activityNumberedOne(
                            "connection_stray",
                            "shape_copy",
                            "shape_form",
                            337,
                        ),
                    ],
                },
                iconSet,
            };
            const repaired = vi.fn();
            diagram.client.on("import.repaired", repaired);

            diagram.client.import(affected as unknown as DomainStoryDocument);
            await diagram.events.flush();

            expect(
                exported(diagram.client.export(), "connection_stray").number,
            ).toBeNull();
            expect(repaired).not.toHaveBeenCalled();

            // Kept, the number would make this a second numbered activity
            // with sequence number 1.
            const registry = services.elementRegistry();
            const stray = registry.get("connection_stray") as any;
            const actor = registry.get("shape_actor") as any;
            services.modeling().reconnectStart(stray, actor, {
                x: actor.x + actor.width / 2,
                y: actor.y + actor.height / 2,
            });

            expect(stray.source).toBe(actor);
            expect(stray.businessObject.number).toBe(2);
        });
    });
    describe("group membership", () => {
        it("preserves live relationships and exported parent ids across two open → save cycles", async () => {
            diagram = await createTestDiagram();
            const services = servicesOf(diagram);

            diagram.client.import(storyWithGroupMembership());

            const registry = services.elementRegistry();
            const outer = registry.get("shape_outer_group") as any;
            const inner = registry.get("shape_inner_group") as any;
            const actor = registry.get("shape_actor") as any;
            const document = registry.get("shape_document") as any;
            const note = registry.get("shape_note") as any;
            const ungrouped = registry.get("shape_ungrouped") as any;

            expect(inner.parent).toBe(outer);
            expect(actor.parent).toBe(inner);
            expect(document.parent).toBe(outer);
            expect(note.parent).toBe(inner);
            expect(ungrouped.parent).toBe(outer.parent);

            const first: any = diagram.client.export();
            expect(exported(first, "shape_inner_group").parent).toBe(
                "shape_outer_group",
            );
            expect(exported(first, "shape_actor").parent).toBe(
                "shape_inner_group",
            );
            expect(exported(first, "shape_document").parent).toBe(
                "shape_outer_group",
            );
            expect(exported(first, "shape_note").parent).toBe(
                "shape_inner_group",
            );
            expect(exported(first, "shape_ungrouped")).not.toHaveProperty(
                "parent",
            );
            expect(exported(first, "shape_outer_group")).not.toHaveProperty(
                "children",
            );

            diagram.client.import(first as DomainStoryDocument);
            const second = diagram.client.export();

            expect(second).toEqual(first);
            expect(
                services.elementRegistry().get("shape_actor")!["parent"]!.id,
            ).toBe("shape_inner_group");
        });

        it("keeps the members of a group whose own parent names a missing element across open → save", async () => {
            diagram = await createTestDiagram();
            const { iconSet, domainStory } = storyWithGroupMembership();
            const businessObjects = [
                {
                    id: "shape_head",
                    type: ElementTypes.GROUP,
                    name: "head office",
                    x: 50,
                    y: 50,
                    width: 500,
                    height: 400,
                    parent: "shape_deleted",
                },
                {
                    id: "shape_acct",
                    type: ElementTypes.GROUP,
                    name: "accounting",
                    x: 100,
                    y: 100,
                    width: 300,
                    height: 200,
                    parent: "shape_head",
                },
                {
                    id: "shape_clerk",
                    type: `${ElementTypes.ACTOR}Person`,
                    name: "Clerk",
                    x: 400,
                    y: 350,
                    parent: "shape_head",
                },
            ];

            diagram.client.import({
                iconSet,
                domainStory: { ...domainStory, businessObjects },
            } as DomainStoryDocument);
            const saved = diagram.client.export();

            expect(exported(saved, "shape_head")).not.toHaveProperty("parent");
            expect(exported(saved, "shape_acct").parent).toBe("shape_head");
            expect(exported(saved, "shape_clerk").parent).toBe("shape_head");
        });

        it("clears an imported child's exported parent when moved to the root and restores it on undo", async () => {
            diagram = await createTestDiagram();
            const services = servicesOf(diagram);
            diagram.client.import(storyWithGroupMembership());

            const registry = services.elementRegistry();
            const actor = registry.get("shape_actor") as any;
            const inner = registry.get("shape_inner_group") as any;
            const root = (registry.get("shape_outer_group") as any).parent;

            services.modeling().moveElements([actor], { x: 0, y: 0 }, root);

            expect(actor.parent).toBe(root);
            expect(
                exported(diagram.client.export(), "shape_actor"),
            ).not.toHaveProperty("parent");

            services.commandStack().undo();

            expect(actor.parent).toBe(inner);
            expect(
                exported(diagram.client.export(), "shape_actor").parent,
            ).toBe("shape_inner_group");
        });

        it("imports newly modeled nested containment into a fresh client", async () => {
            diagram = await createTestDiagram();
            const firstServices = servicesOf(diagram);
            const modeling = firstServices.modeling();
            const elementFactory = firstServices.elementFactory();
            const root = firstServices
                .elementRegistry()
                .getAll()
                .find((element) => !element["parent"])!;

            const note = modeling.createShape(
                elementFactory.create("shape", {
                    type: ElementTypes.TEXTANNOTATION,
                    width: 100,
                    height: 40,
                }),
                { x: 350, y: 300 },
                root,
            );
            const inner = modeling.createShape(
                elementFactory.create("shape", {
                    type: ElementTypes.GROUP,
                    width: 180,
                    height: 140,
                }),
                { x: 350, y: 300 },
                root,
            );
            const outer = modeling.createShape(
                elementFactory.create("shape", {
                    type: ElementTypes.GROUP,
                    width: 300,
                    height: 250,
                }),
                { x: 350, y: 300 },
                root,
            );

            expect(note.parent).toBe(inner);
            expect(inner.parent).toBe(outer);
            const saved = diagram.client.export();
            expect(exported(saved, note.id).parent).toBe(inner.id);
            expect(exported(saved, inner.id).parent).toBe(outer.id);

            diagram.cleanup();
            diagram = undefined;

            diagram = await createTestDiagram();
            const reopenedServices = servicesOf(diagram);
            diagram.client.import(saved);

            const registry = reopenedServices.elementRegistry();
            const reopenedNote = registry.get(note.id)! as any;
            const reopenedInner = registry.get(inner.id)! as any;
            const reopenedOuter = registry.get(outer.id)! as any;
            expect(reopenedNote.parent).toBe(reopenedInner);
            expect(reopenedInner.parent).toBe(reopenedOuter);

            const noteGraphics = registry.getGraphics(reopenedNote);
            const innerGraphics = registry.getGraphics(reopenedInner);
            expect(noteGraphics.parentElement?.parentElement).toBe(
                innerGraphics.parentElement?.querySelector(
                    ":scope > .djs-children",
                ),
            );

            const reexported = diagram.client.export();
            expect(exported(reexported, note.id).parent).toBe(inner.id);
            expect(exported(reexported, inner.id).parent).toBe(outer.id);
        });
    });
    /**
     * The cases above pin one owner each; drift only shows up after edit, save,
     * open and save again, whichever owner leaked it.
     */
    describe("a full editing session", () => {
        it("re-exports byte-identically after a save/open cycle", async () => {
            diagram = await createTestDiagram();
            const services = servicesOf(diagram);
            // A real icon set, or `svgCreate("")` throws.
            diagram.client.import(
                importFixture<any>(
                    "egn_export_version_4_0_0.json",
                ) as DomainStoryDocument,
            );
            const modeling = services.modeling();
            const elementFactory = services.elementFactory();
            const registry = services.elementRegistry();

            const actor = registry.get("shape_2543") as any;
            const workObject = registry.get("shape_0798") as any;
            const otherWorkObject = registry.get("shape_5871") as any;

            // 1. A new story step off an actor is numbered by the command.
            const activity = modeling.connect(actor, workObject, {
                type: ElementTypes.ACTIVITY,
            });
            expect(activity.businessObject.number).toBe(4);

            // 2. Re-pointing its start away from the actor clears the number…
            modeling.reconnectStart(activity, otherWorkObject, {
                x: otherWorkObject.x + 37,
                y: otherWorkObject.y + 37,
            });
            expect(activity.businessObject.number).toBeNull();

            // 3. …and undo brings it back.
            services.commandStack().undo();
            expect(activity.businessObject.number).toBe(4);

            // 4. An annotation, resized the way the label handler resizes one.
            const annotation = modeling.createShape(
                elementFactory.create("shape", {
                    type: ElementTypes.TEXTANNOTATION,
                    width: 100,
                    height: 30,
                }),
                { x: 700, y: 500 },
                registry.get(actor.parent.id),
            );
            annotation.businessObject.text = "a note";
            modeling.resizeShape(annotation, {
                x: annotation.x,
                y: annotation.y,
                width: 100,
                height: 120,
            });

            // 5. Save, open, save again.
            const first = JSON.stringify(diagram.client.export());
            diagram.client.import(JSON.parse(first) as DomainStoryDocument);
            const second = JSON.stringify(diagram.client.export());

            expect(second).toBe(first);
            // Not vacuous: the story contains what the fixtures cannot.
            expect(first).toContain('"height":120');
            expect(first).toContain('"number":4');
        });
    });
});
