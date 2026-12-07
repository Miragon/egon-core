import "diagram-js/assets/diagram-js.css";
import "../../../styles.scss";

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Shape } from "diagram-js/lib/model/Types";
import type { Point } from "diagram-js/lib/util/Types";

import { ElementTypes } from "../../../story/domain/elementTypes";
import { createTestModeler, type TestModeler } from "../createTestModeler";
import {
    centreOf,
    clickOn,
    clientPointOf,
    pressEscape,
    pressOn,
    type ClientPoint,
} from "../pointer";
import { addActor } from "../storyBuilder";

/**
 * The held pointer gestures that specs and the conformance harness hold
 * apply where a user's would: a drop changes the story, Escape changes
 * nothing. Browser tier (ADR TST-2): the gestures run diagram-js's own
 * pointer handling on a real canvas, and a drop runs `canvas.addShape`.
 */

let modeler: TestModeler;

beforeEach(() => {
    modeler = createTestModeler();
});

afterEach(() => {
    modeler.cleanup();
});

function canvasPoint(point: Point): ClientPoint {
    return clientPointOf(modeler.canvas, point);
}

function emptyCanvas(): Element {
    return modeler.elementRegistry.getGraphics(modeler.canvas.getRootElement());
}

function actorEntry(): Element {
    return modeler.container.querySelector(
        '.djs-palette [data-action^="domainStory-actor"]',
    )!;
}

function actorCentres(): Point[] {
    return modeler.elementRegistry
        .filter((element) => {
            const { type } = element as { type?: string };
            return type?.startsWith(ElementTypes.ACTOR) ?? false;
        })
        .map((actor) => {
            const shape = actor as Shape;
            return {
                x: shape.x + shape.width / 2,
                y: shape.y + shape.height / 2,
            };
        });
}

/** Within a pixel: diagram-js puts an odd-sized shape on whole coordinates. */
function expectOneActorAt(point: Point): void {
    const centres = actorCentres();
    expect(centres).toHaveLength(1);
    expect(Math.abs(centres[0]!.x - point.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(centres[0]!.y - point.y)).toBeLessThanOrEqual(1);
}

describe("held pointer gestures", () => {
    it("a press on an element, moved and released, moves it", () => {
        const actor = addActor(modeler, { point: { x: 200, y: 200 } });
        const hit = modeler.elementRegistry
            .getGraphics(actor)
            .querySelector(".djs-hit")!;

        const pointer = pressOn(hit, canvasPoint({ x: 200, y: 200 }));
        pointer.moveTo(canvasPoint({ x: 260, y: 230 }));
        pointer.release();

        expectOneActorAt({ x: 260, y: 230 });
    });

    it("a palette entry clicked and placed over the canvas creates its element there", () => {
        const pointer = clickOn(actorEntry());
        pointer.moveTo(canvasPoint({ x: 400, y: 300 }), emptyCanvas());
        pointer.release();

        expectOneActorAt({ x: 400, y: 300 });
    });

    it("a preview held over the palette and brought onto the canvas creates its element there", () => {
        const entry = actorEntry();
        const pointer = clickOn(entry);
        const overPalette = centreOf(entry);
        pointer.moveTo({ ...overPalette, clientY: overPalette.clientY + 40 });
        pointer.moveTo(canvasPoint({ x: 400, y: 300 }), emptyCanvas());
        pointer.release();

        expectOneActorAt({ x: 400, y: 300 });
    });

    it("Escape ends a preview without creating anything", () => {
        const pointer = clickOn(actorEntry());
        pointer.moveTo(canvasPoint({ x: 400, y: 300 }), emptyCanvas());

        pressEscape();
        pointer.release();

        expect(actorCentres()).toEqual([]);
    });
});
