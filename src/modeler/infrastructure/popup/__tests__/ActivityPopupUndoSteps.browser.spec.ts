import { afterEach, describe, expect, it } from "vitest";
import { act } from "preact/test-utils";
import type { Connection } from "diagram-js/lib/model/Types";

import {
    createTestModeler,
    type TestModeler,
} from "../../../../__tests__/helpers/createTestModeler";
import {
    addActor,
    addWorkObject,
    connect,
} from "../../../../__tests__/helpers/storyBuilder";

/**
 * Confirming the activity popup is one undo step, and confirming it without
 * a change is none (ADR EDT-5). Browser tier: the activities are drawn with
 * `modeling.connect`, which makes the canvas run (ADR TST-2).
 */
describe("activity popup undo steps (browser)", () => {
    let modeler: TestModeler | undefined;

    afterEach(() => {
        modeler?.cleanup();
        modeler = undefined;
    });

    function openPopup(current: TestModeler, activity: Connection) {
        current.eventBus.fire("element.dblclick", { element: activity });
        return current.canvas
            .getContainer()
            .querySelector<HTMLElement>('[data-numbering-popup="true"]')!;
    }

    function confirm(popup: HTMLElement): void {
        Array.from(popup.querySelectorAll("button"))
            .find((button) => button.textContent?.trim() === "Update")!
            .dispatchEvent(new MouseEvent("click", { bubbles: true }));
    }

    function drawStory(current: TestModeler) {
        const actor = addActor(current, { point: { x: 150, y: 200 } });
        const workObject = addWorkObject(current, {
            point: { x: 450, y: 200 },
        });
        const otherWorkObject = addWorkObject(current, {
            point: { x: 450, y: 450 },
        });
        const numbered = connect(current, actor, workObject)!;
        const unnumbered = connect(current, workObject, otherWorkObject)!;
        current.commandStack.execute("activity.changed", {
            businessObject: numbered.businessObject,
            element: numbered,
            newLabel: "writes",
            newNumber: 1,
            newMultipleNumberAllowed: false,
        });
        current.commandStack.clear();
        return { numbered, unnumbered };
    }

    it("adds no undo step when a numbered activity is confirmed unchanged", () => {
        modeler = createTestModeler();
        const { numbered } = drawStory(modeler);

        confirm(openPopup(modeler, numbered));

        expect(modeler.commandStack.canUndo()).toBe(false);
        expect(numbered.businessObject.name).toBe("writes");
        expect(numbered.businessObject.number).toBe(1);
    });

    it("adds no undo step when an unnumbered activity without a label is confirmed unchanged", () => {
        modeler = createTestModeler();
        const { unnumbered } = drawStory(modeler);

        confirm(openPopup(modeler, unnumbered));

        expect(modeler.commandStack.canUndo()).toBe(false);
    });

    it("adds one undo step when the label changes", () => {
        modeler = createTestModeler();
        const { numbered } = drawStory(modeler);
        const popup = openPopup(modeler, numbered);
        const label = popup.querySelector<HTMLInputElement>(
            'input[name="label"]',
        )!;
        label.value = "signs";
        act(() => {
            label.dispatchEvent(new Event("input", { bubbles: true }));
        });

        confirm(popup);

        expect(numbered.businessObject.name).toBe("signs");
        modeler.commandStack.undo();
        expect(numbered.businessObject.name).toBe("writes");
        expect(modeler.commandStack.canUndo()).toBe(false);
    });
});
