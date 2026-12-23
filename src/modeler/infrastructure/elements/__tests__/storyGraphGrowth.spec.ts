import { describe, expect, it } from "vitest";
import type Canvas from "diagram-js/lib/core/Canvas";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";

import { expectNearLinearGrowth } from "../../../../__tests__/growth/expectNearLinearGrowth";
import { DiagramJsStoryGraph } from "../DiagramJsStoryGraph";

/**
 * The story graph reads every element once, and each element's place in
 * its container's drawing order with it, so a read grows near-linearly with
 * the elements (ADR ARC-11). Unit tier: the read never makes the canvas
 * run, so plain elements in a stand-in registry take the place of
 * diagram-js's (ADR TST-2). That is also what makes the case measurable.
 * Timed over a real canvas in Chromium, a read already grew faster than
 * linearly from a few thousand elements on, because the elements a canvas
 * holds lie scattered between its graphics and outgrow the caches, at a
 * size that differs from machine to machine. Plain elements lie close
 * together, and node's clock counts processor time, so here a read reaches
 * the sizes where a drawing order looked up per element grows
 * quadratically.
 */

interface PlainElement {
    readonly id: string;
    readonly type: string;
    readonly parent: PlainElement | undefined;
    readonly children: PlainElement[];
    readonly businessObject: { readonly name: string };
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}

/** A flat canvas of `size` elements, all drawn in one container. */
function aFlatCanvas(size: number): DiagramJsStoryGraph {
    const background: PlainElement = {
        id: "background",
        type: "root",
        parent: undefined,
        children: [],
        businessObject: { name: "" },
        x: 0,
        y: 0,
        width: 0,
        height: 0,
    };
    for (let index = 0; index < size; index++) {
        background.children.push({
            id: `actor_${index}`,
            type: "domainStory:actorPerson",
            parent: background,
            children: [],
            businessObject: { name: `Actor ${index}` },
            x: index * 10,
            y: 0,
            width: 30,
            height: 30,
        });
    }
    const all = [background, ...background.children];
    return new DiagramJsStoryGraph(
        { getRootElement: () => background } as unknown as Canvas,
        { getAll: () => all } as unknown as ElementRegistry,
    );
}

describe("a read of the story graph", () => {
    it("runs where the harness can collect garbage between its runs", () => {
        expect(typeof (globalThis as { gc?: unknown }).gc).toBe("function");
    });

    it("grows near-linearly with the elements of a flat canvas", async () => {
        await expectNearLinearGrowth({
            name: "the story graph of plain elements in one container",
            build: aFlatCanvas,
            pass: (storyGraph) => storyGraph.storyGraph(),
            repeat: 320,
            from: 1_000,
            largestSize: 8_000,
            pure: true,
            snapshot: (storyGraph) => JSON.stringify(storyGraph.storyGraph()),
        });
    }, 300_000);
});
