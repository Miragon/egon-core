import { describe, expect, it } from "vitest";
import type Canvas from "diagram-js/lib/core/Canvas";
import type EventBus from "diagram-js/lib/core/EventBus";

import { createRecordingEventBus } from "../../__tests__/helpers/createRecordingEventBus";
import { CanvasViewport } from "../CanvasViewport";

/**
 * Unit tier: the service only reads the canvas's size and viewbox and never
 * draws, so a stub canvas stands in for diagram-js (ADR TST-5). What a hidden
 * container does to a real canvas is in `ContainerLayout.browser.spec.ts`.
 */

interface Viewbox {
    x: number;
    y: number;
    width: number;
    height: number;
    scale: number;
    inner: { x: number; y: number; width: number; height: number };
    outer: { width: number; height: number };
}

function stubCanvas(size: { width: number; height: number }, viewbox: Viewbox) {
    const eventBus = createRecordingEventBus();
    const canvas = {
        getContainer: () => document.createElement("div"),
        getSize: () => size,
        viewbox: () => viewbox,
        resized: () => eventBus.fire("canvas.resized"),
        zoom: () => 1,
    };
    return new CanvasViewport(
        canvas as unknown as Canvas,
        eventBus as unknown as EventBus,
    );
}

const INTERNAL_VIEWBOX: Viewbox = {
    x: 10,
    y: 20,
    width: 300,
    height: 200,
    scale: 2,
    inner: { x: 1, y: 2, width: 3, height: 4 },
    outer: { width: 600, height: 400 },
};

describe("CanvasViewport", () => {
    it("hands a host a fresh four-field viewport, not the canvas's viewbox", () => {
        const internalViewbox = structuredClone(INTERNAL_VIEWBOX);
        const viewport = stubCanvas(
            { width: 600, height: 400 },
            internalViewbox,
        );

        const read = viewport.readForHost();

        expect(JSON.parse(JSON.stringify(read))).toEqual({
            x: 10,
            y: 20,
            width: 300,
            height: 200,
        });
        read.x = 999;
        expect(internalViewbox.x).toBe(10);
    });

    it("hands a host the view at scale 1 from the origin while a canvas that never had a size keeps none", () => {
        const viewport = stubCanvas(
            { width: 0, height: 0 },
            { ...INTERNAL_VIEWBOX, width: 0, height: 0 },
        );

        expect(viewport.read()).toBeUndefined();
        expect(viewport.readForHost()).toEqual({
            x: 0,
            y: 0,
            width: 1024,
            height: 768,
        });
    });
});
