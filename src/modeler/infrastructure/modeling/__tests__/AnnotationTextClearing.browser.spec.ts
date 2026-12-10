import "diagram-js/assets/diagram-js.css";
import "../../../../styles.scss";

import { afterEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import type Canvas from "diagram-js/lib/core/Canvas";
import type CommandStack from "diagram-js/lib/command/CommandStack";
import type CopyPaste from "diagram-js/lib/features/copy-paste/CopyPaste";
import type ElementFactory from "diagram-js/lib/core/ElementFactory";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type { Element, Shape } from "diagram-js/lib/model/Types";

import {
    createTestDiagram,
    type TestDiagram,
} from "../../../../__tests__/helpers/createTestDiagram";
import { aStory } from "../../../../__tests__/builders/aStory";
import { ElementTypes } from "../../../../story/domain/elementTypes";
import type { DomainStoryModeling } from "../DomainStoryModeling";

/**
 * An annotation keeps its text in `text` and an empty `name`, so whether an
 * edit changes it must be decided against the text it shows. Clearing is a
 * change like any other: one command, one undo step (ADR EDT-5), whether the
 * annotation was drawn, pasted or imported.
 *
 * Browser tier (ADR TST-2): every case creates, pastes or imports an
 * annotation on the real canvas, and the inline label editor needs real
 * layout and focus.
 */
describe("clearing an annotation's text", () => {
    let diagram: TestDiagram | undefined;

    afterEach(async () => {
        await userEvent.cleanup();
        diagram?.cleanup();
        diagram = undefined;
    });

    function drawAnnotation(current: TestDiagram, text: string): Shape {
        const elementFactory =
            current.services.get<ElementFactory>("elementFactory");
        const canvas = current.services.get<Canvas>("canvas");
        const shape = elementFactory.create("shape", {
            type: ElementTypes.TEXTANNOTATION,
        } as never);
        shape.businessObject.text = text;
        return modeling(current).createShape(
            shape,
            { x: 300, y: 300 },
            canvas.getRootElement() as never,
        );
    }

    function pasteAnnotation(current: TestDiagram, text: string): Shape {
        const original = drawAnnotation(current, text);
        const copyPaste = current.services.get<CopyPaste>("copyPaste");
        copyPaste.copy([original] as never);
        copyPaste.paste({
            element: current.services.get<Canvas>("canvas").getRootElement(),
            point: { x: 500, y: 300 },
        } as never);
        return annotations(current).find(
            (element) => element.id !== original.id,
        )!;
    }

    async function importAnnotation(
        current: TestDiagram,
        text: string,
    ): Promise<Shape> {
        await current.client.import(
            aStory()
                .annotation("annotation_note", {
                    text,
                    at: { x: 300, y: 300 },
                })
                .toDocument({}),
        );
        return annotations(current)[0]!;
    }

    const origins = {
        drawn: async (current: TestDiagram, text: string) =>
            drawAnnotation(current, text),
        pasted: async (current: TestDiagram, text: string) =>
            pasteAnnotation(current, text),
        imported: importAnnotation,
    };

    function modeling(current: TestDiagram): DomainStoryModeling {
        return current.services.get<DomainStoryModeling>("modeling");
    }

    function commandStack(current: TestDiagram): CommandStack {
        return current.services.get<CommandStack>("commandStack");
    }

    function annotations(current: TestDiagram): Shape[] {
        return current.services
            .get<ElementRegistry>("elementRegistry")
            .filter(
                (element) => element["type"] === ElementTypes.TEXTANNOTATION,
            ) as Shape[];
    }

    function shownText(current: TestDiagram, element: Element): string {
        return Array.from(
            current.container.querySelectorAll(
                `[data-element-id="${element.id}"] .djs-visual text`,
            ),
        )
            .map((text) => text.textContent ?? "")
            .join("")
            .trim();
    }

    function exportedText(current: TestDiagram, element: Element): unknown {
        const records = current.client.export().domainStory
            .businessObjects as readonly Record<string, unknown>[];
        return records.find((record) => record["id"] === element.id)?.["text"];
    }

    it.each(Object.keys(origins) as (keyof typeof origins)[])(
        "an empty text given to modeling.updateLabel empties an annotation that was %s, in one undo step",
        async (origin) => {
            diagram = await createTestDiagram();
            const annotation = await origins[origin](diagram, "Hello");
            commandStack(diagram).clear();

            modeling(diagram).updateLabel(annotation, "");

            expect(annotation.businessObject.text).toBe("");
            expect(exportedText(diagram, annotation)).toBe("");
            expect(shownText(diagram, annotation)).toBe("");
            commandStack(diagram).undo();
            expect(annotation.businessObject.text).toBe("Hello");
            expect(shownText(diagram, annotation)).toBe("Hello");
            expect(commandStack(diagram).canUndo()).toBe(false);
            commandStack(diagram).redo();
            expect(annotation.businessObject.text).toBe("");
        },
    );

    it("deleting all text in the label editor and pressing Enter empties the annotation in one undo step", async () => {
        diagram = await createTestDiagram();
        const annotation = drawAnnotation(diagram, "Hello");
        commandStack(diagram).clear();

        await userEvent.dblClick(
            diagram.container.querySelector(
                `[data-element-id="${annotation.id}"] .djs-hit`,
            )!,
            { force: true } as never,
        );
        await expect
            .poll(() => document.activeElement?.className)
            .toContain("djs-direct-editing-content");
        await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}");
        await userEvent.keyboard("{Backspace}{Enter}");

        await expect.poll(() => annotation.businessObject.text).toBe("");
        expect(shownText(diagram, annotation)).toBe("");
        commandStack(diagram).undo();
        expect(annotation.businessObject.text).toBe("Hello");
        expect(commandStack(diagram).canUndo()).toBe(false);
    });
});
