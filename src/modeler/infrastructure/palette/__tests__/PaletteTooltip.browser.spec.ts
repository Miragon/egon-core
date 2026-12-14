import "diagram-js/assets/diagram-js.css";
import "../../../../styles.scss";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
    createTestDiagram,
    type TestDiagram,
} from "../../../../__tests__/helpers/createTestDiagram";

/**
 * Browser tier: the palette tooltip is drawn by diagram-js into the canvas
 * container, which only lays out in a real browser. The show delay is a
 * diagram-js timer, so the specs fake the clock instead of sleeping.
 */
const SHOW_DELAY_MS = 300;

function hover(entry: Element): void {
    const rect = entry.getBoundingClientRect();
    entry.dispatchEvent(
        new MouseEvent("mouseover", {
            clientX: rect.left + rect.width / 2,
            clientY: rect.top + rect.height / 2,
            bubbles: true,
            cancelable: true,
            view: window,
        }),
    );
}

function lassoEntry(diagram: TestDiagram): Element {
    return diagram.container.querySelector(
        '.djs-palette-entries .entry[data-action="lasso-tool"]',
    )!;
}

describe("palette tooltip", () => {
    let diagram: TestDiagram | undefined;

    afterEach(() => {
        vi.useRealTimers();
        diagram?.cleanup();
        diagram = undefined;
    });

    it("shows the title of a hovered palette entry after the show delay", async () => {
        diagram = await createTestDiagram();
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

        hover(lassoEntry(diagram));
        vi.advanceTimersByTime(SHOW_DELAY_MS);

        expect(
            diagram.container.querySelector(".djs-hover-tooltip")?.textContent,
        ).toContain("Activate the lasso tool");
    });

    it("a client destroyed before the show delay ends throws nothing", async () => {
        diagram = await createTestDiagram();
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

        hover(lassoEntry(diagram));
        diagram.client.destroy();

        expect(() => vi.advanceTimersByTime(SHOW_DELAY_MS)).not.toThrow();
    });
});
