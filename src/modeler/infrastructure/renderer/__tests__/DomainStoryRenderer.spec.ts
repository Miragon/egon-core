import { describe, expect, it, vi } from "vitest";
import EventBus from "diagram-js/lib/core/EventBus";
import Canvas from "diagram-js/lib/core/Canvas";

import { DomainStoryRenderer } from "../DomainStoryRenderer";

/** The renderer id seeds SVG marker ids, so two renderers on one page must differ. */
function makeRenderer(eventBus: any = { on: vi.fn() }, canvas: any = {}) {
    const renderer = new DomainStoryRenderer(
        eventBus,
        {} as any,
        canvas as Canvas,
        {} as any,
        {} as any,
        {} as any,
        { get: vi.fn() } as any,
    );
    return renderer;
}

describe("DomainStoryRenderer", () => {
    it("gives each instance a distinct renderer id", () => {
        const rendererA = makeRenderer() as any;
        const rendererB = makeRenderer() as any;

        expect(rendererA.rendererId).toBeTruthy();
        expect(rendererA.rendererId).not.toBe(rendererB.rendererId);
    });
});

/** The connection hidden during a bendpoint drag must reappear however the drag ends. */
describe("DomainStoryRenderer bendpoint drag", () => {
    function setup() {
        const eventBus = new EventBus();
        const canvas = { addMarker: vi.fn(), removeMarker: vi.fn() };
        makeRenderer(eventBus, canvas);

        const connection = { id: "Activity_1" };
        const context = {
            connection,
            draggerGfx: document.createElementNS(
                "http://www.w3.org/2000/svg",
                "g",
            ),
        };

        return { eventBus, canvas, connection, context };
    }

    it("unhides the connection when the drag completes", () => {
        const { eventBus, canvas, connection, context } = setup();

        eventBus.fire("bendpoint.move.start", { context });
        // Dragging fires the cleanup after the end.
        eventBus.fire("bendpoint.move.end", { context });
        eventBus.fire("bendpoint.move.cleanup", { context });

        expect(canvas.removeMarker).toHaveBeenCalledWith(
            connection,
            "djs-element-hidden",
        );
    });

    it("unhides the connection when the drag is cancelled with ESC", () => {
        const { eventBus, canvas, connection, context } = setup();

        eventBus.fire("bendpoint.move.start", { context });
        // ESC aborts the drag: diagram-js fires `.cancel`, never `.end`, and
        // the cleanup after it.
        eventBus.fire("bendpoint.move.cancel", { context });
        eventBus.fire("bendpoint.move.cleanup", { context });

        expect(canvas.removeMarker).toHaveBeenCalledWith(
            connection,
            "djs-element-hidden",
        );
    });
});
