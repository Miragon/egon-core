import "diagram-js/assets/diagram-js.css";
import "../../../../styles.scss";

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type Canvas from "diagram-js/lib/core/Canvas";
import type ContextPad from "diagram-js/lib/features/context-pad/ContextPad";
import type Dragging from "diagram-js/lib/features/dragging/Dragging";
import type EditorActions from "diagram-js/lib/features/editor-actions/EditorActions";
import type Selection from "diagram-js/lib/features/selection/Selection";
import type { Shape } from "diagram-js/lib/model/Types";
import type { Point } from "diagram-js/lib/util/Types";

import {
    createTestModeler,
    type TestModeler,
} from "../../../../__tests__/helpers/createTestModeler";
import {
    centreOf,
    clickOn,
    clientPointOf,
    pressEscape,
    pressOn,
    primaryModifier,
    type ClientPoint,
    type HeldPointer,
} from "../../../../__tests__/helpers/pointer";
import { addActor, addGroup } from "../../../../__tests__/helpers/storyBuilder";
import type { GestureTracker } from "../GestureTracker";

/**
 * Which drags of the pointer the session reports as a gesture, and which an
 * import may cancel: a gesture, also a press below the drag threshold, but
 * never a pan or an armed tool (ADR ARC-8). Browser tier (ADR TST-2): every
 * case drives diagram-js's own pointer handling with DOM events on a real
 * canvas, and the shapes it presses are drawn with `canvas.addShape`.
 */

// Steps along both axes at once, so each moves √2 times as far.
/** Further than Dragging's threshold of 5 px and MoveCanvas's of 15 px. */
const PAST_THRESHOLDS = 40;
/** About 10 px: past Dragging's threshold of 5 px, short of MoveCanvas's 15 px. */
const PAST_DRAG_THRESHOLD_ONLY = 7;
/** About 4 px: short of Dragging's threshold of 5 px. */
const BELOW_THRESHOLD = 3;

let modeler: TestModeler;
let tracker: GestureTracker;
let changes: boolean[];

beforeEach(() => {
    modeler = createTestModeler();
    tracker = modeler.get<GestureTracker>("gestureTracker");
    changes = [];
    tracker.onGestureChanged((running) => changes.push(running));
});

afterEach(() => {
    modeler.cleanup();
});

function canvasPoint(point: Point): ClientPoint {
    return clientPointOf(modeler.canvas, point);
}

function shifted(at: ClientPoint, distance: number): ClientPoint {
    return { clientX: at.clientX + distance, clientY: at.clientY + distance };
}

function hitOf(shape: Shape): Element {
    return modeler.elementRegistry
        .getGraphics(shape)
        .querySelector(".djs-hit")!;
}

function emptyCanvas(): Element {
    return modeler.elementRegistry.getGraphics(modeler.canvas.getRootElement());
}

function paletteEntry(selector: string): Element {
    return modeler.container.querySelector(`.djs-palette ${selector}`)!;
}

function pressActor(): { actor: Shape; pointer: HeldPointer; at: ClientPoint } {
    const actor = addActor(modeler, { point: { x: 200, y: 200 } });
    const at = canvasPoint({ x: 200, y: 200 });
    return { actor, pointer: pressOn(hitOf(actor), at), at };
}

function viewOrigin(): Point {
    const { x, y } = modeler.get<Canvas>("canvas").viewbox();
    return { x, y };
}

describe("a gesture counts once it has started", () => {
    it("a move counts once its press passed the drag threshold, and ends at its drop", () => {
        const { pointer, at } = pressActor();

        pointer.moveTo(shifted(at, BELOW_THRESHOLD));
        expect(tracker.isGestureRunning()).toBe(false);
        expect(changes).toEqual([]);

        pointer.moveTo(shifted(at, PAST_THRESHOLDS));
        pointer.moveTo(shifted(at, PAST_THRESHOLDS + 10));
        expect(tracker.isGestureRunning()).toBe(true);
        expect(changes).toEqual([true]);

        pointer.release();
        expect(tracker.isGestureRunning()).toBe(false);
        expect(changes).toEqual([true, false]);
    });

    it("a create from the palette counts while its preview follows the pointer over the canvas", () => {
        const pointer = clickOn(
            paletteEntry('[data-action^="domainStory-actor"]'),
        );
        expect(changes).toEqual([true]);

        pointer.moveTo(canvasPoint({ x: 300, y: 300 }), emptyCanvas());
        expect(tracker.isGestureRunning()).toBe(true);

        pointer.release();
        expect(changes).toEqual([true, false]);
    });

    it("a create from the palette counts while its preview is over the palette, and ends with Escape", () => {
        const entry = paletteEntry('[data-action^="domainStory-actor"]');
        const pointer = clickOn(entry);

        pointer.moveTo(shifted(centreOf(entry), PAST_THRESHOLDS));
        expect(tracker.isGestureRunning()).toBe(true);

        pressEscape();
        expect(tracker.isGestureRunning()).toBe(false);
        expect(changes).toEqual([true, false]);
    });

    it("a connect from the context pad counts once the pointer passed the drag threshold", () => {
        const actor = addActor(modeler, { point: { x: 200, y: 200 } });
        modeler.get<ContextPad>("contextPad").open(actor);
        const entry = modeler.container.querySelector(
            '.djs-context-pad [data-action="connect"]',
        )!;
        const pointer = clickOn(entry);
        expect(changes).toEqual([]);

        pointer.moveTo(shifted(centreOf(entry), PAST_THRESHOLDS));
        expect(changes).toEqual([true]);

        pressEscape();
        expect(changes).toEqual([true, false]);
    });

    it("a resize counts from the press on its handle, which diagram-js starts without a drag threshold", () => {
        const group = addGroup(modeler, { point: { x: 300, y: 300 } });
        modeler.get<Selection>("selection").select(group);
        const handle = modeler.container.querySelector(
            `.djs-resizer-${group.id}.djs-resizer-se .djs-resizer-hit`,
        )!;
        const at = centreOf(handle);
        const pointer = pressOn(handle, at);
        expect(changes).toEqual([true]);

        pointer.moveTo(shifted(at, PAST_THRESHOLDS));
        expect(changes).toEqual([true]);

        pointer.release();
        expect(changes).toEqual([true, false]);
    });

    it("a drag that another module started counts as a gesture", () => {
        const at = canvasPoint({ x: 200, y: 200 });
        modeler
            .get<Dragging>("dragging")
            .init(new MouseEvent("mousedown", at), "hostModule.drag");

        document.dispatchEvent(
            new MouseEvent("mousemove", shifted(at, PAST_THRESHOLDS)),
        );
        expect(changes).toEqual([true]);

        pressEscape();
        expect(changes).toEqual([true, false]);
    });

    it("a start that a module vetoes reports nothing", () => {
        modeler.eventBus.on("shape.move.start", 2000, () => false);
        const { pointer, at } = pressActor();

        pointer.moveTo(shifted(at, PAST_THRESHOLDS));
        pointer.release();

        expect(tracker.isGestureRunning()).toBe(false);
        expect(changes).toEqual([]);
    });

    it("a listener that unsubscribed hears no more changes", () => {
        const heard: boolean[] = [];
        const unsubscribe = tracker.onGestureChanged((running) =>
            heard.push(running),
        );
        const { pointer, at } = pressActor();
        pointer.moveTo(shifted(at, PAST_THRESHOLDS));

        unsubscribe();
        pointer.release();

        expect(heard).toEqual([true]);
        expect(changes).toEqual([true, false]);
    });
});

describe("cancelling what an import ends", () => {
    it("ends a held move once, and the release afterwards applies nothing and throws nothing", () => {
        const errors: unknown[] = [];
        const recordError = (event: ErrorEvent) => errors.push(event.error);
        window.addEventListener("error", recordError);
        const { actor, pointer, at } = pressActor();
        const { x, y } = actor;
        pointer.moveTo(shifted(at, PAST_THRESHOLDS));

        tracker.cancelHeld();
        expect(tracker.isGestureRunning()).toBe(false);
        expect(changes).toEqual([true, false]);

        pointer.release();
        window.removeEventListener("error", recordError);
        expect(errors).toEqual([]);
        expect(changes).toEqual([true, false]);
        expect({ x: actor.x, y: actor.y }).toEqual({ x, y });
    });

    it("ends a press below the drag threshold without reporting it", () => {
        const { actor, pointer, at } = pressActor();
        const { x, y } = actor;
        pointer.moveTo(shifted(at, BELOW_THRESHOLD));

        tracker.cancelHeld();
        pointer.moveTo(shifted(at, PAST_THRESHOLDS));
        pointer.release();

        expect(changes).toEqual([]);
        expect({ x: actor.x, y: actor.y }).toEqual({ x, y });
    });

    it("does nothing while no pointer is held", () => {
        tracker.cancelHeld();

        expect(tracker.isGestureRunning()).toBe(false);
        expect(changes).toEqual([]);
    });
});

describe("an armed tool is no gesture, and the press that starts its drag is", () => {
    it.each([
        ["lasso", '[data-action="lasso-tool"]'],
        ["space tool", '[data-action="space-tool"]'],
    ])(
        "an armed %s does not count, survives a cancel, and its drag counts",
        (_tool, selector) => {
            const pointer = clickOn(paletteEntry(selector));
            pointer.moveTo(canvasPoint({ x: 300, y: 300 }), emptyCanvas());
            expect(changes).toEqual([]);

            tracker.cancelHeld();
            const drag = pressOn(
                emptyCanvas(),
                canvasPoint({ x: 300, y: 300 }),
            );
            drag.moveTo(canvasPoint({ x: 400, y: 400 }));
            expect(changes).toEqual([true]);

            pressEscape();
            expect(changes).toEqual([true, false]);
        },
    );

    it("an armed hand tool does not count, survives a cancel, and its drag pans", () => {
        modeler.get<EditorActions>("editorActions").trigger("handTool", {});
        document.dispatchEvent(
            new MouseEvent("mousemove", canvasPoint({ x: 300, y: 300 })),
        );
        expect(changes).toEqual([]);

        tracker.cancelHeld();
        const before = viewOrigin();
        const at = canvasPoint({ x: 300, y: 300 });
        const pan = pressOn(emptyCanvas(), at);
        // Short of MoveCanvas's threshold: only the hand tool pans this far.
        pan.moveTo(shifted(at, PAST_DRAG_THRESHOLD_ONLY));

        expect(viewOrigin()).not.toEqual(before);
        expect(changes).toEqual([]);
        pan.release();
    });

    it("an armed global connect that a host module added does not count and survives a cancel", () => {
        const at = canvasPoint({ x: 300, y: 300 });
        // The prefix diagram-js's GlobalConnect arms with; the module itself
        // is a host's choice, not part of the core.
        modeler
            .get<Dragging>("dragging")
            .init(new MouseEvent("click", at), "global-connect", {
                trapClick: false,
            });
        document.dispatchEvent(
            new MouseEvent("mousemove", shifted(at, PAST_THRESHOLDS)),
        );
        expect(changes).toEqual([]);

        tracker.cancelHeld();
        const canceledLater: string[] = [];
        modeler.eventBus.on("global-connect.canceled", () =>
            canceledLater.push("global-connect"),
        );
        pressEscape();

        expect(canceledLater).toEqual(["global-connect"]);
        expect(changes).toEqual([]);
    });
});

describe("a pan is no gesture", () => {
    it("a pan on the empty canvas does not count and runs on through a cancel", () => {
        const at = canvasPoint({ x: 300, y: 300 });
        const pan = pressOn(emptyCanvas(), at);
        pan.moveTo(shifted(at, PAST_THRESHOLDS));
        const panned = viewOrigin();

        tracker.cancelHeld();
        pan.moveTo(shifted(at, 2 * PAST_THRESHOLDS));

        expect(viewOrigin()).not.toEqual(panned);
        expect(changes).toEqual([]);
        pan.release();
    });

    it("a hand-tool pan with the primary modifier does not count and runs on through a cancel", () => {
        const at = canvasPoint({ x: 300, y: 300 });
        const pan = pressOn(emptyCanvas(), at, primaryModifier());
        pan.moveTo(shifted(at, PAST_THRESHOLDS));
        const panned = viewOrigin();

        tracker.cancelHeld();
        pan.moveTo(shifted(at, 2 * PAST_THRESHOLDS));

        expect(viewOrigin()).not.toEqual(panned);
        expect(changes).toEqual([]);
        pan.release();
    });
});
