import "diagram-js/assets/diagram-js.css";
import "../../../../styles.scss";

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import type DirectEditing from "diagram-js-direct-editing/lib/DirectEditing";
import type Selection from "diagram-js/lib/features/selection/Selection";
import type { Element, Shape } from "diagram-js/lib/model/Types";

import { ElementType } from "../../../../story/domain/elementTypes";
import {
    createTestModeler,
    type TestModeler,
} from "../../../../__tests__/helpers/createTestModeler";
import {
    addActor,
    addAnnotation,
    addGroup,
    addWorkObject,
    connect,
} from "../../../../__tests__/helpers/storyBuilder";
import { windowErrors } from "../../../../__tests__/helpers/windowErrors";

/**
 * The editor's own keyboard shortcuts, pressed as real keys on the focused
 * canvas: s, l and h arm the space, lasso and hand tools, e opens the label
 * editor or the activity popup of the selected element, and Ctrl+A selects
 * every element. Browser tier (ADR TST-2): every case builds its elements
 * with `modeling.*`, which runs `canvas.addShape`, and the keys reach
 * diagram-js's keyboard through the browser's own key handling.
 */

interface ArmableTool {
    isActive(): boolean;
}

const TOOLS: ReadonlyArray<{ key: string; tool: string; token: string }> = [
    { key: "s", tool: "space tool", token: "spaceTool" },
    { key: "l", tool: "lasso tool", token: "lassoTool" },
    { key: "h", tool: "hand tool", token: "handTool" },
];

/** Ctrl and Meta are left out: the browser may claim Ctrl+S, Ctrl+L or Ctrl+H. */
const MODIFIERS: readonly string[] = ["Shift", "Alt"];

let modeler: TestModeler;

beforeEach(() => {
    modeler = createTestModeler();
});

afterEach(() => {
    modeler.cleanup();
});

/** The lasso tool answers `null` rather than `false` when it is not armed. */
function armed(token: string): boolean {
    return Boolean(modeler.get<ArmableTool>(token).isActive());
}

function anyToolArmed(): boolean {
    return TOOLS.some(({ token }) => armed(token));
}

function select(...elements: Element[]): void {
    modeler.get<Selection>("selection").select(elements);
}

function selectedIds(): string[] {
    return modeler
        .get<Selection>("selection")
        .get()
        .map((element) => element.id)
        .sort();
}

/** Keys reach diagram-js only while the canvas has the focus. */
async function press(keys: string): Promise<void> {
    modeler.canvas.focus();
    await userEvent.keyboard(keys);
}

function withModifier(modifier: string, key: string): string {
    return `{${modifier}>}${key}{/${modifier}}`;
}

function labelEditor(): HTMLElement | null {
    return modeler.container.querySelector<HTMLElement>(
        ".djs-direct-editing-parent:not([style*='display: none']) .djs-direct-editing-content",
    );
}

function activityPopup(): HTMLElement | null {
    return modeler.container.querySelector<HTMLElement>(
        "[data-numbering-popup]",
    );
}

function labelEditorOpen(): boolean {
    return modeler.get<DirectEditing>("directEditing").isActive();
}

describe("tool keys", () => {
    it.each(TOOLS)("$key arms the $tool", async ({ key, token }) => {
        await press(key);

        expect(armed(token)).toBe(true);
    });

    it.each(TOOLS)(
        "a second $key disarms the $tool again",
        async ({ key, token }) => {
            await press(key);
            await press(key);

            expect(armed(token)).toBe(false);
        },
    );

    it.each(
        TOOLS.flatMap((tool) =>
            MODIFIERS.map((modifier) => ({ ...tool, modifier })),
        ),
    )("$modifier+$key arms no tool", async ({ key, modifier }) => {
        await press(withModifier(modifier, key));

        expect(anyToolArmed()).toBe(false);
    });
});

describe("e opens the editor of the selected element", () => {
    it.each<{ element: string; add: (modeler: TestModeler) => Shape }>([
        {
            element: "an actor",
            add: (target) => addActor(target, { name: "Clerk" }),
        },
        {
            element: "a work object",
            add: (target) => addWorkObject(target, { name: "Clerk" }),
        },
        {
            element: "a group",
            add: (target) => addGroup(target, { name: "Clerk" }),
        },
        {
            element: "an annotation",
            add: (target) => {
                // An annotation keeps its text apart from a label.
                const annotation = addAnnotation(target);
                target.modeling.updateLabel(annotation, "Clerk");
                return annotation;
            },
        },
    ])(
        "e opens the label editor of $element without typing the e",
        async ({ add }) => {
            const element = add(modeler);
            select(element);

            await press("e");

            await expect.poll(labelEditor).not.toBeNull();
            expect(labelEditorOpen()).toBe(true);
            expect(labelEditor()!.innerText).toBe("Clerk");
            expect(activityPopup()).toBeNull();
        },
    );

    it("e opens the activity popup of a selected activity", async () => {
        const actor = addActor(modeler, { point: { x: 150, y: 200 } });
        const workObject = addWorkObject(modeler, {
            point: { x: 450, y: 200 },
        });
        const activity = connect(modeler, actor, workObject)!;
        select(activity);

        await press("e");

        await expect.poll(activityPopup).not.toBeNull();
        expect(labelEditorOpen()).toBe(false);
    });

    it("e with nothing selected opens nothing and raises no error", async () => {
        addActor(modeler, { name: "Clerk" });
        const escaped = windowErrors();

        try {
            await press("e");
        } finally {
            escaped.stop();
        }

        expect(escaped.errors).toEqual([]);
        expect(labelEditorOpen()).toBe(false);
        expect(activityPopup()).toBeNull();
        expect(selectedIds()).toEqual([]);
    });

    it.each(MODIFIERS)("%s+E opens no label editor", async (modifier) => {
        const actor = addActor(modeler, { name: "Clerk" });
        select(actor);

        await press(withModifier(modifier, "e"));

        expect(labelEditorOpen()).toBe(false);
        expect(activityPopup()).toBeNull();
    });

    it.each(MODIFIERS)("%s+E opens no activity popup", async (modifier) => {
        const actor = addActor(modeler, { point: { x: 150, y: 200 } });
        const workObject = addWorkObject(modeler, {
            point: { x: 450, y: 200 },
        });
        select(connect(modeler, actor, workObject)!);

        await press(withModifier(modifier, "e"));

        expect(activityPopup()).toBeNull();
        expect(labelEditorOpen()).toBe(false);
    });
});

describe("Ctrl+A", () => {
    it("selects every element of the domain story", async () => {
        const actor = addActor(modeler, { point: { x: 150, y: 200 } });
        const workObject = addWorkObject(modeler, {
            point: { x: 450, y: 200 },
        });
        const activity = connect(modeler, actor, workObject)!;
        const group = addGroup(modeler, {
            point: { x: 300, y: 500 },
            width: 200,
            height: 120,
        });
        const annotation = addAnnotation(modeler, {
            point: { x: 650, y: 450 },
        });
        const annotationLink = connect(
            modeler,
            annotation,
            workObject,
            ElementType.ANNOTATION_LINK,
        )!;

        await press("{Control>}a{/Control}");

        expect(selectedIds()).toEqual(
            [
                actor.id,
                workObject.id,
                activity.id,
                group.id,
                annotation.id,
                annotationLink.id,
            ].sort(),
        );
    });

    it("selects nothing in an empty domain story", async () => {
        await press("{Control>}a{/Control}");

        expect(selectedIds()).toEqual([]);
    });

    it("a without Ctrl selects nothing", async () => {
        addActor(modeler);

        await press("a");

        expect(selectedIds()).toEqual([]);
    });

    it("Ctrl with a letter other than a selects nothing", async () => {
        addActor(modeler);

        await press("{Control>}b{/Control}");

        expect(selectedIds()).toEqual([]);
    });
});
