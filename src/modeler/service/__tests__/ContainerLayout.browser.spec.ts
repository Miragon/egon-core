import { afterEach, describe, expect, it, vi } from "vitest";
import type { ModuleDeclaration } from "didi";
import type Canvas from "diagram-js/lib/core/Canvas";

import {
    createTestDiagram,
    type TestDiagram,
} from "../../../__tests__/helpers/createTestDiagram";
import { aStory } from "../../../__tests__/builders/aStory";
import { windowErrors } from "../../../__tests__/helpers/windowErrors";
import type { DomainStoryDocument } from "../../../story/domain/DomainStoryDocument";
import type { ViewportData } from "../../domain";

/**
 * Import and export while the host's container has no layout of its own: it
 * is hidden with `display: none`, not yet in the document, or padded and
 * bordered. Hosts meet all three: background tabs, hidden webview panels,
 * frameworks that create the client before they mount it.
 *
 * Browser tier (ADR TST-2): every case imports a story, which makes the
 * canvas run, and the outcomes are layout: viewbox maths over real
 * `clientWidth` and `getBBox`, which jsdom does not compute.
 */

const ICON =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M2 2h20v20H2z"/></svg>';

/** One actor and one work object at fixed positions, under a title. */
function story(title: string): DomainStoryDocument {
    return aStory()
        .titled(title)
        .actor("actor_alice", {
            icon: "Person",
            label: "Alice",
            at: { x: 100, y: 100 },
        })
        .workObject("work_invoice", {
            icon: "Document",
            label: "Invoice",
            at: { x: 400, y: 100 },
        })
        .toDocument({
            name: title,
            actors: { Person: ICON },
            workObjects: { Document: ICON },
        });
}

/** Two elements far apart, so a fit zooms out. */
function spreadStory(): DomainStoryDocument {
    return aStory()
        .titled("Spread")
        .actor("actor_alice", {
            icon: "Person",
            label: "Alice",
            at: { x: 100, y: 100 },
        })
        .workObject("work_invoice", {
            icon: "Document",
            label: "Invoice",
            at: { x: 1400, y: 900 },
        })
        .toDocument({
            name: "Spread",
            actors: { Person: ICON },
            workObjects: { Document: ICON },
        });
}

/** What a client created without a size reports before it has one. */
const PLACEHOLDER_VIEW: ViewportData = { x: 0, y: 0, width: 1024, height: 768 };

const VISIBLE_AT_SCALE_TWO: ViewportData = {
    x: 50,
    y: 40,
    width: 400,
    height: 300,
};

/** An 800 × 600 content box, sized by the host, not yet in the document. */
function detachedContainer(): HTMLElement {
    const container = document.createElement("div");
    container.style.width = "800px";
    container.style.height = "600px";
    return container;
}

/** Where the user sees an element, in CSS pixels from the container. */
function onScreenBox(container: HTMLElement, elementId: string) {
    const graphics = container.querySelector(
        `.djs-element[data-element-id="${elementId}"] .djs-visual`,
    );
    if (!graphics) throw new Error(`${elementId} is not drawn`);
    const box = graphics.getBoundingClientRect();
    const origin = container.getBoundingClientRect();
    return {
        x: box.x - origin.x,
        y: box.y - origin.y,
        width: box.width,
        height: box.height,
    };
}

/** How wide the user sees an element on screen, in CSS pixels. */
function onScreenWidth(container: HTMLElement, elementId: string): number {
    const graphics = container.querySelector(
        `.djs-element[data-element-id="${elementId}"] .djs-visual`,
    );
    if (!graphics) throw new Error(`${elementId} is not drawn`);
    return graphics.getBoundingClientRect().width;
}

function expectShowable(viewport: ViewportData): void {
    expect(Number.isFinite(viewport.x)).toBe(true);
    expect(Number.isFinite(viewport.y)).toBe(true);
    expect(viewport.width).toBeGreaterThan(0);
    expect(viewport.height).toBeGreaterThan(0);
}

/**
 * Resolves once the browser has rendered `count` frames, so every size
 * report a `ResizeObserver` owed by then has been delivered.
 */
async function renderedFrames(count: number): Promise<void> {
    for (let frame = 0; frame < count; frame++) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
    }
}

/** Hides every canvas, so content inside it measures as an empty box. */
function hideCanvas(canvas: Canvas): void {
    canvas.getContainer().style.display = "none";
}
hideCanvas.$inject = ["canvas"];
const unmeasurableCanvases: ModuleDeclaration = { __init__: [hideCanvas] };

describe("import and export while the container has no layout", () => {
    const diagrams: TestDiagram[] = [];
    const hosts: HTMLElement[] = [];

    afterEach(() => {
        diagrams.splice(0).forEach((diagram) => diagram.cleanup());
        hosts.splice(0).forEach((host) => host.remove());
    });

    async function boot(
        container?: HTMLElement,
        additionalModules: ModuleDeclaration[] = [],
    ): Promise<TestDiagram> {
        if (container) hosts.push(container);
        const diagram = await createTestDiagram(
            {},
            additionalModules,
            container,
        );
        diagrams.push(diagram);
        return diagram;
    }

    describe("a container hidden with display: none", () => {
        it("imports into a client created hidden and shows the story at the fresh client's view once shown", async () => {
            const container = detachedContainer();
            container.style.display = "none";
            document.body.appendChild(container);
            const { client } = await boot(container);

            expect(client.getViewport()).toEqual(PLACEHOLDER_VIEW);
            client.import(story("Hidden from the start"));
            expect(client.getViewport()).toEqual(PLACEHOLDER_VIEW);
            container.style.display = "";

            expect(client.getViewport()).toEqual({
                x: 0,
                y: 0,
                width: 800,
                height: 600,
            });
            expect(onScreenWidth(container, "actor_alice")).toBeGreaterThan(0);
        });

        it("keeps the view across an import while hidden and shows the new story with it once shown", async () => {
            const { client, container } = await boot();
            client.import(story("A"));
            client.setViewport(VISIBLE_AT_SCALE_TWO);
            const widthAtScaleTwo = onScreenWidth(container, "actor_alice");

            container.style.display = "none";
            client.import(story("B"));

            expect(client.getViewport()).toEqual(VISIBLE_AT_SCALE_TWO);
            container.style.display = "";
            await vi.waitFor(() =>
                expect(onScreenWidth(container, "actor_alice")).toBe(
                    widthAtScaleTwo,
                ),
            );
            expect(client.getViewport()).toEqual(VISIBLE_AT_SCALE_TWO);
        });

        it("shows a viewport set while hidden once the container is shown", async () => {
            const { client, container } = await boot();
            client.import(story("A"));
            client.setViewport(VISIBLE_AT_SCALE_TWO);
            const widthAtScaleTwo = onScreenWidth(container, "actor_alice");
            client.setViewport({ x: 0, y: 0, width: 800, height: 600 });

            container.style.display = "none";
            client.setViewport(VISIBLE_AT_SCALE_TWO);

            expect(client.getViewport()).toEqual(VISIBLE_AT_SCALE_TWO);
            container.style.display = "";
            await vi.waitFor(() =>
                expect(onScreenWidth(container, "actor_alice")).toBe(
                    widthAtScaleTwo,
                ),
            );
        });

        it("keeps the view the user saw when the container is hidden again, although the user never navigated", async () => {
            const container = detachedContainer();
            container.style.display = "none";
            document.body.appendChild(container);
            const { client } = await boot(container);
            client.import(story("Shown, then hidden"));
            container.style.display = "";
            expect(client.getViewport()).toEqual({
                x: 0,
                y: 0,
                width: 800,
                height: 600,
            });
            const widthShown = onScreenWidth(container, "actor_alice");

            container.style.display = "none";
            const saved = client.getViewport();
            client.setViewport(saved);
            container.style.display = "";

            expect(saved).toEqual({ x: 0, y: 0, width: 800, height: 600 });
            expect(onScreenWidth(container, "actor_alice")).toBe(widthShown);
        });

        it("shows the kept view after an import while hidden, also when nothing reads the view before the container is shown", async () => {
            const { client, container } = await boot();
            client.import(story("A"));
            client.setViewport(VISIBLE_AT_SCALE_TWO);
            const widthAtScaleTwo = onScreenWidth(container, "actor_alice");

            container.style.display = "none";
            client.import(story("B"));
            container.style.display = "";

            await vi.waitFor(() =>
                expect(onScreenWidth(container, "actor_alice")).toBe(
                    widthAtScaleTwo,
                ),
            );
        });

        it("tells the host once the kept view is shown again", async () => {
            const { client, container, events } = await boot();
            client.import(story("A"));
            const setByHost = events.next("viewport.changed");
            client.setViewport(VISIBLE_AT_SCALE_TWO);
            await expect(setByHost).resolves.toEqual(VISIBLE_AT_SCALE_TWO);

            container.style.display = "none";
            client.import(story("B"));
            const shownAgain = events.next("viewport.changed");
            container.style.display = "";

            await expect(shownAgain).resolves.toEqual(VISIBLE_AT_SCALE_TWO);
        });

        it("tells the host once the kept view is shown again, also when the view was read while hidden and the container is shown in the same task", async () => {
            const { client, container, events } = await boot();
            client.import(story("A"));
            const setByHost = events.next("viewport.changed");
            client.setViewport(VISIBLE_AT_SCALE_TWO);
            await expect(setByHost).resolves.toEqual(VISIBLE_AT_SCALE_TWO);
            // A first size report still pending would announce the container
            // shown again by itself and hide the case.
            await renderedFrames(2);

            container.style.display = "none";
            expect(client.getViewport()).toEqual(VISIBLE_AT_SCALE_TWO);
            const shownAgain = events.next("viewport.changed");
            container.style.display = "";

            await expect(shownAgain).resolves.toEqual(VISIBLE_AT_SCALE_TWO);
        });

        it("fits to screen while hidden once the container is shown, as it fits while shown", async () => {
            const reference = await boot();
            reference.client.import(spreadStory());
            reference.client.fitToScreen();
            const { client, container } = await boot();
            client.import(spreadStory());

            container.style.display = "none";
            expect(() => client.fitToScreen()).not.toThrow();
            expectShowable(client.getViewport());
            container.style.display = "";

            const fitted = onScreenBox(reference.container, "work_invoice");
            await vi.waitFor(() =>
                expect(onScreenBox(container, "work_invoice")).toEqual({
                    x: expect.closeTo(fitted.x, 1),
                    y: expect.closeTo(fitted.y, 1),
                    width: expect.closeTo(fitted.width, 1),
                    height: expect.closeTo(fitted.height, 1),
                }),
            );
        });

        it("starts a client created hidden at the viewport the host configured", async () => {
            const container = detachedContainer();
            container.style.display = "none";
            document.body.appendChild(container);
            hosts.push(container);
            const diagram = await createTestDiagram(
                { viewport: VISIBLE_AT_SCALE_TWO },
                [],
                container,
            );
            diagrams.push(diagram);

            expect(diagram.client.getViewport()).toEqual(VISIBLE_AT_SCALE_TWO);
            container.style.display = "";
            expect(diagram.client.getViewport()).toEqual(VISIBLE_AT_SCALE_TWO);
        });

        it("exports the same SVG and PNG while hidden as while shown", async () => {
            const { client, container } = await boot();
            client.import(story("Exported"));
            const shownSvg = await client.exportSVG();
            const shownPng = await client.exportPNG();

            container.style.display = "none";

            await expect(client.exportSVG()).resolves.toEqual(shownSvg);
            const hiddenPng = await client.exportPNG();
            expect(hiddenPng.width).toBe(shownPng.width);
            expect(hiddenPng.height).toBe(shownPng.height);
        });
    });

    describe("a container that changes size", () => {
        it("lets no error reach the window when the client mounts or the container is resized", async () => {
            const recorded = windowErrors();
            try {
                const { client, container } = await boot();
                client.import(story("Resized"));
                await renderedFrames(5);
                container.style.width = "640px";
                await renderedFrames(5);

                expect(recorded.errors).toEqual([]);
            } finally {
                recorded.stop();
            }
        });
    });

    describe("a container that is not in the document", () => {
        it("imports into a client created detached and shows the story at the fresh client's view once attached", async () => {
            const container = detachedContainer();
            const { client } = await boot(container);

            client.import(story("Created detached"));
            client.import(story("Imported again"));
            expect(client.getViewport()).toEqual(PLACEHOLDER_VIEW);
            document.body.appendChild(container);

            expect(client.getViewport()).toEqual({
                x: 0,
                y: 0,
                width: 800,
                height: 600,
            });
            expect(onScreenWidth(container, "actor_alice")).toBeGreaterThan(0);
        });

        it("exports a story while detached as it does once attached", async () => {
            const container = detachedContainer();
            const { client } = await boot(container);
            client.import(story("Detached export"));

            const detachedSvg = await client.exportSVG();
            document.body.appendChild(container);

            await expect(client.exportSVG()).resolves.toEqual(detachedSvg);
            expect(detachedSvg.width).toBeGreaterThan(400);
        });
    });

    describe("a padded and bordered container", () => {
        it("keeps the viewport and the zoom across an import", async () => {
            const container = detachedContainer();
            container.style.padding = "24px";
            container.style.border = "5px solid black";
            document.body.appendChild(container);
            const { client } = await boot(container);
            client.import(story("A"));
            client.setViewport(VISIBLE_AT_SCALE_TWO);
            const widthBefore = onScreenWidth(container, "actor_alice");

            client.import(story("B"));

            expect(client.getViewport()).toEqual(VISIBLE_AT_SCALE_TWO);
            expect(onScreenWidth(container, "actor_alice")).toBe(widthBefore);
        });
    });

    describe("a story the export cannot measure", () => {
        it("rejects the export instead of returning an image of only the padding", async () => {
            const { client } = await boot(undefined, [unmeasurableCanvases]);
            client.import(story("Unmeasurable"));

            await expect(client.exportSVG()).rejects.toThrow(
                "Could not measure the story for the visual export: its drawing has an empty box",
            );
            await expect(client.exportPNG()).rejects.toThrow(
                "Could not measure the story for the visual export: its drawing has an empty box",
            );
        });

        it("still exports an empty story with a positive box", async () => {
            const { client } = await boot(undefined, [unmeasurableCanvases]);

            const { width, height } = await client.exportSVG();

            expect(width).toBeGreaterThan(0);
            expect(height).toBeGreaterThan(0);
        });
    });
});
