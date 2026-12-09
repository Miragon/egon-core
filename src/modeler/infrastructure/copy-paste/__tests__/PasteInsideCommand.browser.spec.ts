import { afterEach, describe, expect, it } from "vitest";
import type Canvas from "diagram-js/lib/core/Canvas";
import type EventBus from "diagram-js/lib/core/EventBus";
import type ElementFactory from "diagram-js/lib/core/ElementFactory";
import type CommandStack from "diagram-js/lib/command/CommandStack";
import type CopyPaste from "diagram-js/lib/features/copy-paste/CopyPaste";
import type Dragging from "diagram-js/lib/features/dragging/Dragging";
import type Modeling from "diagram-js/lib/features/modeling/Modeling";
import type { Shape } from "diagram-js/lib/model/Types";

import {
    createTestDiagram,
    type TestDiagram,
} from "../../../../__tests__/helpers/createTestDiagram";
import { canvasEvent } from "../../../../__tests__/helpers/canvasEvent";
import { TEST_ICON_NAMES } from "../../../../__tests__/helpers/testIconSet";
import { ElementTypes } from "../../../../story/domain/elementTypes";
import type { DomainStoryDocument } from "../../../../story/domain/DomainStoryDocument";

/**
 * A paste carries the copied element's color and annotation text inside its
 * own command (ADR ARC-7): a host that exports from its synchronous
 * content-change listener already sees them, undo and redo restore them,
 * and the direct paste, which skips the create interaction, keeps them too.
 * What is pasted is what was copied, whatever happens to the original later.
 *
 * Browser tier (ADR TST-2): pasting creates shapes on the real canvas.
 */
describe("a paste writes color and annotation text inside its command", () => {
    let diagram: TestDiagram | undefined;

    afterEach(() => {
        diagram?.cleanup();
        diagram = undefined;
    });

    async function boot(): Promise<TestDiagram> {
        diagram = await createTestDiagram();
        diagram.services.get<Dragging>("dragging").setOptions({ manual: true });
        return diagram;
    }

    function addShape(
        current: TestDiagram,
        type: string,
        point: { x: number; y: number },
        record: Record<string, unknown>,
    ): Shape {
        const elementFactory =
            current.services.get<ElementFactory>("elementFactory");
        const canvas = current.services.get<Canvas>("canvas");
        const shape = elementFactory.create("shape", { type } as never);
        Object.assign(shape.businessObject, record);
        return current.services
            .get<Modeling>("modeling")
            .createShape(shape, point, canvas.getRootElement() as never);
    }

    function addColoredActor(current: TestDiagram): Shape {
        return addShape(
            current,
            `${ElementTypes.ACTOR}${TEST_ICON_NAMES.person}`,
            { x: 150, y: 150 },
            { name: "Alice", pickedColor: "#ff0000" },
        );
    }

    function addAnnotationWithText(current: TestDiagram): Shape {
        return addShape(
            current,
            ElementTypes.TEXTANNOTATION,
            { x: 150, y: 350 },
            { text: "a note", pickedColor: "#00aa00" },
        );
    }

    /** Starts the paste interaction and drops it on free canvas. */
    function pasteByDrag(
        current: TestDiagram,
        point: { x: number; y: number },
    ): void {
        const canvas = current.services.get<Canvas>("canvas");
        const dragging = current.services.get<Dragging>("dragging");
        current.services.get<CopyPaste>("copyPaste").paste();
        dragging.hover({
            element: canvas.getRootElement(),
            gfx: canvas.getGraphics(canvas.getRootElement() as never),
        } as never);
        (dragging.move as (event: unknown) => void)(canvasEvent(canvas, point));
        (dragging.end as () => void)();
    }

    function copy(current: TestDiagram, elements: Shape[]): void {
        current.services.get<CopyPaste>("copyPaste").copy(elements as never);
    }

    function records(document: DomainStoryDocument) {
        return document.domainStory.businessObjects as readonly Record<
            string,
            unknown
        >[];
    }

    function pastedRecord(
        document: DomainStoryDocument,
        original: Shape,
        typePrefix: string,
    ): Record<string, unknown> | undefined {
        return records(document).find(
            (record) =>
                String(record["type"]).startsWith(typePrefix) &&
                record["id"] !== original.id,
        );
    }

    it("the export inside the paste's commandStack.changed holds the color and the text", async () => {
        const current = await boot();
        const actor = addColoredActor(current);
        const annotation = addAnnotationWithText(current);
        copy(current, [actor, annotation]);

        const exportsInListener: DomainStoryDocument[] = [];
        // The collaborative facade delivers its content change from this
        // event, synchronously; EgonClient's story.changed is debounced.
        current.services
            .get<EventBus>("eventBus")
            .on("commandStack.changed", () =>
                exportsInListener.push(current.client.export()),
            );
        pasteByDrag(current, { x: 500, y: 300 });

        expect(exportsInListener.length).toBeGreaterThan(0);
        const first = exportsInListener[0]!;
        expect(pastedRecord(first, actor, ElementTypes.ACTOR)).toMatchObject({
            name: "Alice",
            pickedColor: "#ff0000",
        });
        expect(
            pastedRecord(first, annotation, ElementTypes.TEXTANNOTATION),
        ).toMatchObject({ text: "a note", pickedColor: "#00aa00" });
    });

    it("undo removes the pasted elements and redo brings them back with color and text", async () => {
        const current = await boot();
        const actor = addColoredActor(current);
        const annotation = addAnnotationWithText(current);
        const beforePaste = current.client.export();
        copy(current, [actor, annotation]);
        pasteByDrag(current, { x: 500, y: 300 });
        const afterPaste = current.client.export();
        const commandStack = current.services.get<CommandStack>("commandStack");

        commandStack.undo();
        expect(current.client.export()).toEqual(beforePaste);
        commandStack.redo();
        expect(current.client.export()).toEqual(afterPaste);
        commandStack.undo();
        expect(current.client.export()).toEqual(beforePaste);
    });

    it("the direct paste at a point keeps the color and the text", async () => {
        const current = await boot();
        const actor = addColoredActor(current);
        const annotation = addAnnotationWithText(current);
        copy(current, [actor, annotation]);
        const canvas = current.services.get<Canvas>("canvas");

        current.services.get<CopyPaste>("copyPaste").paste({
            element: canvas.getRootElement(),
            point: { x: 500, y: 300 },
        } as never);

        const exported = current.client.export();
        expect(pastedRecord(exported, actor, ElementTypes.ACTOR)).toMatchObject(
            { pickedColor: "#ff0000" },
        );
        expect(
            pastedRecord(exported, annotation, ElementTypes.TEXTANNOTATION),
        ).toMatchObject({ text: "a note", pickedColor: "#00aa00" });
    });

    it("pasting twice before the drop keeps the color and the text", async () => {
        const current = await boot();
        const actor = addColoredActor(current);
        const annotation = addAnnotationWithText(current);
        copy(current, [actor, annotation]);

        // The second paste cancels the first one's create drag.
        current.services.get<CopyPaste>("copyPaste").paste();
        pasteByDrag(current, { x: 500, y: 300 });

        const exported = current.client.export();
        expect(pastedRecord(exported, actor, ElementTypes.ACTOR)).toMatchObject(
            { pickedColor: "#ff0000" },
        );
        expect(
            pastedRecord(exported, annotation, ElementTypes.TEXTANNOTATION),
        ).toMatchObject({ text: "a note" });
    });

    it("pastes the color and the text as they were when copied", async () => {
        const current = await boot();
        const actor = addColoredActor(current);
        const annotation = addAnnotationWithText(current);
        copy(current, [actor, annotation]);

        actor.businessObject.pickedColor = "#0000ff";
        annotation.businessObject.text = "changed later";
        pasteByDrag(current, { x: 500, y: 300 });

        const exported = current.client.export();
        expect(pastedRecord(exported, actor, ElementTypes.ACTOR)).toMatchObject(
            { pickedColor: "#ff0000" },
        );
        expect(
            pastedRecord(exported, annotation, ElementTypes.TEXTANNOTATION),
        ).toMatchObject({ text: "a note" });
    });
});
