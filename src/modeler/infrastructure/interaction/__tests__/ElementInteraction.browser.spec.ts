import "diagram-js/assets/diagram-js.css";
import "../../../../styles.scss";

import { afterEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import type CopyPaste from "diagram-js/lib/features/copy-paste/CopyPaste";
import type Dragging from "diagram-js/lib/features/dragging/Dragging";
import type Palette from "diagram-js/lib/features/palette/Palette";
import type { Element } from "diagram-js/lib/model/Types";
import type { Point } from "diagram-js/lib/util/Types";

import {
    createTestModeler,
    type TestModeler,
} from "../../../../__tests__/helpers/createTestModeler";
import { canvasEvent } from "../../../../__tests__/helpers/canvasEvent";
import {
    addActor,
    addWorkObject,
    connect,
} from "../../../../__tests__/helpers/storyBuilder";
import { TEST_ICON_NAMES } from "../../../../__tests__/helpers/testIconSet";

/**
 * Which interaction an element opens, the label editor or the activity popup
 * (ADR EDT-8), on a double-click and after it was created. Browser tier:
 * every case draws on a real canvas and drives it with real pointer input or
 * a real create drag (ADR TST-2).
 */

const LABEL_EDITOR_EVENTS = [
    "directEditing.activate",
    "directEditing.complete",
    "directEditing.cancel",
    "directEditing.deactivate",
];

describe("the interaction an element opens (browser)", () => {
    let modeler: TestModeler | undefined;

    afterEach(async () => {
        await userEvent.cleanup();
        if (modeler) {
            await parkThePointer(modeler);
        }
        modeler?.cleanup();
        modeler = undefined;
    });

    /**
     * The real pointer outlives the canvas and stays where the spec left it
     * on the screen. The activity popup scrolls the narrow test page when it
     * takes the focus, so once the page scrolls back that place can lie over
     * the palette of the next spec's canvas; a `mouseover` there starts
     * diagram-js's palette tooltip, whose delayed render fails once that
     * canvas is destroyed. Parking the pointer at the canvas corner, clear
     * of the palette, scrolls the page back and leaves nothing to hover.
     */
    async function parkThePointer(booted: TestModeler): Promise<void> {
        await userEvent.hover(booted.container, {
            position: { x: 1, y: 1 },
            force: true,
        } as never);
    }

    /** Every label editor event that fires from now on, in order. */
    function recordLabelEditorEvents(booted: TestModeler): string[] {
        const fired: string[] = [];
        for (const name of LABEL_EDITOR_EVENTS) {
            booted.eventBus.on(name, () => {
                fired.push(name);
            });
        }
        return fired;
    }

    function hitTarget(element: Element): SVGElement {
        return modeler!.container.querySelector(
            `[data-element-id="${element.id}"] .djs-hit`,
        )!;
    }

    function labelEditor(): HTMLElement | null {
        return modeler!.container.querySelector<HTMLElement>(
            ".djs-direct-editing-content",
        );
    }

    function activityPopup(): HTMLElement | null {
        return modeler!.container.querySelector<HTMLElement>(
            "[data-numbering-popup]",
        );
    }

    function popupLabelField(): HTMLInputElement | null {
        return (
            activityPopup()?.querySelector<HTMLInputElement>(
                'input[name="label"]',
            ) ?? null
        );
    }

    async function doubleClick(element: Element): Promise<void> {
        await userEvent.dblClick(hitTarget(element), { force: true } as never);
    }

    describe("a double-click", () => {
        it("on an activity opens the activity popup without opening and completing a label editor first", async () => {
            modeler = createTestModeler();
            const actor = addActor(modeler, { point: { x: 100, y: 120 } });
            const workObject = addWorkObject(modeler, {
                point: { x: 400, y: 120 },
            });
            const activity = connect(modeler, actor, workObject)!;
            const fired = recordLabelEditorEvents(modeler);

            await doubleClick(activity);

            await expect
                .poll(() => document.activeElement)
                .toBe(popupLabelField());
            expect(fired).toEqual([]);
            expect(labelEditor()).toBeNull();
        });

        it("on an actor opens the label editor and no activity popup", async () => {
            modeler = createTestModeler();
            const actor = addActor(modeler, { point: { x: 100, y: 120 } });
            const fired = recordLabelEditorEvents(modeler);

            await doubleClick(actor);

            await expect.poll(() => document.activeElement).toBe(labelEditor());
            expect(fired).toEqual(["directEditing.activate"]);
            expect(activityPopup()).toBeNull();
        });
    });

    describe("after a create", () => {
        function bootWithManualDragging(): TestModeler {
            const booted = createTestModeler();
            booted.get<Dragging>("dragging").setOptions({ manual: true });
            return booted;
        }

        /** Ends a started create drag on the root, as a real drop would. */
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

        it("from the palette opens the label editor on the new element", () => {
            modeler = bootWithManualDragging();
            const entries = modeler
                .get<Palette>("palette")
                .getEntries() as Record<
                string,
                { action: { click: (event: unknown) => void } }
            >;

            entries[`domainStory-actor${TEST_ICON_NAMES.person}`].action.click(
                canvasEvent(modeler.canvas, { x: 200, y: 200 }),
            );
            dropAt(modeler, { x: 200, y: 200 });

            expect(labelEditor()).not.toBeNull();
            expect(activityPopup()).toBeNull();
        });

        it("by a paste opens no interaction, since the pasted elements keep their labels", () => {
            modeler = bootWithManualDragging();
            const actor = addActor(modeler, { point: { x: 100, y: 120 } });
            const copyPaste = modeler.get<CopyPaste>("copyPaste");
            copyPaste.copy([actor] as never);
            const fired = recordLabelEditorEvents(modeler);

            copyPaste.paste();
            dropAt(modeler, { x: 400, y: 300 });

            expect(fired).toEqual([]);
            expect(labelEditor()).toBeNull();
            expect(activityPopup()).toBeNull();
        });
    });
});
