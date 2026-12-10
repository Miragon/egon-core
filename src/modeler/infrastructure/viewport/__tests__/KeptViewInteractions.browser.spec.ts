import "diagram-js/assets/diagram-js.css";
import "../../../../styles.scss";

import { afterEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import type Canvas from "diagram-js/lib/core/Canvas";
import type EventBus from "diagram-js/lib/core/EventBus";
import type { Rect } from "diagram-js/lib/util/Types";

import {
    createTestDiagram,
    type TestDiagram,
} from "../../../../__tests__/helpers/createTestDiagram";
import { importFixture } from "../../../../__tests__/helpers/importFixture";

/**
 * What becomes of an interaction the user has open, the label editor or the
 * activity popup with typed input, when the editor shows by itself the view
 * it kept or waited for while the host's container had no size: the view it
 * kept, a view the host set meanwhile, or a fit the host asked for. That is
 * a view change the user did not make, so it never commits the interaction
 * and leaves it open with its input (ADR EDT-7).
 *
 * Browser tier (ADR TST-2): every case imports a story into a real canvas,
 * opens the interaction with real pointer and keyboard input, and depends on
 * real layout, focus and `ResizeObserver` reports.
 */

const TYPED = "Moviegoer at noon";
const HOST_VIEW = { x: 120, y: 80, width: 640, height: 480 };
/**
 * Zoomed in on the moviegoer of the story aligned to the origin, so the
 * cashier lies outside the view.
 */
const ON_THE_ALIGNED_MOVIEGOER = { x: 100, y: 25, width: 400, height: 300 };

interface Outcome {
    /** The text in the open label editor, `null` when none is open. */
    readonly labelEditor: string | null;
    readonly exportedLabel: string | undefined;
    readonly storyChanges: number;
}

/** The label editor open with the typed text, nothing written to the story. */
const UNCOMMITTED: Outcome = {
    labelEditor: TYPED,
    exportedLabel: "Moviegoer",
    storyChanges: 0,
};

/** The typed text written to the story and the label editor closed. */
const COMMITTED: Outcome = {
    labelEditor: null,
    exportedLabel: TYPED,
    storyChanges: 1,
};

interface ExportedElement {
    readonly id: string;
    readonly name?: string;
}

interface Story {
    readonly diagram: TestDiagram;
    readonly container: HTMLElement;
    /** Editor events of the live session, in the order they fired. */
    readonly fired: string[];
    exportedLabel(id: string): string | undefined;
    storyChanges(): number;
    outcome(): Promise<Outcome>;
    /**
     * Resolves once the canvas heard of its next change of size and the
     * view has dealt with it, so a kept or waiting view has been shown.
     */
    sizeReported(): Promise<void>;
}

function hitTarget(diagram: TestDiagram, elementId: string): SVGElement {
    return diagram.container.querySelector(
        `[data-element-id="${elementId}"] .djs-hit`,
    )!;
}

function labelEditor(diagram: TestDiagram): HTMLElement | null {
    return diagram.container.querySelector<HTMLElement>(
        ".djs-direct-editing-content",
    );
}

function activityPopup(diagram: TestDiagram): HTMLElement | null {
    return diagram.container.querySelector<HTMLElement>(
        "[data-numbering-popup]",
    );
}

function popupLabelField(diagram: TestDiagram): HTMLInputElement {
    return activityPopup(diagram)!.querySelector<HTMLInputElement>(
        'input[name="label"]',
    )!;
}

function screenCenter(element: Element): { x: number; y: number } {
    const box = element.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

async function openLabelEditor(story: Story): Promise<void> {
    const { diagram } = story;
    await userEvent.dblClick(hitTarget(diagram, "shape_moviegoer"), {
        force: true,
    } as never);
    await expect.poll(() => labelEditor(diagram)).not.toBeNull();
    await expect.poll(() => document.activeElement).toBe(labelEditor(diagram));
    await userEvent.fill(labelEditor(diagram)!, TYPED);
    await expect(story.outcome()).resolves.toEqual(UNCOMMITTED);
}

async function openActivityPopup(story: Story, typed: string): Promise<void> {
    const { diagram } = story;
    await userEvent.dblClick(hitTarget(diagram, "connection_2"), {
        force: true,
    } as never);
    await expect.poll(() => activityPopup(diagram)).not.toBeNull();
    await userEvent.fill(popupLabelField(diagram), typed);
}

/** The box around every element of the story, in canvas coordinates. */
function storyBounds(diagram: TestDiagram): Rect {
    const { x, y, width, height } = diagram.services
        .get<Canvas>("canvas")
        .viewbox().inner;
    return { x, y, width, height };
}

function shows(view: Rect, box: Rect): boolean {
    return (
        box.x >= view.x &&
        box.y >= view.y &&
        box.x + box.width <= view.x + view.width &&
        box.y + box.height <= view.y + view.height
    );
}

/**
 * Resolves once the browser has rendered `count` frames, so a focus the
 * browser takes from an element it no longer renders has been taken.
 */
async function renderedFrames(count: number): Promise<void> {
    for (let frame = 0; frame < count; frame++) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
    }
}

describe("an interaction the user has open while the host's container has no size (browser)", () => {
    let diagram: TestDiagram | undefined;

    afterEach(async () => {
        await userEvent.cleanup();
        diagram?.cleanup();
        diagram = undefined;
    });

    /**
     * The cinema story in an 800 × 600 container that has reported its size,
     * aligned to the origin when `aligned` is set, and showing `view` when
     * one is given.
     */
    async function cinemaStory({
        aligned = false,
        view,
    }: { aligned?: boolean; view?: Rect } = {}): Promise<Story> {
        const created = await createTestDiagram();
        diagram = created;
        created.client.import(importFixture("egn_cinema_story.egn.json"));
        if (aligned) {
            created.client.alignToOrigin();
        }
        if (view) {
            created.client.setViewport(view);
        }
        await renderedFrames(2);
        await created.events.flush();

        const storyChanges: unknown[] = [];
        created.client.on("story.changed", () => storyChanges.push(1));
        const eventBus = created.services.get<EventBus>("eventBus");
        const fired: string[] = [];
        for (const name of ["canvas.resized", "canvas.viewbox.changing"]) {
            eventBus.on(name, () => {
                fired.push(name);
            });
        }
        // Below the default priority, so the view has applied what it kept.
        const AFTER_THE_VIEW = 1;
        const exportedLabel = (id: string): string | undefined =>
            (
                created.client.export().domainStory
                    .businessObjects as ExportedElement[]
            ).find((element) => element.id === id)?.name;

        return {
            diagram: created,
            container: created.container,
            fired,
            exportedLabel,
            storyChanges: () => storyChanges.length,
            outcome: async () => {
                await created.events.flush();
                return {
                    labelEditor: labelEditor(created)?.innerText ?? null,
                    exportedLabel: exportedLabel("shape_moviegoer"),
                    storyChanges: storyChanges.length,
                };
            },
            sizeReported: () =>
                new Promise<void>((resolve) => {
                    eventBus.once("canvas.resized", AFTER_THE_VIEW, () =>
                        resolve(),
                    );
                }),
        };
    }

    /** As a host collapses a split view: no size, still rendered. */
    async function collapse(story: Story): Promise<void> {
        const reported = story.sizeReported();
        story.container.style.height = "0px";
        await reported;
    }

    async function collapseWithLabelEditor(story: Story): Promise<void> {
        await collapse(story);
        await expect(story.outcome()).resolves.toEqual(UNCOMMITTED);
        expect(document.activeElement).toBe(labelEditor(story.diagram));
    }

    async function expand(story: Story): Promise<void> {
        const reported = story.sizeReported();
        story.container.style.height = "600px";
        await reported;
    }

    describe("the label editor", () => {
        it("stays open when the container gets its size back and nobody asked for a view", async () => {
            const story = await cinemaStory();
            await openLabelEditor(story);
            await collapseWithLabelEditor(story);

            await expand(story);

            expect(await story.outcome()).toEqual(UNCOMMITTED);
        });

        it("stays open when the view a host set while the container had no size is shown", async () => {
            const story = await cinemaStory();
            await openLabelEditor(story);
            await collapseWithLabelEditor(story);
            story.diagram.client.setViewport(HOST_VIEW);
            await expect(story.outcome()).resolves.toEqual(UNCOMMITTED);

            await expand(story);

            expect(story.diagram.client.getViewport()).toEqual(HOST_VIEW);
            expect(await story.outcome()).toEqual(UNCOMMITTED);
        });

        it("stays open when the fit a host asked for while the container had no size runs", async () => {
            // Aligned already, so the align that comes with the fit leaves
            // the story as it is and changes nothing but the view.
            const story = await cinemaStory({
                aligned: true,
                view: ON_THE_ALIGNED_MOVIEGOER,
            });
            const wholeStory = storyBounds(story.diagram);
            expect(shows(story.diagram.client.getViewport(), wholeStory)).toBe(
                false,
            );
            await openLabelEditor(story);
            await collapseWithLabelEditor(story);
            story.diagram.client.fitToScreen();
            await expect(story.outcome()).resolves.toEqual(UNCOMMITTED);

            await expand(story);

            expect(shows(story.diagram.client.getViewport(), wholeStory)).toBe(
                true,
            );
            expect(await story.outcome()).toEqual(UNCOMMITTED);
        });

        it("stays open when the view a host set in the task that hid the container is shown", async () => {
            const story = await cinemaStory();
            await openLabelEditor(story);
            story.container.style.display = "none";
            story.diagram.client.setViewport(HOST_VIEW);
            await renderedFrames(2);
            await expect(story.outcome()).resolves.toEqual(UNCOMMITTED);

            const reported = story.sizeReported();
            story.container.style.display = "";
            await reported;

            expect(await story.outcome()).toEqual(UNCOMMITTED);
        });

        it("keeps the focus, so the next keys the user types go on in it", async () => {
            const story = await cinemaStory();
            await openLabelEditor(story);
            await collapseWithLabelEditor(story);
            story.diagram.client.setViewport(HOST_VIEW);

            await expand(story);

            expect(document.activeElement).toBe(labelEditor(story.diagram));
            await userEvent.keyboard(" today{Enter}");
            await expect
                .poll(() => story.exportedLabel("shape_moviegoer"))
                .toBe(`${TYPED} today`);
        });

        it("stays open through a resize that leaves the container a size", async () => {
            const story = await cinemaStory();
            await openLabelEditor(story);

            const reported = story.sizeReported();
            story.container.style.height = "300px";
            await reported;
            await expand(story);

            expect(story.fired).toEqual(["canvas.resized", "canvas.resized"]);
            expect(await story.outcome()).toEqual(UNCOMMITTED);
        });

        // Not a view the editor shows: the browser takes the focus from a
        // container it no longer renders, and the label editor commits on
        // the focus it loses, as on a click elsewhere.
        it("is committed by the focus it loses when display: none hides the container, before any view is shown", async () => {
            const story = await cinemaStory();
            await openLabelEditor(story);

            story.container.style.display = "none";
            await expect.poll(() => labelEditor(story.diagram)).toBeNull();

            expect(story.fired).not.toContain("canvas.viewbox.changing");
            expect(await story.outcome()).toEqual(COMMITTED);
        });
    });

    describe("the activity popup", () => {
        it("stays open with its input and moves with its activity when the view a host set while the container had no size is shown", async () => {
            const story = await cinemaStory();
            await openActivityPopup(story, "pays for");
            const popupBefore = screenCenter(activityPopup(story.diagram)!);
            const activityBefore = screenCenter(
                hitTarget(story.diagram, "connection_2"),
            );
            await collapse(story);
            story.diagram.client.setViewport(HOST_VIEW);

            await expand(story);
            await story.diagram.events.flush();

            expect(story.storyChanges()).toBe(0);
            expect(story.exportedLabel("connection_2")).toBe(
                "buys ticket from",
            );
            expect(popupLabelField(story.diagram).value).toBe("pays for");
            const activityAfter = screenCenter(
                hitTarget(story.diagram, "connection_2"),
            );
            const popupAfter = screenCenter(activityPopup(story.diagram)!);
            expect(popupAfter.x - popupBefore.x).toBeCloseTo(
                activityAfter.x - activityBefore.x,
                0,
            );
            expect(popupAfter.y - popupBefore.y).toBeCloseTo(
                activityAfter.y - activityBefore.y,
                0,
            );
        });
    });
});
