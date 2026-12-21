import "diagram-js/assets/diagram-js.css";
import "../../../styles.scss";

import { afterEach, describe, expect, it, vi } from "vitest";
import type { Injector, ModuleDeclaration } from "didi";
import type CommandStack from "diagram-js/lib/command/CommandStack";
import type Canvas from "diagram-js/lib/core/Canvas";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type EventBus from "diagram-js/lib/core/EventBus";
import type Clipboard from "diagram-js/lib/features/clipboard/Clipboard";
import type ContextPad from "diagram-js/lib/features/context-pad/ContextPad";
import type PopupMenu from "diagram-js/lib/features/popup-menu/PopupMenu";
import type Selection from "diagram-js/lib/features/selection/Selection";
import type {
    Element as CanvasElement,
    Shape,
} from "diagram-js/lib/model/Types";

import { aStory } from "../../../__tests__/builders/aStory";
import {
    createTestDiagram,
    type TestDiagram,
} from "../../../__tests__/helpers/createTestDiagram";
import { importFixture } from "../../../__tests__/helpers/importFixture";
import {
    centreOf,
    clickOn,
    clientPointOf,
    pressOn,
    primaryModifier,
    type ClientPoint,
    type HeldPointer,
} from "../../../__tests__/helpers/pointer";
import { windowErrors } from "../../../__tests__/helpers/windowErrors";
import type { EgonEventName } from "../../service/EgonClient";
import type { DomainStoryPropertiesService } from "../../service/DomainStoryPropertiesService";
import type {
    ColorPickerHandle,
    ColorPickerProvider,
    ColorPickerRequest,
} from "../../service/ColorPickerProvider";
import type { DomainStoryModeling } from "../modeling/DomainStoryModeling";
import type { DomainStoryDocument } from "../../../story/domain/DomainStoryDocument";

/**
 * What an `EgonClient` host sees of an import applied in place (ADR ARC-8):
 * the canvas element, its focus, its key binding and the injector stay, the
 * history is emptied without an event, a held gesture ends while a pan goes
 * on, and the fallbacks keep the user's document. Browser tier (ADR TST-2):
 * every case imports into a real canvas and drives diagram-js's own pointer
 * and key handling with DOM events.
 */

/** Further than Dragging's threshold of 5 px. */
const PAST_DRAG_THRESHOLD = 40;

const ALL_EVENTS: readonly EgonEventName[] = [
    "story.changed",
    "viewport.changed",
    "icons.changed",
    "labels.changed",
    "replay.changed",
    "import.repaired",
];

function story(title: string, prefix = "first"): DomainStoryDocument {
    return aStory()
        .titled(title)
        .actor(`${prefix}_actor`, { label: "Alice", at: { x: 200, y: 200 } })
        .workObject(`${prefix}_invoice`, {
            label: "Invoice",
            at: { x: 450, y: 200 },
        })
        .activity(`${prefix}_actor`, `${prefix}_invoice`, {
            id: `${prefix}_writes`,
            label: "writes",
            number: 1,
        })
        .toDocument({});
}

function groupStory(title: string): DomainStoryDocument {
    return aStory()
        .titled(title)
        .group([], {
            id: "group_scope",
            label: "Scope",
            at: { x: 100, y: 100 },
        })
        .toDocument({});
}

function elementIds(diagram: TestDiagram): string[] {
    return (
        diagram.client.export().domainStory.businessObjects as { id: string }[]
    )
        .map(({ id }) => id)
        .sort();
}

function canvasElement(diagram: TestDiagram): SVGSVGElement {
    return diagram.container.querySelector<SVGSVGElement>(
        ".djs-container > svg",
    )!;
}

function press(target: EventTarget, init: KeyboardEventInit): KeyboardEvent {
    const event = new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        ...init,
    });
    target.dispatchEvent(event);
    return event;
}

function select(diagram: TestDiagram, id: string): void {
    const element = diagram.services
        .get<ElementRegistry>("elementRegistry")
        .get(id) as CanvasElement;
    diagram.services.get<Selection>("selection").select(element);
}

function moveBy(diagram: TestDiagram, id: string, dx: number): void {
    const { services } = diagram;
    const shape = services.get<ElementRegistry>("elementRegistry").get(id);
    services
        .get<DomainStoryModeling>("modeling")
        .moveShape(shape as Shape, { x: dx, y: 0 });
}

function commandStackOf(diagram: TestDiagram): CommandStack {
    return diagram.services.get<CommandStack>("commandStack");
}

/** Counts every host event, so a case can assert exactly what fired. */
function countHostEvents(diagram: TestDiagram): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const name of ALL_EVENTS) {
        counts[name] = 0;
        diagram.client.on(name, (() => {
            counts[name] += 1;
        }) as never);
    }
    return counts;
}

function noHostEvents(): Record<string, number> {
    return Object.fromEntries(ALL_EVENTS.map((name) => [name, 0]));
}

interface SessionRecord {
    readonly injector: Injector;
    clears: number;
    destroys: number;
}

/**
 * Records every editor session the client builds, and makes drawing fail in
 * the first one, the live session of a client that never fell back, once a
 * case arms it. Rehearsals and fallbacks draw in sessions of their own.
 */
function sessionProbe(): {
    module: ModuleDeclaration;
    sessions: SessionRecord[];
    failInLiveSession: { ids: Set<string>; everyShape: boolean };
} {
    const sessions: SessionRecord[] = [];
    const failInLiveSession = { ids: new Set<string>(), everyShape: false };
    function recordSession(injector: Injector, eventBus: EventBus): void {
        const record: SessionRecord = { injector, clears: 0, destroys: 0 };
        const live = sessions.length === 0;
        sessions.push(record);
        eventBus.on("diagram.clear", () => {
            record.clears += 1;
        });
        eventBus.on("diagram.destroy", () => {
            record.destroys += 1;
        });
        eventBus.on("shape.added", (event: { element: Shape }) => {
            const { id } = event.element;
            if (
                live &&
                !id.startsWith("__implicitroot") &&
                (failInLiveSession.everyShape || failInLiveSession.ids.has(id))
            ) {
                throw new Error(`injected live failure at ${id}`);
            }
        });
    }
    recordSession.$inject = ["injector", "eventBus"];
    return {
        module: { __init__: [recordSession] },
        sessions,
        failInLiveSession,
    };
}

/**
 * An extension module whose `diagram.clear` listener returns a value for as
 * many clears as `stops.remaining` says, as an arrow that forwards a call
 * does. It registers at `priority` on the raw bus, out of the core's reach.
 */
function clearStopper(priority = 1000): {
    module: ModuleDeclaration;
    stops: { remaining: number };
} {
    const stops = { remaining: 0 };
    function stopClear(eventBus: EventBus): void {
        eventBus.on("diagram.clear", priority, () => {
            if (stops.remaining === 0) return undefined;
            stops.remaining -= 1;
            return {};
        });
    }
    stopClear.$inject = ["eventBus"];
    return { module: { __init__: [stopClear] }, stops };
}

interface PendingPicker {
    readonly request: ColorPickerRequest;
    readonly dispose: () => void;
}

function pickerHarness(onDispose: () => void = () => {}): {
    provider: ColorPickerProvider;
    pending: PendingPicker[];
} {
    const pending: PendingPicker[] = [];
    const provider: ColorPickerProvider = (request) => {
        const dispose = vi.fn(onDispose);
        const handle: ColorPickerHandle = {
            result: new Promise<string | null>(() => {}),
            dispose,
        };
        pending.push({ request, dispose });
        return handle;
    };
    return { provider, pending };
}

function openPickerOn(diagram: TestDiagram, id: string): void {
    select(diagram, id);
    const element = diagram.services
        .get<ElementRegistry>("elementRegistry")
        .get(id) as CanvasElement;
    const entry = diagram.services
        .get<ContextPad>("contextPad")
        .getEntries(element)["colorChange"];
    (entry.action as any).click({ clientX: 420, clientY: 180 }, element);
}

function silenceConsoleErrors(): () => void {
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
    return () => errorLog.mockRestore();
}

describe("an import applied in place", () => {
    const diagrams: TestDiagram[] = [];
    let errors: ReturnType<typeof windowErrors> | undefined;

    afterEach(() => {
        errors?.stop();
        errors = undefined;
        diagrams.splice(0).forEach((diagram) => diagram.cleanup());
        vi.unstubAllGlobals();
    });

    async function mount(
        config: Parameters<typeof createTestDiagram>[0] = {},
        modules: ModuleDeclaration[] = [],
    ): Promise<TestDiagram> {
        const diagram = await createTestDiagram(config, modules);
        diagrams.push(diagram);
        return diagram;
    }

    describe("keeps the canvas", () => {
        it("keeps the canvas element, its container and the injector, in the document", async () => {
            const diagram = await mount();
            diagram.client.import(story("before"));
            const svg = canvasElement(diagram);
            const canvasContainer = svg.parentElement;
            const injector = diagram.services.get<Injector>("injector");

            diagram.client.import(story("after", "second"));

            expect(canvasElement(diagram)).toBe(svg);
            expect(svg.isConnected).toBe(true);
            expect(svg.parentElement).toBe(canvasContainer);
            expect(diagram.services.get<Injector>("injector")).toBe(injector);
        });

        it("leaves the focus on a canvas that had it", async () => {
            const diagram = await mount();
            diagram.client.import(story("before"));
            const svg = canvasElement(diagram);
            svg.focus();

            diagram.client.import(story("after", "second"));

            expect(document.activeElement).toBe(svg);
        });

        it("hands extension modules of the live session diagram.clear instead of diagram.destroy, and destroys each rehearsal", async () => {
            const probe = sessionProbe();
            const diagram = await mount({}, [probe.module]);

            diagram.client.import(story("before"));
            diagram.client.import(story("after", "second"));

            const [live, ...rehearsals] = probe.sessions;
            expect({ clears: live!.clears, destroys: live!.destroys }).toEqual({
                clears: 2,
                destroys: 0,
            });
            expect(rehearsals.map(({ destroys }) => destroys)).toEqual([1, 1]);
        });
    });

    describe("after the user copied an element", () => {
        function copyOnTheCanvas(diagram: TestDiagram, id: string): void {
            select(diagram, id);
            const svg = canvasElement(diagram);
            svg.focus();
            press(svg, { key: "c", code: "KeyC", ...primaryModifier() });
            expect(diagram.services.get<Clipboard>("clipboard").isEmpty()).toBe(
                false,
            );
        }

        it("shows only the imported story when its elements have other ids", async () => {
            const diagram = await mount();
            diagram.client.import(story("before"));
            copyOnTheCanvas(diagram, "first_actor");

            diagram.client.import(story("after", "second"));

            expect(elementIds(diagram)).toEqual([
                "second_actor",
                "second_invoice",
                "second_writes",
            ]);
        });

        it("shows the story once when the same story is imported again", async () => {
            const diagram = await mount();
            diagram.client.import(story("before"));
            copyOnTheCanvas(diagram, "first_actor");

            expect(() => diagram.client.import(story("before"))).not.toThrow();

            expect(elementIds(diagram)).toEqual([
                "first_actor",
                "first_invoice",
                "first_writes",
            ]);
        });

        it("hands extension modules of the live session diagram.clear", async () => {
            const probe = sessionProbe();
            const diagram = await mount({}, [probe.module]);
            diagram.client.import(story("before"));
            copyOnTheCanvas(diagram, "first_actor");
            const [live] = probe.sessions;
            const clearsBefore = live!.clears;

            diagram.client.import(story("after", "second"));

            expect(live!.clears - clearsBefore).toBe(1);
        });
    });

    describe("an open popup menu", () => {
        it("opened from the context pad is closed by the import, and nothing reaches the window", async () => {
            const diagram = await mount();
            diagram.client.import(story("before"));
            select(diagram, "first_actor");
            const actor = diagram.services
                .get<ElementRegistry>("elementRegistry")
                .get("first_actor") as CanvasElement;
            const replace = diagram.services
                .get<ContextPad>("contextPad")
                .getEntries(actor)["replace"];
            (replace.action as any).click({ x: 300, y: 200 }, actor);
            const popupMenu = diagram.services.get<PopupMenu>("popupMenu");
            expect(popupMenu.isOpen()).toBe(true);
            errors = windowErrors();

            diagram.client.import(story("after", "second"));
            await diagram.events.flush();

            expect(popupMenu.isOpen()).toBe(false);
            expect(
                diagram.container.querySelector(".djs-popup-parent"),
            ).toBeNull();
            expect(errors.errors).toEqual([]);
        });

        it("closes a popup menu an extension module opened without the context pad", async () => {
            const diagram = await mount();
            diagram.client.import(story("before"));
            const actor = diagram.services
                .get<ElementRegistry>("elementRegistry")
                .get("first_actor") as CanvasElement;
            const popupMenu = diagram.services.get<PopupMenu>("popupMenu");
            popupMenu.open(actor, "ds-replace", { x: 300, y: 200 });
            expect(popupMenu.isOpen()).toBe(true);

            diagram.client.import(story("after", "second"));

            expect(popupMenu.isOpen()).toBe(false);
            expect(
                diagram.container.querySelector(".djs-popup-parent"),
            ).toBeNull();
        });
    });

    describe("over undo and redo history", () => {
        it("fires no story.changed, one icons.changed, and leaves nothing to undo or redo", async () => {
            const diagram = await mount();
            diagram.client.import(story("before"));
            moveBy(diagram, "first_actor", 20);
            moveBy(diagram, "first_actor", 20);
            commandStackOf(diagram).undo();
            await diagram.events.flush();
            const counts = countHostEvents(diagram);

            diagram.client.import(story("after", "second"));
            await diagram.events.flush();

            expect(counts["story.changed"]).toBe(0);
            expect(counts["icons.changed"]).toBe(1);
            expect(commandStackOf(diagram).canUndo()).toBe(false);
            expect(commandStackOf(diagram).canRedo()).toBe(false);
        });
    });

    describe("keys", () => {
        it("Delete on the canvas captured before the import removes the selected element", async () => {
            const diagram = await mount();
            diagram.client.import(story("before"));
            const svg = canvasElement(diagram);

            diagram.client.import(story("after", "second"));
            select(diagram, "second_invoice");
            svg.focus();
            press(svg, { key: "Delete", code: "Delete" });

            expect(elementIds(diagram)).toEqual(["second_actor"]);
        });

        it.each([
            ["a button", () => document.createElement("button")],
            ["an input", () => document.createElement("input")],
        ])(
            "on %s next to the canvas reach the page unprevented and leave the story alone",
            async (_name, createControl) => {
                const diagram = await mount();
                diagram.client.import(story("before"));
                const svg = canvasElement(diagram);
                diagram.client.import(story("after", "second"));
                select(diagram, "second_invoice");
                const control = createControl();
                svg.parentElement!.appendChild(control);
                control.focus();
                const before = JSON.stringify(diagram.client.export());
                const reachedThePage: KeyboardEvent[] = [];
                const recordKey = (event: KeyboardEvent) =>
                    reachedThePage.push(event);
                window.addEventListener("keydown", recordKey);

                try {
                    await diagram.events.none("story.changed", () => {
                        const pressed = [
                            { key: "Backspace", code: "Backspace" },
                            { key: "Delete", code: "Delete" },
                            { key: "z", code: "KeyZ", ctrlKey: true },
                            { key: "a", code: "KeyA", ctrlKey: true },
                            { key: "s", code: "KeyS" },
                            { key: "Escape", code: "Escape" },
                        ].map((init) => press(control, init));

                        expect(reachedThePage).toEqual(pressed);
                        expect(
                            pressed.map((event) => event.defaultPrevented),
                        ).toEqual([false, false, false, false, false, false]);
                    });
                } finally {
                    window.removeEventListener("keydown", recordKey);
                    control.remove();
                }
                expect(JSON.stringify(diagram.client.export())).toBe(before);
            },
        );
    });

    describe("a held gesture", () => {
        async function holdAMoveOf(
            diagram: TestDiagram,
            id: string,
        ): Promise<HeldPointer> {
            const hit = diagram.container.querySelector(
                `[data-element-id="${id}"] .djs-hit`,
            )!;
            const at = centreOf(hit);
            const pointer = pressOn(hit, at);
            pointer.moveTo({
                clientX: at.clientX + PAST_DRAG_THRESHOLD,
                clientY: at.clientY + PAST_DRAG_THRESHOLD,
            });
            return pointer;
        }

        function holdACreateFromThePalette(diagram: TestDiagram): HeldPointer {
            const pointer = clickOn(
                diagram.container.querySelector(
                    '.djs-palette [data-action="domainStory-group"]',
                )!,
            );
            const canvas = diagram.services.get<Canvas>("canvas");
            pointer.moveTo(
                clientPointOf(canvas, { x: 300, y: 450 }),
                rootGraphics(diagram),
            );
            return pointer;
        }

        function rootGraphics(diagram: TestDiagram): Element {
            const canvas = diagram.services.get<Canvas>("canvas");
            return diagram.services
                .get<ElementRegistry>("elementRegistry")
                .getGraphics(canvas.getRootElement()) as unknown as Element;
        }

        function rejectedStory(): DomainStoryDocument {
            return { domainStory: { businessObjects: "not a list" } } as never;
        }

        it("ends a held move: its release raises no error and the export is the imported document", async () => {
            const diagram = await mount();
            diagram.client.import(story("before"));
            const pointer = await holdAMoveOf(diagram, "first_actor");
            errors = windowErrors();
            const imported = story("after", "second");

            await diagram.events.none("story.changed", () => {
                diagram.client.import(imported);
                pointer.release();
            });

            expect(errors.errors).toEqual([]);
            expect(diagram.client.export()).toEqual(imported);
        });

        it("ends a held create from the palette: its release raises no error and the export is the imported document", async () => {
            const diagram = await mount();
            diagram.client.import(story("before"));
            const pointer = holdACreateFromThePalette(diagram);
            errors = windowErrors();
            const imported = story("after", "second");

            await diagram.events.none("story.changed", () => {
                diagram.client.import(imported);
                pointer.moveTo(
                    clientPointOf(diagram.services.get<Canvas>("canvas"), {
                        x: 320,
                        y: 450,
                    }),
                    rootGraphics(diagram),
                );
                pointer.release();
            });

            expect(errors.errors).toEqual([]);
            expect(diagram.client.export()).toEqual(imported);
        });

        it("leaves a held create running when the text is rejected, and its drop adds the element", async () => {
            const diagram = await mount();
            diagram.client.import(story("before"));
            const pointer = holdACreateFromThePalette(diagram);
            errors = windowErrors();

            expect(() => diagram.client.import(rejectedStory())).toThrow();
            const changed = diagram.events.next("story.changed");
            pointer.release();
            await changed;

            expect(errors.errors).toEqual([]);
            expect(elementIds(diagram)).toHaveLength(4);
        });
    });

    describe("a running pan", () => {
        const HOST_VIEW = { x: 500, y: 400, width: 800, height: 600 };

        function emptyCanvasPoint(diagram: TestDiagram): ClientPoint {
            return clientPointOf(diagram.services.get<Canvas>("canvas"), {
                x: 700,
                y: 500,
            });
        }

        function step(at: ClientPoint, distance: number): ClientPoint {
            return {
                clientX: at.clientX + distance,
                clientY: at.clientY + distance,
            };
        }

        function rootGraphics(diagram: TestDiagram): Element {
            const canvas = diagram.services.get<Canvas>("canvas");
            return diagram.services
                .get<ElementRegistry>("elementRegistry")
                .getGraphics(canvas.getRootElement()) as unknown as Element;
        }

        it.each([
            ["on the empty canvas", () => ({})],
            ["with the hand tool", primaryModifier],
        ])(
            "%s goes on from the view the host sets after the import",
            async (_name, modifiers) => {
                const diagram = await mount();
                diagram.client.import(story("before"));
                const at = emptyCanvasPoint(diagram);
                const pointer = pressOn(rootGraphics(diagram), at, modifiers());
                pointer.moveTo(step(at, PAST_DRAG_THRESHOLD));
                errors = windowErrors();

                diagram.client.import(story("after", "second"));
                diagram.client.setViewport(HOST_VIEW);
                pointer.moveTo(step(at, PAST_DRAG_THRESHOLD + 20));
                pointer.release();

                expect(errors.errors).toEqual([]);
                expect(diagram.client.getViewport()).toEqual({
                    ...HOST_VIEW,
                    x: HOST_VIEW.x - 20,
                    y: HOST_VIEW.y - 20,
                });
            },
        );

        it("with the hand tool held by Space goes on from the view the host sets after the import", async () => {
            const diagram = await mount();
            diagram.client.import(story("before"));
            const svg = canvasElement(diagram);
            const at = emptyCanvasPoint(diagram);
            svg.focus();
            svg.dispatchEvent(
                new MouseEvent("mousemove", { bubbles: true, ...at }),
            );
            press(svg, { key: " ", code: "Space" });
            document.dispatchEvent(
                new MouseEvent("mousemove", {
                    bubbles: true,
                    ...step(at, PAST_DRAG_THRESHOLD),
                }),
            );
            errors = windowErrors();

            diagram.client.import(story("after", "second"));
            diagram.client.setViewport(HOST_VIEW);
            document.dispatchEvent(
                new MouseEvent("mousemove", {
                    bubbles: true,
                    ...step(at, PAST_DRAG_THRESHOLD + 20),
                }),
            );
            svg.dispatchEvent(
                new KeyboardEvent("keyup", {
                    key: " ",
                    code: "Space",
                    bubbles: true,
                }),
            );

            expect(errors.errors).toEqual([]);
            expect(diagram.client.getViewport()).toEqual({
                ...HOST_VIEW,
                x: HOST_VIEW.x - 20,
                y: HOST_VIEW.y - 20,
            });
        });
    });

    describe("that throws in the live session", () => {
        it("draws the previous document again in the same canvas, with its version, fires nothing and rejects", async () => {
            const probe = sessionProbe();
            const diagram = await mount({}, [probe.module]);
            diagram.client.import(
                importFixture<DomainStoryDocument>(
                    "dst_export_version_2_2_0.json",
                ),
            );
            const properties = (): DomainStoryPropertiesService =>
                diagram.services.get("domainStoryPropertiesService");
            const firstId = elementIds(diagram)[0]!;
            moveBy(diagram, firstId, 20);
            await diagram.events.flush();
            const before = JSON.stringify(diagram.client.export());
            const version = properties().getVersion();
            const svg = canvasElement(diagram);
            const counts = countHostEvents(diagram);
            probe.failInLiveSession.ids.add("second_actor");

            const restoreConsole = silenceConsoleErrors();
            try {
                expect(() =>
                    diagram.client.import(story("after", "second")),
                ).toThrow("injected live failure at second_actor");
            } finally {
                restoreConsole();
            }
            await diagram.events.flush();

            expect(version).toBe("2.2.0");
            expect(JSON.stringify(diagram.client.export())).toBe(before);
            expect(properties().getVersion()).toBe("2.2.0");
            expect(canvasElement(diagram)).toBe(svg);
            expect(counts).toEqual(noHostEvents());
        });

        it("closes the open color-picker request when it draws the previous document again", async () => {
            const probe = sessionProbe();
            const picker = pickerHarness();
            const diagram = await mount({ colorPicker: picker.provider }, [
                probe.module,
            ]);
            diagram.client.import(groupStory("before"));
            openPickerOn(diagram, "group_scope");
            probe.failInLiveSession.ids.add("second_actor");

            const restoreConsole = silenceConsoleErrors();
            try {
                expect(() =>
                    diagram.client.import(story("after", "second")),
                ).toThrow("injected live failure at second_actor");
            } finally {
                restoreConsole();
            }

            expect(picker.pending[0]!.request.signal.aborted).toBe(true);
            expect(picker.pending[0]!.dispose).toHaveBeenCalledTimes(1);
            expect(diagram.client.export().domainStory.title).toBe("before");
        });

        it("stops a running replay when it draws the previous document again, tells the host once and leaves no element hidden or marked", async () => {
            const probe = sessionProbe();
            const diagram = await mount({}, [probe.module]);
            diagram.client.import(story("before"));
            expect(diagram.client.startReplay().active).toBe(true);
            expect(
                diagram.container.querySelectorAll(
                    ".egon-replay-hidden, .egon-replay-current",
                ).length,
            ).toBeGreaterThan(0);
            await diagram.events.flush();
            const replayChanges: { active: boolean }[] = [];
            diagram.client.on("replay.changed", (state) =>
                replayChanges.push({ active: state.active }),
            );
            probe.failInLiveSession.ids.add("second_actor");

            const restoreConsole = silenceConsoleErrors();
            try {
                expect(() =>
                    diagram.client.import(story("after", "second")),
                ).toThrow("injected live failure at second_actor");
            } finally {
                restoreConsole();
            }
            await diagram.events.flush();

            expect(diagram.client.export().domainStory.title).toBe("before");
            expect(diagram.client.getReplayState().active).toBe(false);
            expect(replayChanges).toEqual([{ active: false }]);
            expect(
                diagram.container.querySelectorAll(
                    ".egon-replay-hidden, .egon-replay-current",
                ),
            ).toHaveLength(0);
        });

        it("promotes a session built from the previous document when drawing it again throws too, and rejects", async () => {
            const probe = sessionProbe();
            const reported = vi.fn();
            vi.stubGlobal("reportError", reported);
            const diagram = await mount({}, [probe.module]);
            diagram.client.import(story("before"));
            moveBy(diagram, "first_actor", 20);
            await diagram.events.flush();
            const before = JSON.stringify(diagram.client.export());
            const svg = canvasElement(diagram);
            probe.failInLiveSession.everyShape = true;

            expect(() =>
                diagram.client.import(story("after", "second")),
            ).toThrow("injected live failure at second_actor");
            await diagram.events.flush();

            expect(JSON.stringify(diagram.client.export())).toBe(before);
            expect(canvasElement(diagram)).not.toBe(svg);
            expect(svg.isConnected).toBe(false);
            expect(probe.sessions[0]!.destroys).toBe(1);
            expect(
                document.querySelector("[data-egon-import-candidate]"),
            ).toBeNull();
            expect(reported).toHaveBeenCalledWith(
                expect.objectContaining({
                    message: "injected live failure at first_actor",
                }),
            );
            const changed = diagram.events.next("story.changed");
            moveBy(diagram, "first_actor", 20);
            await changed;
        });
    });

    describe("whose clear an extension module stops", () => {
        const STOPPED_CLEAR = "An extension module stopped diagram.clear";

        it("rejects and shows the previous story in a session built from it, when the module stops every clear", async () => {
            const stopper = clearStopper();
            const reported = vi.fn();
            vi.stubGlobal("reportError", reported);
            const diagram = await mount({}, [stopper.module]);
            diagram.client.import(story("before"));
            moveBy(diagram, "first_actor", 20);
            await diagram.events.flush();
            const before = JSON.stringify(diagram.client.export());
            const svg = canvasElement(diagram);
            stopper.stops.remaining = Infinity;

            expect(() =>
                diagram.client.import(story("after", "second")),
            ).toThrow(STOPPED_CLEAR);
            await diagram.events.flush();

            expect(JSON.stringify(diagram.client.export())).toBe(before);
            expect(canvasElement(diagram)).not.toBe(svg);
            expect(reported).toHaveBeenCalledWith(
                expect.objectContaining({
                    message: expect.stringContaining(STOPPED_CLEAR),
                }),
            );
        });

        it("rejects and draws the previous story again in the same canvas, when the module stops only the first clear", async () => {
            const stopper = clearStopper();
            const diagram = await mount({}, [stopper.module]);
            diagram.client.import(story("before"));
            const before = JSON.stringify(diagram.client.export());
            const svg = canvasElement(diagram);
            stopper.stops.remaining = 1;

            expect(() =>
                diagram.client.import(story("after", "second")),
            ).toThrow(STOPPED_CLEAR);
            await diagram.events.flush();

            expect(JSON.stringify(diagram.client.export())).toBe(before);
            expect(canvasElement(diagram)).toBe(svg);
        });

        it("rejects when the module stops the clear only after the canvas emptied, because a later module's reset may have been skipped", async () => {
            const stopper = clearStopper(1);
            const diagram = await mount({}, [stopper.module]);
            diagram.client.import(story("before"));
            const before = JSON.stringify(diagram.client.export());
            stopper.stops.remaining = 1;

            expect(() =>
                diagram.client.import(story("after", "second")),
            ).toThrow(STOPPED_CLEAR);

            expect(JSON.stringify(diagram.client.export())).toBe(before);
        });

        it("rejects the first import into a new client too, which then shows no story", async () => {
            const stopper = clearStopper();
            vi.stubGlobal("reportError", vi.fn());
            const diagram = await mount({}, [stopper.module]);
            stopper.stops.remaining = Infinity;

            expect(() => diagram.client.import(story("before"))).toThrow(
                STOPPED_CLEAR,
            );

            expect(elementIds(diagram)).toEqual([]);
        });
    });

    describe("requested while a command runs", () => {
        it("takes the swap from a color-picker dispose inside the command that removes its element, and the command finishes without an error", async () => {
            const host: { diagram?: TestDiagram } = {};
            const imported = story("after", "second");
            const reported = vi.fn();
            vi.stubGlobal("reportError", reported);
            const picker = pickerHarness(() =>
                host.diagram!.client.import(imported),
            );
            const diagram = await mount({ colorPicker: picker.provider });
            host.diagram = diagram;
            diagram.client.import(groupStory("before"));
            const svg = canvasElement(diagram);
            const modeling =
                diagram.services.get<DomainStoryModeling>("modeling");
            const group = diagram.services
                .get<ElementRegistry>("elementRegistry")
                .get("group_scope") as Shape;
            openPickerOn(diagram, "group_scope");
            errors = windowErrors();

            expect(() => modeling.removeShape(group)).not.toThrow();
            await diagram.events.flush();

            expect(picker.pending[0]!.dispose).toHaveBeenCalledTimes(1);
            expect(reported).not.toHaveBeenCalled();
            expect(errors.errors).toEqual([]);
            expect(diagram.client.export()).toEqual(imported);
            expect(canvasElement(diagram)).not.toBe(svg);
            expect(commandStackOf(diagram).canUndo()).toBe(false);
        });

        /** Replaces the canvas through a swap the import takes inside a command. */
        async function replaceCanvasInsideCommand(
            focus: (svg: SVGSVGElement) => void,
        ): Promise<{ diagram: TestDiagram; previous: SVGSVGElement }> {
            const host: { diagram?: TestDiagram } = {};
            const picker = pickerHarness(() =>
                host.diagram!.client.import(story("after", "second")),
            );
            const diagram = await mount({ colorPicker: picker.provider });
            host.diagram = diagram;
            diagram.client.import(groupStory("before"));
            const previous = canvasElement(diagram);
            const group = diagram.services
                .get<ElementRegistry>("elementRegistry")
                .get("group_scope") as Shape;
            openPickerOn(diagram, "group_scope");
            focus(previous);

            diagram.services
                .get<DomainStoryModeling>("modeling")
                .removeShape(group);

            expect(canvasElement(diagram)).not.toBe(previous);
            return { diagram, previous };
        }

        it("hands the focus to the new canvas when the replaced one had it", async () => {
            const { diagram } = await replaceCanvasInsideCommand((svg) =>
                svg.focus(),
            );

            expect(document.activeElement).toBe(canvasElement(diagram));
        });

        it("leaves the focus where the host put it when the replaced canvas did not have it", async () => {
            const field = document.createElement("input");
            document.body.appendChild(field);
            try {
                await replaceCanvasInsideCommand(() => field.focus());

                expect(document.activeElement).toBe(field);
            } finally {
                field.remove();
            }
        });
    });
});
