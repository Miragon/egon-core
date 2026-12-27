import "diagram-js/assets/diagram-js.css";
import "../../../../styles.scss";

import type { CollaborativeModeler } from "@miragon/modeler-api";
import type { Injector } from "didi";
import type CommandStack from "diagram-js/lib/command/CommandStack";
import type Canvas from "diagram-js/lib/core/Canvas";
import type EventBus from "diagram-js/lib/core/EventBus";
import type EditorActions from "diagram-js/lib/features/editor-actions/EditorActions";
import type KeyboardMove from "diagram-js/lib/navigation/keyboard-move/KeyboardMove";
import type ZoomScroll from "diagram-js/lib/navigation/zoomscroll/ZoomScroll";
import { afterEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";

import { importFixture } from "../../../../__tests__/helpers/importFixture";
import {
    pressOn,
    primaryModifier,
    type HeldPointer,
} from "../../../../__tests__/helpers/pointer";
import { createCollaborativeModeler } from "../../collaborative/createCollaborativeModeler";

/**
 * Whose view change it is, told by the user's input and not by the caller:
 * a call of a host's module or chrome into the session's own `canvas` or
 * `zoomScroll` keeps the interaction the user has open, while the user's
 * wheel, pan and view keys commit the label editor and leave the activity
 * popup where it is (ADR EDT-7).
 *
 * Browser tier (ADR TST-2): every case imports a story into a real canvas,
 * and the view input goes through diagram-js's own wheel, pointer and key
 * handling.
 */

const TYPED = "Moviegoer at noon";
/** Past MoveCanvas's threshold of 15 px and Dragging's of 5 px. */
const PAST_THRESHOLDS = 40;

/** What an extension module reaches in the editor session. */
interface HostServices {
    readonly canvas: Canvas;
    readonly zoomScroll: ZoomScroll;
    readonly keyboardMove: KeyboardMove;
    readonly editorActions: EditorActions;
    readonly eventBus: EventBus;
    readonly commandStack: CommandStack;
}

interface Story {
    readonly modeler: CollaborativeModeler;
    readonly container: HTMLElement;
    readonly host: HostServices;
    /** How often `onContentChanged` was called since the story was shown. */
    contentChanges(): number;
    /** Each time a label editor opened since the story was shown. */
    labelEditorOpenings(): number;
}

type HostCall = readonly [string, (host: HostServices) => unknown];

const BOX = { x: 120, y: 80, width: 640, height: 480 };

const VIEW_CHANGES: readonly HostCall[] = [
    ["canvas.zoom(1.7)", ({ canvas }) => canvas.zoom(1.7)],
    [
        'canvas.zoom("fit-viewport")',
        ({ canvas }) => canvas.zoom("fit-viewport"),
    ],
    ["canvas.viewbox(box)", ({ canvas }) => canvas.viewbox(BOX)],
    ["canvas.scroll(delta)", ({ canvas }) => canvas.scroll({ dx: 30, dy: 20 })],
    [
        "canvas.scrollToElement(id)",
        ({ canvas }) => canvas.scrollToElement("shape_cashier", 400),
    ],
    ["zoomScroll.stepZoom(1)", ({ zoomScroll }) => zoomScroll.stepZoom(1)],
    ["zoomScroll.reset()", ({ zoomScroll }) => zoomScroll.reset()],
    [
        "keyboardMove.moveCanvas(options)",
        ({ keyboardMove }) =>
            keyboardMove.moveCanvas({ direction: "left", speed: 50 }),
    ],
    [
        "the stepZoom editor action from a button",
        ({ editorActions }) => editorActions.trigger("stepZoom", { value: 1 }),
    ],
];

const READS: readonly HostCall[] = [
    ["canvas.zoom()", ({ canvas }) => canvas.zoom()],
    ["canvas.viewbox()", ({ canvas }) => canvas.viewbox()],
    ["canvas.scroll()", ({ canvas }) => canvas.scroll()],
    ["canvas.resized()", ({ canvas }) => canvas.resized()],
];

function hitTarget(story: Story, elementId: string): SVGElement {
    return story.container.querySelector(
        `[data-element-id="${elementId}"] .djs-hit`,
    )!;
}

function labelEditor(story: Story): HTMLElement | null {
    return story.container.querySelector(".djs-direct-editing-content");
}

function activityPopup(story: Story): HTMLElement | null {
    return story.container.querySelector("[data-numbering-popup]");
}

function popupLabelField(story: Story): HTMLInputElement {
    return activityPopup(story)!.querySelector('input[name="label"]')!;
}

function canvasSvg(story: Story): SVGElement {
    return story.container.querySelector<SVGElement>(".djs-container > svg")!;
}

function centre(element: Element): { x: number; y: number } {
    const box = element.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

/** Where the popup lies as seen from its activity. */
function popupFromActivity(story: Story): { x: number; y: number } {
    const popup = activityPopup(story)!.getBoundingClientRect();
    const activity = centre(hitTarget(story, "connection_2"));
    return { x: popup.x - activity.x, y: popup.y - activity.y };
}

async function openLabelEditor(story: Story): Promise<void> {
    await userEvent.dblClick(hitTarget(story, "shape_moviegoer"), {
        force: true,
    } as never);
    await expect.poll(() => labelEditor(story)).not.toBeNull();
    await expect.poll(() => document.activeElement).toBe(labelEditor(story));
    await userEvent.fill(labelEditor(story)!, TYPED);
}

async function openActivityPopup(story: Story): Promise<void> {
    await userEvent.dblClick(hitTarget(story, "connection_2"), {
        force: true,
    } as never);
    await expect.poll(() => activityPopup(story)).not.toBeNull();
    await userEvent.fill(popupLabelField(story), "pays for");
}

function wheel(story: Story, modifiers: WheelEventInit = {}): void {
    const at = centre(story.container);
    canvasSvg(story).dispatchEvent(
        new WheelEvent("wheel", {
            deltaY: 120,
            clientX: at.x,
            clientY: at.y,
            bubbles: true,
            cancelable: true,
            ...modifiers,
        }),
    );
}

function pressKey(story: Story, key: string): void {
    canvasSvg(story).dispatchEvent(
        new KeyboardEvent("keydown", {
            key,
            ...primaryModifier(),
            bubbles: true,
            cancelable: true,
        }),
    );
}

/** A press on the empty background, moved far enough to pan. */
function startPan(story: Story, modifiers = {}): HeldPointer {
    const box = story.container.getBoundingClientRect();
    const at = { clientX: box.right - 200, clientY: box.bottom - 100 };
    const pan = pressOn(canvasSvg(story), at, modifiers);
    pan.moveTo({
        clientX: at.clientX - PAST_THRESHOLDS,
        clientY: at.clientY - PAST_THRESHOLDS,
    });
    return pan;
}

const VIEW_INPUTS: readonly (readonly [string, (story: Story) => void])[] = [
    ["a wheel scroll", (story) => wheel(story)],
    ["a wheel zoom", (story) => wheel(story, { ctrlKey: true })],
    ["a pan on the empty background", (story) => startPan(story).release()],
    [
        "a pan with the hand tool",
        (story) => startPan(story, primaryModifier()).release(),
    ],
    ["the key that zooms in", (story) => pressKey(story, "+")],
    ["the key that zooms out", (story) => pressKey(story, "-")],
    ["the key that resets the zoom", (story) => pressKey(story, "0")],
    ["the key that scrolls", (story) => pressKey(story, "ArrowLeft")],
];

describe("a view change while an interaction is open (browser)", () => {
    const mounted: { modeler: CollaborativeModeler; frame: HTMLElement }[] = [];

    afterEach(async () => {
        await userEvent.cleanup();
        for (const { modeler, frame } of mounted.splice(0)) {
            // The pointer outlives the canvas: parked at its corner, it
            // hovers nothing in the next spec's.
            await userEvent.hover(frame, {
                position: { x: 1, y: 1 },
                force: true,
            } as never);
            modeler.destroy();
            frame.remove();
        }
    });

    async function cinemaStory(): Promise<Story> {
        const sessions: Injector[] = [];
        function captureSession(injector: Injector, eventBus: EventBus): void {
            sessions.push(injector);
            eventBus.on("diagram.destroy", () => {
                sessions.splice(sessions.indexOf(injector), 1);
            });
        }
        captureSession.$inject = ["injector", "eventBus"];

        const modeler = createCollaborativeModeler({
            additionalModules: [{ __init__: [captureSession] }],
        });
        const container = document.createElement("div");
        container.style.width = "800px";
        container.style.height = "600px";
        document.body.appendChild(container);
        mounted.push({ modeler, frame: container });
        modeler.attachTo(container);
        await modeler.importText(
            JSON.stringify(importFixture("egn_cinema_story.egn.json")),
        );
        // Away from every view the cases ask for.
        modeler.setViewState({ x: -20, y: -10, width: 1000, height: 750 });

        const session = sessions[0]!;
        const host: HostServices = {
            canvas: session.get("canvas"),
            zoomScroll: session.get("zoomScroll"),
            keyboardMove: session.get("keyboardMove"),
            editorActions: session.get("editorActions"),
            eventBus: session.get("eventBus"),
            commandStack: session.get("commandStack"),
        };
        let contentChanges = 0;
        modeler.onContentChanged(() => {
            contentChanges += 1;
        });
        let openings = 0;
        host.eventBus.on("directEditing.activate", () => {
            openings += 1;
        });
        return {
            modeler,
            container,
            host,
            contentChanges: () => contentChanges,
            labelEditorOpenings: () => openings,
        };
    }

    describe("that a host's module makes through the session's services", () => {
        it.each(VIEW_CHANGES)(
            "%s keeps the label editor open at its element, with its input and its caret",
            async (_, change) => {
                const story = await cinemaStory();
                const saved = story.modeler.exportText();
                await openLabelEditor(story);
                await userEvent.keyboard("{ArrowLeft}".repeat(7));
                const view = story.modeler.getViewState();

                change(story.host);

                expect(story.modeler.getViewState()).not.toEqual(view);
                expect(labelEditor(story)?.innerText).toBe(TYPED);
                expect(centre(labelEditor(story)!).x).toBeCloseTo(
                    centre(hitTarget(story, "shape_moviegoer")).x,
                    0,
                );
                expect(story.modeler.exportText()).toBe(saved);
                expect(story.contentChanges()).toBe(0);
                expect(document.activeElement).toBe(labelEditor(story));
                await userEvent.keyboard("today ");
                expect(labelEditor(story)?.innerText).toBe(
                    "Moviegoer today at noon",
                );
            },
        );

        it.each(VIEW_CHANGES)(
            "%s keeps the activity popup open at its activity, with its input",
            async (_, change) => {
                const story = await cinemaStory();
                const saved = story.modeler.exportText();
                await openActivityPopup(story);
                const placed = popupFromActivity(story);
                const view = story.modeler.getViewState();

                change(story.host);

                expect(story.modeler.getViewState()).not.toEqual(view);
                expect(popupLabelField(story).value).toBe("pays for");
                expect(document.activeElement).toBe(popupLabelField(story));
                const placedAgain = popupFromActivity(story);
                expect(placedAgain.x).toBeCloseTo(placed.x, 0);
                expect(placedAgain.y).toBeCloseTo(placed.y, 0);
                expect(story.modeler.exportText()).toBe(saved);
                expect(story.contentChanges()).toBe(0);
            },
        );

        it.each(READS)(
            "%s, which changes no view, leaves the open interaction as it is",
            async (_, read) => {
                const story = await cinemaStory();
                await openLabelEditor(story);
                read(story.host);
                expect(labelEditor(story)?.innerText).toBe(TYPED);
                expect(story.labelEditorOpenings()).toBe(1);
                await userEvent.keyboard("{Escape}");

                await openActivityPopup(story);
                const popup = activityPopup(story);
                read(story.host);
                expect(activityPopup(story)).toBe(popup);
                expect(popupLabelField(story).value).toBe("pays for");
            },
        );

        it.each([
            VIEW_CHANGES[5]!,
            [
                "setViewState",
                (_: HostServices, story: Story) =>
                    story.modeler.setViewState(BOX),
            ],
            [
                "elements.reveal",
                (_: HostServices, story: Story) =>
                    story.modeler.elements!.reveal("shape_cashier"),
            ],
        ] as [string, (host: HostServices, story: Story) => unknown][])(
            "%s reopens the label editor once",
            async (_, change) => {
                const story = await cinemaStory();
                story.modeler.setViewState({
                    x: 50,
                    y: 150,
                    width: 400,
                    height: 300,
                });
                await openLabelEditor(story);

                change(story.host, story);

                expect(labelEditor(story)?.innerText).toBe(TYPED);
                expect(story.labelEditorOpenings()).toBe(2);
            },
        );

        it("moves the activity popup back to its activity also while the user holds a pan", async () => {
            const story = await cinemaStory();
            await openActivityPopup(story);
            const placed = popupFromActivity(story);
            const pan = startPan(story);
            expect(popupFromActivity(story)).not.toEqual(placed);

            story.host.canvas.scroll({ dx: 30, dy: 20 });

            const placedAgain = popupFromActivity(story);
            expect(placedAgain.x).toBeCloseTo(placed.x, 0);
            expect(placedAgain.y).toBeCloseTo(placed.y, 0);
            expect(popupLabelField(story).value).toBe("pays for");
            pan.release();
        });

        it("counts as the host's again once the user's wheel was handled", async () => {
            const story = await cinemaStory();
            await openActivityPopup(story);
            const placed = popupFromActivity(story);
            wheel(story);
            expect(popupFromActivity(story)).not.toEqual(placed);

            story.host.canvas.scroll({ dx: 30, dy: 20 });

            const placedAgain = popupFromActivity(story);
            expect(placedAgain.x).toBeCloseTo(placed.x, 0);
            expect(placedAgain.y).toBeCloseTo(placed.y, 0);
        });

        it.each([
            ["label editor", openLabelEditor, 400],
            ["label editor", openLabelEditor, 1500],
            ["activity popup", openActivityPopup, 600],
            ["activity popup", openActivityPopup, 1500],
        ])(
            "scrolls neither the host's page nor the canvas to the %s it reopens (%#)",
            async (_, open, dx) => {
                const story = await cinemaStory();
                await open(story);
                const canvas = canvasSvg(story).parentElement!;
                const scrolled = (): number[] => [
                    window.scrollX,
                    window.scrollY,
                    canvas.scrollLeft,
                    canvas.scrollTop,
                ];
                const before = scrolled();

                story.host.canvas.scroll({ dx, dy: 0 });
                await new Promise((resolve) => setTimeout(resolve, 0));

                expect(scrolled()).toEqual(before);
            },
        );

        it("keeps the label editor at its element when a module scrolls that element back into view", async () => {
            const story = await cinemaStory();
            story.host.eventBus.on(
                "directEditing.activate",
                ({ active }: { active: { element: Element } }) => {
                    story.host.canvas.scrollToElement(
                        active.element as never,
                        100,
                    );
                },
            );
            await openLabelEditor(story);
            const element = hitTarget(story, "shape_moviegoer");
            const shownAt = centre(element).x;

            story.host.canvas.scroll({ dx: -600, dy: 0 });

            expect(labelEditor(story)?.innerText).toBe(TYPED);
            expect(centre(element).x).toBeGreaterThan(shownAt - 600);
            expect(centre(labelEditor(story)!).x).toBeCloseTo(
                centre(element).x,
                0,
            );
            expect(story.contentChanges()).toBe(0);
        });

        it("keeps the label editor whose commit failed at its element", async () => {
            const story = await cinemaStory();
            await openLabelEditor(story);
            story.host.eventBus.once(
                "commandStack.element.updateLabel.preExecute",
                () => {
                    throw new Error("a host's listener fails");
                },
            );
            // A popup menu that opens commits the label editor.
            expect(() => story.host.eventBus.fire("popupMenu.open")).toThrow(
                "a host's listener fails",
            );

            story.host.canvas.scroll({ dx: 100, dy: 0 });

            expect(labelEditor(story)?.innerText).toBe(TYPED);
            expect(centre(labelEditor(story)!).x).toBeCloseTo(
                centre(hitTarget(story, "shape_moviegoer")).x,
                0,
            );
        });

        it.each([
            ["label editor", openLabelEditor],
            ["activity popup", openActivityPopup],
        ])(
            "reopens no %s when a listener to the view change destroys the client",
            async (_, open) => {
                const story = await cinemaStory();
                await open(story);
                story.host.eventBus.once("canvas.viewbox.changed", () => {
                    story.modeler.destroy();
                });

                expect(() => story.host.canvas.zoom(1.7)).not.toThrow();

                expect(labelEditor(story)).toBeNull();
                expect(activityPopup(story)).toBeNull();
            },
        );

        it("keeps the label editor open when the view change fails", async () => {
            const story = await cinemaStory();
            await openLabelEditor(story);
            story.host.eventBus.on("canvas.viewbox.changing", () => {
                throw new Error("a host's listener fails");
            });

            expect(() => story.host.canvas.zoom(1.7)).toThrow(
                "a host's listener fails",
            );

            expect(labelEditor(story)?.innerText).toBe(TYPED);
        });
    });

    describe("that the user makes", () => {
        it.each(VIEW_INPUTS)(
            "with %s commits the open label editor",
            async (_, input) => {
                const story = await cinemaStory();
                await openLabelEditor(story);
                const view = story.modeler.getViewState();

                input(story);

                expect(story.modeler.getViewState()).not.toEqual(view);
                expect(labelEditor(story)).toBeNull();
                expect(story.contentChanges()).toBe(1);
                expect(story.modeler.exportText()).toContain(TYPED);
            },
        );

        it.each(VIEW_INPUTS)(
            "with %s leaves the open activity popup where it is",
            async (_, input) => {
                const story = await cinemaStory();
                await openActivityPopup(story);
                const popup = activityPopup(story)!;
                const popupWas = popup.getBoundingClientRect();
                const view = story.modeler.getViewState();

                input(story);

                expect(story.modeler.getViewState()).not.toEqual(view);
                expect(activityPopup(story)).toBe(popup);
                expect(popup.getBoundingClientRect()).toEqual(popupWas);
            },
        );
    });

    describe("that a host makes while the user closes the interaction", () => {
        const CLOSING_EVENTS = [
            "directEditing.complete",
            "directEditing.cancel",
            "directEditing.deactivate",
            "elements.changed",
            "commandStack.changed",
        ];

        function zoomOn(story: Story, events: string[]): void {
            story.host.eventBus.on(events, () => {
                story.host.canvas.zoom(1.7);
            });
        }

        it("reopens no label editor the user committed", async () => {
            const story = await cinemaStory();
            await openLabelEditor(story);
            zoomOn(story, CLOSING_EVENTS);

            await userEvent.keyboard("{Enter}");

            expect(labelEditor(story)).toBeNull();
            expect(story.labelEditorOpenings()).toBe(1);
            expect(story.contentChanges()).toBe(1);
            expect(story.modeler.exportText()).toContain(TYPED);
        });

        it("reopens no label editor the user cancelled", async () => {
            const story = await cinemaStory();
            await openLabelEditor(story);
            zoomOn(story, CLOSING_EVENTS);

            await userEvent.keyboard("{Escape}");

            expect(labelEditor(story)).toBeNull();
            expect(story.labelEditorOpenings()).toBe(1);
            expect(story.contentChanges()).toBe(0);
        });

        it("reopens no label editor that the user's wheel committed", async () => {
            const story = await cinemaStory();
            await openLabelEditor(story);
            zoomOn(story, CLOSING_EVENTS);

            wheel(story);

            expect(labelEditor(story)).toBeNull();
            expect(story.labelEditorOpenings()).toBe(1);
            expect(story.contentChanges()).toBe(1);
        });

        it("reopens no activity popup the user confirmed", async () => {
            const story = await cinemaStory();
            await openActivityPopup(story);
            const asked: unknown[] = [];
            story.host.eventBus.on("activityPopup.open.allowed", () => {
                asked.push("reopened");
            });
            zoomOn(story, CLOSING_EVENTS);

            await userEvent.keyboard("{Enter}");

            expect(activityPopup(story)).toBeNull();
            expect(asked).toEqual([]);
            expect(story.contentChanges()).toBe(1);
            story.host.commandStack.undo();
            expect(story.host.commandStack.canUndo()).toBe(false);
        });

        it("reopens no activity popup the user cancelled", async () => {
            const story = await cinemaStory();
            await openActivityPopup(story);
            const asked: unknown[] = [];
            story.host.eventBus.on("activityPopup.open.allowed", () => {
                asked.push("reopened");
            });
            story.container.addEventListener("focusout", () =>
                story.host.canvas.zoom(1.7),
            );

            await userEvent.keyboard("{Escape}");

            expect(activityPopup(story)).toBeNull();
            expect(asked).toEqual([]);
            expect(story.contentChanges()).toBe(0);
        });
    });

    describe("that a host makes while the user's key does something else than change the view", () => {
        it("keeps the label editor that E opens", async () => {
            const story = await cinemaStory();
            story.host.eventBus.on("directEditing.activate", () => {
                story.host.canvas.scrollToElement("shape_cashier", 400);
            });
            await userEvent.click(hitTarget(story, "shape_moviegoer"), {
                force: true,
            } as never);
            const view = story.modeler.getViewState();

            await userEvent.keyboard("e");

            expect(story.modeler.getViewState()).not.toEqual(view);
            expect(labelEditor(story)?.innerText).toBe("Moviegoer");
            expect(centre(labelEditor(story)!).x).toBeCloseTo(
                centre(hitTarget(story, "shape_moviegoer")).x,
                0,
            );
        });

        it("moves the activity popup with its activity when a key undoes a change", async () => {
            const story = await cinemaStory();
            await openLabelEditor(story);
            await userEvent.keyboard("{Enter}");
            await openActivityPopup(story);
            const placed = popupFromActivity(story);
            story.host.eventBus.on("commandStack.changed", () => {
                story.host.canvas.scroll({ dx: 50, dy: 0 });
            });
            const view = story.modeler.getViewState();

            pressKey(story, "z");

            expect(story.modeler.getViewState()).not.toEqual(view);
            expect(popupLabelField(story).value).toBe("pays for");
            expect(popupFromActivity(story).x).toBeCloseTo(placed.x, 0);
        });
    });

    it("that a host makes each time a label editor opens ends with the editor open at its element", async () => {
        const story = await cinemaStory();
        story.host.eventBus.on("directEditing.activate", () => {
            story.host.canvas.scrollToElement("shape_cashier", 400);
        });

        await openLabelEditor(story);

        expect(labelEditor(story)?.innerText).toBe(TYPED);
        expect(centre(labelEditor(story)!).x).toBeCloseTo(
            centre(hitTarget(story, "shape_moviegoer")).x,
            0,
        );
        expect(story.contentChanges()).toBe(0);
    });
});
