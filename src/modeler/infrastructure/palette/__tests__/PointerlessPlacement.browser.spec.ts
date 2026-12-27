import "diagram-js/assets/diagram-js.css";
import "../../../../styles.scss";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type Dragging from "diagram-js/lib/features/dragging/Dragging";
import type LassoTool from "diagram-js/lib/features/lasso-tool/LassoTool";
import type Rules from "diagram-js/lib/features/rules/Rules";
import RuleProvider from "diagram-js/lib/features/rules/RuleProvider";
import type Selection from "diagram-js/lib/features/selection/Selection";
import type { Shape } from "diagram-js/lib/model/Types";
import type { DirectEditing } from "diagram-js-direct-editing";

import {
    createTestModeler,
    type TestModeler,
    type TestModelerOptions,
} from "../../../../__tests__/helpers/createTestModeler";
import {
    centreOf,
    clickOn,
    clientPointOf,
    clickWithoutPointer,
    pressEscape,
} from "../../../../__tests__/helpers/pointer";
import {
    addActor,
    addGroup,
    addWorkObject,
    connect,
} from "../../../../__tests__/helpers/storyBuilder";
import { ElementType } from "../../../../story/domain/elementTypes";
import type { CanvasViewport } from "../../viewport/CanvasViewport";
import type { GestureTracker } from "../../gesture/GestureTracker";

/**
 * Browser tier (ADR TST-2): a click on the drawn palette places an element
 * on a real canvas, whose size, view and focus decide the outcome. The
 * canvas is 800 × 600 px and shows the diagram from its origin at scale 1,
 * so its centre is (400, 300).
 */

const ACTOR = '[data-action="domainStory-actorPerson"]';
const GROUP = '[data-action="domainStory-group"]';

let modeler: TestModeler;

function boot(options: TestModelerOptions = {}): void {
    modeler?.cleanup();
    modeler = createTestModeler(options);
}

beforeEach(() => {
    modeler = createTestModeler();
});

afterEach(() => {
    modeler.cleanup();
});

function paletteEntry(selector: string): Element {
    return modeler.container.querySelector(`.djs-palette ${selector}`)!;
}

function elementsOnCanvas(): Shape[] {
    return modeler.elementRegistry.filter(
        (element) => element !== modeler.root,
    ) as Shape[];
}

/** Clicks the entry without a pointer and gives the element it placed. */
function placeFrom(selector: string): Shape {
    const before = new Set(elementsOnCanvas());
    clickWithoutPointer(paletteEntry(selector));
    const placed = elementsOnCanvas().filter((shape) => !before.has(shape));
    expect(placed).toHaveLength(1);
    return placed[0]!;
}

/** Elements lie on whole diagram units, so a centre may be half a unit off. */
function expectCentredAt(shape: Shape, x: number, y: number): void {
    expect(Math.abs(shape.x + shape.width / 2 - x)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(shape.y + shape.height / 2 - y)).toBeLessThanOrEqual(0.5);
}

function labelEditor(): HTMLElement | null {
    return modeler.container.querySelector(".djs-direct-editing-content");
}

describe("a click without a pointer on a creating palette entry", () => {
    it("places one actor in the centre of the visible canvas", () => {
        clickWithoutPointer(paletteEntry(ACTOR));

        const [actor, ...others] = elementsOnCanvas();
        expect(others).toEqual([]);
        expect(actor?.["type"]).toBe(`${ElementType.ACTOR}Person`);
        expectCentredAt(actor!, 400, 300);
    });

    it.each([
        [
            "work object",
            '[data-action="domainStory-workObjectDocument"]',
            `${ElementType.WORK_OBJECT}Document`,
        ],
        ["group", GROUP, ElementType.GROUP],
    ])("places a %s", (_case, selector, type) => {
        const placed = placeFrom(selector);

        expect(placed["type"]).toBe(type);
        expectCentredAt(placed, 400, 300);
    });

    it("places it in the centre of a scrolled and zoomed view", () => {
        modeler.canvas.viewbox({ x: 1000, y: -500, width: 1600, height: 1200 });

        expectCentredAt(placeFrom(ACTOR), 1800, 100);
    });

    it("places the next one a step down and right of the first", () => {
        const first = placeFrom(ACTOR);
        const second = placeFrom(ACTOR);

        expect({ x: second.x, y: second.y }).toEqual({
            x: first.x + 20,
            y: first.y + 20,
        });
    });

    it("counts no activity whose middle lies there as an element in the way", () => {
        connect(
            modeler,
            addActor(modeler, { point: { x: 200, y: 300 } }),
            addWorkObject(modeler, { point: { x: 600, y: 300 } }),
        );

        expectCentredAt(placeFrom(ACTOR), 400, 300);
    });

    it("is one undo step", () => {
        const actor = placeFrom(ACTOR);
        labelEditor()!.blur();

        modeler.commandStack.undo();

        expect(elementsOnCanvas()).toEqual([]);
        expect(modeler.commandStack.canUndo()).toBe(false);

        modeler.commandStack.redo();
        expect(elementsOnCanvas().map(({ id }) => id)).toEqual([actor.id]);
    });

    it("selects only the new element", () => {
        const selection = modeler.get<Selection>("selection");
        selection.select(addActor(modeler));

        const placed = placeFrom(ACTOR);

        expect(selection.get()).toEqual([placed]);
    });

    it("focuses the canvas and opens the label editor, which hands the focus back once it closes", async () => {
        const focusChanges: boolean[] = [];
        modeler.eventBus.on(
            "canvas.focus.changed",
            ({ focused }: { focused: boolean }) => {
                focusChanges.push(focused);
            },
        );

        const placed = placeFrom(ACTOR);

        expect(focusChanges[0]).toBe(true);
        expect(
            modeler.get<DirectEditing>("directEditing").isActive(placed),
        ).toBe(true);
        const editor = labelEditor()!;
        await vi.waitFor(() => expect(document.activeElement).toBe(editor));

        editor.dispatchEvent(
            new KeyboardEvent("keydown", { keyCode: 27, bubbles: true }),
        );

        expect(labelEditor()).toBeNull();
        await vi.waitFor(() => expect(modeler.canvas.isFocused()).toBe(true));
    });

    it("commits the label the user was typing, as a pointer's create does", async () => {
        const edited = addActor(modeler, { point: { x: 200, y: 200 } });
        modeler.get<DirectEditing>("directEditing").activate(edited);
        labelEditor()!.innerText = "Cashier";

        placeFrom(ACTOR);

        expect(edited.businessObject.name).toBe("Cashier");
    });

    it("runs no gesture and starts no drag", () => {
        const changes: boolean[] = [];
        modeler
            .get<GestureTracker>("gestureTracker")
            .onGestureChanged((running) => changes.push(running));

        placeFrom(ACTOR);

        expect(changes).toEqual([]);
        expect(modeler.get<Dragging>("dragging").context()).toBeFalsy();
    });

    it("lets go of a tool that waits for its press, as a pointer's create does", () => {
        modeler
            .get<LassoTool>("lassoTool")
            .activateSelection(new MouseEvent("click", { detail: 1 }), false);
        expect(modeler.get<Dragging>("dragging").context()).toBeTruthy();

        placeFrom(ACTOR);

        expect(modeler.get<Dragging>("dragging").context()).toBeFalsy();
    });

    it("places it in the group that lies there, as a pointer's drop does", () => {
        const group = addGroup(modeler, {
            point: { x: 400, y: 300 },
            width: 500,
            height: 400,
        });

        const placed = placeFrom(ACTOR);

        const pointer = clickOn(paletteEntry(ACTOR));
        const at = { x: 500, y: 400 };
        pointer.moveTo(
            clientPointOf(modeler.canvas, at),
            modeler.canvas.getGraphics(group),
        );
        pointer.release();
        const dropped = elementsOnCanvas().at(-1)!;
        expect(dropped).not.toBe(placed);
        expectCentredAt(dropped, at.x, at.y);
        expect(dropped.parent).toBe(group);
        expect(placed.parent).toBe(group);
    });

    it("a placed group takes in what it covers, as a dropped one does", () => {
        const covered = addActor(modeler, { point: { x: 350, y: 280 } });

        expect(covered.parent).toBe(modeler.root);
        const group = placeFrom(GROUP);

        expect(covered.parent).toBe(group);
    });

    it("shows an element whose free place lies outside the view", () => {
        // 80 × 60 diagram units, so the second step down leaves the view.
        modeler.canvas.viewbox({ x: 0, y: 0, width: 80, height: 60 });
        placeFrom(ACTOR);
        placeFrom(ACTOR);
        expect(modeler.canvas.viewbox().y).toBeCloseTo(0, 5);

        const third = placeFrom(ACTOR);

        expectCentredAt(third, 80, 70);
        const view = modeler.canvas.viewbox();
        expect(view.x + view.width / 2).toBeCloseTo(80, 5);
        expect(view.y + view.height / 2).toBeCloseTo(70, 5);
        expect(view.width).toBeCloseTo(80, 5);
    });

    it("places nothing where a rule of an extension module forbids it", () => {
        class NoNewElements extends RuleProvider {
            static override $inject = ["eventBus"];
            override init(): void {
                this.addRule("shape.create", 2000, () => false);
            }
        }
        boot({
            additionalModules: [
                {
                    __init__: ["noNewElements"],
                    noNewElements: ["type", NoNewElements],
                },
            ],
        });
        expect(modeler.get<Rules>("rules").allowed("shape.create", {})).toBe(
            false,
        );

        clickWithoutPointer(paletteEntry(ACTOR));

        expect(elementsOnCanvas()).toEqual([]);
        expect(modeler.commandStack.canUndo()).toBe(false);
        expect(labelEditor()).toBeNull();
    });

    it("in a container without a size, places it in the view the canvas keeps", () => {
        modeler
            .get<CanvasViewport>("domainStoryCanvasViewport")
            .show({ x: 100, y: 100, width: 800, height: 600 });
        modeler.container.style.display = "none";

        expectCentredAt(placeFrom(ACTOR), 500, 400);

        modeler.container.style.display = "";
        modeler.canvas.resized();
        const { x, y, width, height } = modeler.canvas.viewbox();
        expect({ x, y, width, height }).toEqual({
            x: 100,
            y: 100,
            width: 800,
            height: 600,
        });
    });
});

describe("a pointer on a creating palette entry", () => {
    it("a click starts diagram-js's create and places nothing yet", () => {
        clickOn(paletteEntry(ACTOR));

        expect(elementsOnCanvas()).toEqual([]);
        expect(modeler.get<Dragging>("dragging").context()).toMatchObject({
            prefix: "create",
        });
        pressEscape();
    });

    it("a drag, whose events count no clicks, starts diagram-js's create", () => {
        const entry = paletteEntry(ACTOR);
        const start = new DragEvent("dragstart", {
            ...centreOf(entry),
            bubbles: true,
            cancelable: true,
        });
        expect(start.detail).toBe(0);

        entry.dispatchEvent(start);

        expect(elementsOnCanvas()).toEqual([]);
        expect(modeler.get<Dragging>("dragging").context()).toMatchObject({
            prefix: "create",
        });
        pressEscape();
    });
});
