import { afterEach, describe, expect, it } from "vitest";
import type ContextPad from "diagram-js/lib/features/context-pad/ContextPad";
import type CopyPaste from "diagram-js/lib/features/copy-paste/CopyPaste";
import type Dragging from "diagram-js/lib/features/dragging/Dragging";
import type Palette from "diagram-js/lib/features/palette/Palette";
import type PopupMenu from "diagram-js/lib/features/popup-menu/PopupMenu";
import type { Element, Shape } from "diagram-js/lib/model/Types";
import type { Point } from "diagram-js/lib/util/Types";

import {
    createTestDiagram,
    type TestDiagram,
} from "../../../../__tests__/helpers/createTestDiagram";
import {
    createTestModeler,
    type TestModeler,
} from "../../../../__tests__/helpers/createTestModeler";
import { canvasEvent } from "../../../../__tests__/helpers/canvasEvent";
import { importFixture } from "../../../../__tests__/helpers/importFixture";
import {
    addActor,
    addAnnotation,
    addGroup,
    addWorkObject,
    connect,
} from "../../../../__tests__/helpers/storyBuilder";
import {
    TEST_ICON_NAMES,
    TEST_ICON_SET,
} from "../../../../__tests__/helpers/testIconSet";
import { aStory } from "../../../../__tests__/builders/aStory";
import { ELEMENT_ID_RANDOM_INDEX } from "../DomainStoryIdFactory";
import { ElementTypes } from "../../../../story/domain/elementTypes";
import type { DomainStoryDocument } from "../../../../story/domain/DomainStoryDocument";
import type ElementFactory from "diagram-js/lib/core/ElementFactory";
import type Modeling from "diagram-js/lib/features/modeling/Modeling";
import type { ModuleDeclaration } from "didi";

/**
 * Every way the editor creates an element ends in one id rule (ADR DOC-6):
 * palette, context pad, element factory, connect, paste, replace, and import,
 * which keeps the ids it finds.
 *
 * Browser tier (ADR TST-2): each path ends in `canvas.addShape` or
 * `canvas.addConnection`, which need `SVGSVGElement.createSVGTransform`.
 */

const NEW_SHAPE_ID = /^shape_[a-z][a-z0-9]{11}$/;
const NEW_CONNECTION_ID = /^connection_[a-z][a-z0-9]{11}$/;

/**
 * Replaces the random source port: every editor session draws index 0 for
 * its first id (`shape_a00000000000`), 1 for its second, and so on.
 */
const ONE_INDEX_PER_ID: ModuleDeclaration = {
    [ELEMENT_ID_RANDOM_INDEX]: [
        "factory",
        () => {
            let draws = 0;
            return (bound: number) => Math.floor(draws++ / 12) % bound;
        },
    ],
};

describe("new element ids (browser)", () => {
    let modeler: TestModeler | undefined;
    let diagram: TestDiagram | undefined;

    afterEach(() => {
        modeler?.cleanup();
        modeler = undefined;
        diagram?.cleanup();
        diagram = undefined;
    });

    function bootWithManualDragging(): TestModeler {
        const booted = createTestModeler();
        booted.get<Dragging>("dragging").setOptions({ manual: true });
        return booted;
    }

    /** Ends a started `create` drag on the root, as a real drop would. */
    function dropAt(booted: TestModeler, point: Point): void {
        const dragging = booted.get<Dragging>("dragging");
        dragging.hover({
            element: booted.root as never,
            gfx: booted.canvas.getGraphics(booted.root as never),
        } as never);
        (dragging.move as (event: unknown) => void)(
            canvasEvent(booted.canvas, point),
        );
        (dragging.end as () => void)();
    }

    function elementsOfType(booted: TestModeler, type: string): Element[] {
        return booted.elementRegistry.filter(
            (element) => element["type"] === type,
        ) as Element[];
    }

    /** The ids of a story document's element records, which import validated. */
    function idsOf(document: DomainStoryDocument): string[] {
        return document.domainStory.businessObjects.map(
            (element) => (element as { id: string }).id,
        );
    }

    it("gives a shape created from the palette a new id", () => {
        modeler = bootWithManualDragging();
        const entries = modeler.get<Palette>("palette").getEntries() as Record<
            string,
            { action: { click: (event: unknown) => void } }
        >;

        entries[`domainStory-actor${TEST_ICON_NAMES.person}`].action.click(
            canvasEvent(modeler.canvas, { x: 200, y: 200 }),
        );
        dropAt(modeler, { x: 200, y: 200 });

        const [created] = elementsOfType(
            modeler,
            `${ElementTypes.ACTOR}${TEST_ICON_NAMES.person}`,
        );
        expect(created.id).toMatch(NEW_SHAPE_ID);
        expect(created.businessObject.id).toBe(created.id);
    });

    it("gives a shape and its activity appended from the context pad new ids", () => {
        modeler = bootWithManualDragging();
        const actor = addActor(modeler, { point: { x: 120, y: 120 } });
        const entries = modeler
            .get<ContextPad>("contextPad")
            .getEntries(actor) as unknown as Record<
            string,
            { action: { click: (event: unknown, element: Shape) => void } }
        >;

        entries[`append.workObject${TEST_ICON_NAMES.folder}`].action.click(
            canvasEvent(modeler.canvas, { x: 400, y: 300 }),
            actor,
        );
        dropAt(modeler, { x: 400, y: 300 });

        const [appended] = elementsOfType(
            modeler,
            `${ElementTypes.WORKOBJECT}${TEST_ICON_NAMES.folder}`,
        );
        const [activity] = elementsOfType(modeler, ElementTypes.ACTIVITY);
        expect(appended.id).toMatch(NEW_SHAPE_ID);
        expect(activity.id).toMatch(NEW_CONNECTION_ID);
    });

    it("gives every element type created through the element factory a new id", () => {
        modeler = createTestModeler();
        const actor = addActor(modeler, { point: { x: 100, y: 100 } });
        const workObject = addWorkObject(modeler, {
            point: { x: 400, y: 100 },
        });
        const annotation = addAnnotation(modeler, {
            point: { x: 400, y: 300 },
        });
        const group = addGroup(modeler, { point: { x: 700, y: 400 } });
        const activity = connect(modeler, actor, workObject)!;
        const annotationLink = connect(
            modeler,
            annotation,
            workObject,
            ElementTypes.CONNECTION,
        )!;

        for (const shape of [actor, workObject, annotation, group]) {
            expect(shape.id).toMatch(NEW_SHAPE_ID);
        }
        for (const connection of [activity, annotationLink]) {
            expect(connection.id).toMatch(NEW_CONNECTION_ID);
            expect(connection.businessObject.id).toBe(connection.id);
        }
    });

    it("gives a shape created without attributes a new id", () => {
        modeler = createTestModeler();

        const shape = modeler
            .get<ElementFactory>("elementFactory")
            .createShape();

        expect(shape.id).toMatch(NEW_SHAPE_ID);
    });

    it("gives pasted elements new ids of their own", () => {
        modeler = bootWithManualDragging();
        const actor = addActor(modeler, { point: { x: 100, y: 100 } });
        const workObject = addWorkObject(modeler, {
            point: { x: 300, y: 100 },
        });
        const activity = connect(modeler, actor, workObject)!;
        const originalIds = [actor.id, workObject.id, activity.id];

        const copyPaste = modeler.get<CopyPaste>("copyPaste");
        copyPaste.copy([actor, workObject, activity] as never);
        copyPaste.paste();
        dropAt(modeler, { x: 200, y: 400 });

        const pasted = modeler.elementRegistry.filter(
            (element) =>
                element["type"]?.startsWith("domainStory:") &&
                !originalIds.includes(element.id),
        );
        expect(pasted).toHaveLength(3);
        for (const element of pasted) {
            expect(element.id).toMatch(
                element["type"] === ElementTypes.ACTIVITY
                    ? NEW_CONNECTION_ID
                    : NEW_SHAPE_ID,
            );
            expect(element.businessObject.id).toBe(element.id);
        }
    });

    it("gives the replacing shape a new id", () => {
        modeler = createTestModeler();
        const actor = addActor(modeler, { icon: TEST_ICON_NAMES.person });
        const popupMenu = modeler.get<PopupMenu>("popupMenu");

        popupMenu.open(actor, "ds-replace", { x: 0, y: 0 });
        modeler.container
            .querySelector<HTMLElement>(
                '.djs-popup .entry[data-id="replace-with-actor-group"]',
            )!
            .click();

        const [replaced] = elementsOfType(
            modeler,
            `${ElementTypes.ACTOR}${TEST_ICON_NAMES.group}`,
        );
        expect(replaced.id).toMatch(NEW_SHAPE_ID);
        expect(replaced.id).not.toBe(actor.id);
    });

    it("needs no escaping to use a new id in a CSS selector", () => {
        modeler = createTestModeler();
        const actor = addActor(modeler);

        expect(actor.id).toMatch(NEW_SHAPE_ID);
        expect(CSS.escape(actor.id)).toBe(actor.id);
        expect(() => document.querySelector(`#${actor.id}`)).not.toThrow();
    });

    it("keeps the egon.io ids of an imported story and adds a new id beside them", async () => {
        diagram = await createTestDiagram();
        const egonIoDocument = importFixture<DomainStoryDocument>(
            "egn_export_version_4_0_0.json",
        );
        const importedIds = idsOf(egonIoDocument).sort();
        await diagram.client.import(egonIoDocument);

        const elementFactory =
            diagram.services.get<ElementFactory>("elementFactory");
        const modeling = diagram.services.get<Modeling>("modeling");
        const canvas = diagram.services.get<{ getRootElement(): Shape }>(
            "canvas",
        );
        const actor = modeling.createShape(
            elementFactory.createShape({
                type: `${ElementTypes.ACTOR}${TEST_ICON_NAMES.person}`,
            } as Partial<Shape>),
            { x: 900, y: 900 },
            canvas.getRootElement(),
        );

        const exportedIds = idsOf(diagram.client.export());
        expect(importedIds).toEqual([
            "connection_5930",
            "connection_6348",
            "connection_8014",
            "connection_8064",
            "connection_8174",
            "connection_8994",
            "shape_0469",
            "shape_0798",
            "shape_1683",
            "shape_2543",
            "shape_5496",
            "shape_5871",
            "shape_8939",
        ]);
        expect(exportedIds.filter((id) => id !== actor.id).sort()).toEqual(
            importedIds,
        );
        expect(actor.id).toMatch(NEW_SHAPE_ID);
        expect(exportedIds).toContain(actor.id);
    });

    it("draws again when the new id is already used by an imported element", async () => {
        diagram = await createTestDiagram({}, [ONE_INDEX_PER_ID]);
        await diagram.client.import(
            aStory()
                .actor("shape_a00000000000", { icon: TEST_ICON_NAMES.person })
                .toDocument({ actors: TEST_ICON_SET.actors }),
        );

        const elementFactory =
            diagram.services.get<ElementFactory>("elementFactory");
        const modeling = diagram.services.get<Modeling>("modeling");
        const canvas = diagram.services.get<{ getRootElement(): Shape }>(
            "canvas",
        );
        const actor = modeling.createShape(
            elementFactory.createShape({
                type: `${ElementTypes.ACTOR}${TEST_ICON_NAMES.person}`,
            } as Partial<Shape>),
            { x: 400, y: 400 },
            canvas.getRootElement(),
        );

        expect(actor.id).toBe("shape_b11111111111");
    });
});
