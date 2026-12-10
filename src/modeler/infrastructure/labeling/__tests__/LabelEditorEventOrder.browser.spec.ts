import "diagram-js/assets/diagram-js.css";
import "../../../../styles.scss";

import { afterEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import type { Element, Shape } from "diagram-js/lib/model/Types";

import {
    createTestModeler,
    type TestModeler,
} from "../../../../__tests__/helpers/createTestModeler";
import { centreOf } from "../../../../__tests__/helpers/pointer";
import {
    addActor,
    addAnnotation,
} from "../../../../__tests__/helpers/storyBuilder";

/**
 * The order in which the label editor's events reach a listener on the event
 * bus, and what the listener sees at each: whether a label editor is still
 * open, and the label the element carries. A committed label changes the
 * story, and the provider closes an open label editor on every change, so a
 * commit reaches listeners as a cancel while the label editor is open, then
 * as a complete with no label editor open. A listener on `complete` must not
 * read the edited element from `event.active`.
 *
 * Browser tier (ADR TST-2): the label editor opens on a double-click on an
 * element drawn with `canvas.addShape`, and a commit runs the label command.
 */

const LABEL_EDITOR_EVENTS = [
    "directEditing.activate",
    "directEditing.cancel",
    "directEditing.complete",
    "directEditing.deactivate",
] as const;

interface HeardEvent {
    event: string;
    labelEditorOpen: boolean;
    label: string;
}

let modeler: TestModeler | undefined;

afterEach(async () => {
    await userEvent.cleanup();
    modeler?.cleanup();
    modeler = undefined;
});

function listen(booted: TestModeler, labelOf: () => string): HeardEvent[] {
    const heard: HeardEvent[] = [];
    LABEL_EDITOR_EVENTS.forEach((event) =>
        booted.eventBus.on(event, (fired: { active?: unknown }) => {
            heard.push({
                event,
                labelEditorOpen: fired.active != null,
                label: labelOf(),
            });
        }),
    );
    return heard;
}

function hitTarget(booted: TestModeler, element: Element): SVGElement {
    return booted.container.querySelector(
        `[data-element-id="${element.id}"] .djs-hit`,
    )!;
}

async function openLabelEditor(
    booted: TestModeler,
    element: Shape,
): Promise<HTMLElement> {
    // Dispatched like the pointer helper's events: the locator vitest
    // generates for a hit target can also match the element's outline.
    const target = hitTarget(booted, element);
    target.dispatchEvent(
        new MouseEvent("dblclick", {
            ...centreOf(target),
            bubbles: true,
            cancelable: true,
            view: window,
        }),
    );
    await expect
        .poll(() => document.activeElement?.className)
        .toContain("djs-direct-editing-content");
    return booted.container.querySelector<HTMLElement>(
        ".djs-direct-editing-content",
    )!;
}

function labelEditorClosed(booted: TestModeler): boolean {
    return (
        booted.container.querySelector(".djs-direct-editing-content") === null
    );
}

describe("label editor event order", () => {
    it.each([
        ["an actor", addActor, (element: Shape) => element.businessObject.name],
        [
            "an annotation",
            addAnnotation,
            (element: Shape) => element.businessObject.text,
        ],
    ])(
        "a committed label on %s reaches listeners as cancel while open, then complete with no label editor open",
        async (_element, add, labelOf) => {
            modeler = createTestModeler();
            const element = add(modeler, { point: { x: 200, y: 200 } });
            const heard = listen(modeler, () => labelOf(element) ?? "");

            const editor = await openLabelEditor(modeler, element);
            await userEvent.type(editor, "Buyer");
            await userEvent.keyboard("{Enter}");
            await expect.poll(() => labelEditorClosed(modeler!)).toBe(true);

            expect(heard).toEqual([
                {
                    event: "directEditing.activate",
                    labelEditorOpen: true,
                    label: "",
                },
                {
                    event: "directEditing.cancel",
                    labelEditorOpen: true,
                    label: "Buyer",
                },
                {
                    event: "directEditing.deactivate",
                    labelEditorOpen: true,
                    label: "Buyer",
                },
                {
                    event: "directEditing.complete",
                    labelEditorOpen: false,
                    label: "Buyer",
                },
                {
                    event: "directEditing.deactivate",
                    labelEditorOpen: false,
                    label: "Buyer",
                },
            ]);
        },
    );

    it("an unchanged label reaches listeners as complete while open, and nothing is cancelled", async () => {
        modeler = createTestModeler();
        const actor = addActor(modeler, {
            point: { x: 200, y: 200 },
            name: "Buyer",
        });
        modeler.commandStack.clear();
        const heard = listen(modeler, () => actor.businessObject.name);

        await openLabelEditor(modeler, actor);
        await userEvent.keyboard("{Enter}");
        await expect.poll(() => labelEditorClosed(modeler!)).toBe(true);

        expect(heard).toEqual([
            {
                event: "directEditing.activate",
                labelEditorOpen: true,
                label: "Buyer",
            },
            {
                event: "directEditing.complete",
                labelEditorOpen: true,
                label: "Buyer",
            },
            {
                event: "directEditing.deactivate",
                labelEditorOpen: true,
                label: "Buyer",
            },
        ]);
        expect(modeler.commandStack.canUndo()).toBe(false);
    });

    it("a label discarded with Escape reaches listeners as cancel while open, and nothing completes", async () => {
        modeler = createTestModeler();
        const actor = addActor(modeler, {
            point: { x: 200, y: 200 },
            name: "Buyer",
        });
        const heard = listen(modeler, () => actor.businessObject.name);

        const editor = await openLabelEditor(modeler, actor);
        await userEvent.fill(editor, "Seller");
        await userEvent.keyboard("{Escape}");
        await expect.poll(() => labelEditorClosed(modeler!)).toBe(true);

        expect(heard).toEqual([
            {
                event: "directEditing.activate",
                labelEditorOpen: true,
                label: "Buyer",
            },
            {
                event: "directEditing.cancel",
                labelEditorOpen: true,
                label: "Buyer",
            },
            {
                event: "directEditing.deactivate",
                labelEditorOpen: true,
                label: "Buyer",
            },
        ]);
    });
});
