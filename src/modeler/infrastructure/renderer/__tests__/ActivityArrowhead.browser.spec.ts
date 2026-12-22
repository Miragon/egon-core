import "diagram-js/assets/diagram-js.css";
import "../../../../styles.scss";

import { afterEach, describe, expect, it } from "vitest";

import {
    createTestDiagram,
    type TestDiagram,
} from "../../../../__tests__/helpers/createTestDiagram";
import { aStory } from "../../../../__tests__/builders/aStory";
import { TEST_ICON_SET } from "../../../../__tests__/helpers/testIconSet";

/**
 * An activity's arrowhead is an SVG marker shared by every activity of one
 * color, found by an id derived from that color (ADR ARC-12). Two colors that
 * differ only where a fold of their characters would meet get two markers.
 *
 * Browser tier (ADR TST-2): the story is imported onto the canvas, and only a
 * browser resolves `marker-end` to the marker it draws.
 */
describe("activity arrowheads (browser)", () => {
    let diagram: TestDiagram | undefined;

    afterEach(() => {
        diagram?.cleanup();
        diagram = undefined;
    });

    // Both are colors the color picker accepts; folding "." and "," alike
    // spells them the same.
    const COLORS = ["rgb(10.5,2,3)", "rgb(10,5.2,3)"] as const;

    async function boot(): Promise<TestDiagram> {
        diagram = await createTestDiagram({ initialIconSet: TEST_ICON_SET });
        await diagram.client.import(
            aStory()
                .actor("actor", { icon: "Person" })
                .workObject("first", { icon: "Document" })
                .workObject("second", { icon: "Document" })
                .activity("actor", "first", { id: "a0", color: COLORS[0] })
                .activity("actor", "second", { id: "a1", color: COLORS[1] })
                .toDocument(TEST_ICON_SET),
        );
        return diagram;
    }

    function line(booted: TestDiagram, id: string): SVGPathElement {
        return booted.container.querySelector<SVGPathElement>(
            `[data-element-id="${id}"] .djs-visual > path`,
        )!;
    }

    function arrowheadFill(booted: TestDiagram, id: string): string {
        const markerId = line(booted, id).style.markerEnd.match(
            /url\(["']?#([^"')]+)["']?\)/,
        )?.[1];
        if (!markerId) throw new Error(`activity ${id} has no arrowhead`);
        const arrowhead = booted.container.querySelector(
            `marker#${CSS.escape(markerId)} path`,
        )!;
        return getComputedStyle(arrowhead).fill;
    }

    it.each(["a0", "a1"])(
        "draws the arrowhead of activity %s in the activity's own color",
        async (id) => {
            const booted = await boot();

            expect(arrowheadFill(booted, id)).toBe(
                getComputedStyle(line(booted, id)).stroke,
            );
        },
    );
});
