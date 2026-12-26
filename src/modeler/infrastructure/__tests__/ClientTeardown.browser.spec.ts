import "diagram-js/assets/diagram-js.css";
import "../../../styles.scss";

import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ModuleDeclaration } from "didi";
import type CommandStack from "diagram-js/lib/command/CommandStack";
import type Canvas from "diagram-js/lib/core/Canvas";
import type EventBus from "diagram-js/lib/core/EventBus";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type Dragging from "diagram-js/lib/features/dragging/Dragging";
import type Selection from "diagram-js/lib/features/selection/Selection";

import { aStory } from "../../../__tests__/builders/aStory";
import {
    createTestDiagram,
    type TestDiagram,
} from "../../../__tests__/helpers/createTestDiagram";
import {
    centreOf,
    pressOn,
    type ClientPoint,
} from "../../../__tests__/helpers/pointer";
import { windowErrors } from "../../../__tests__/helpers/windowErrors";
import type { DomainStoryDocument } from "../../../story/domain/DomainStoryDocument";

/**
 * `client.destroy()` releases the whole editor session, whatever an
 * extension module's listener does to `diagram.destroy` and whatever the
 * user has open at that moment: no listener stays on any session's bus,
 * nothing the user does on the page afterwards runs a command or throws,
 * and nothing the page keeps (the document, the window, the host's
 * container, a timer) keeps the session reachable (ADR ARC-6, ARC-10).
 * Browser tier (ADR TST-2): every case drives diagram-js's own bus,
 * pointer handling and teardown on a real canvas.
 */

/** Further than Dragging's threshold of 5 px. */
const PAST_DRAG_THRESHOLD = 40;

interface DestroyStop {
    readonly name: string;
    readonly modules: ModuleDeclaration[];
    readonly reports: number;
}

/**
 * An extension module whose `diagram.destroy` listener stops the event:
 * the forwarding arrow at the default priority, or a deliberate
 * `stopPropagation()` above every teardown of the core.
 */
function stopping(
    priority: number,
    how: "returning a value" | "calling stopPropagation()",
): DestroyStop {
    function stopDestroy(eventBus: EventBus): void {
        eventBus.on(
            "diagram.destroy",
            priority,
            how === "returning a value"
                ? () => ({ stopped: true })
                : (event: { stopPropagation(): void }) =>
                      event.stopPropagation(),
        );
    }
    stopDestroy.$inject = ["eventBus"];
    return {
        name: `an extension module stops diagram.destroy at ${priority} by ${how}`,
        modules: [{ __init__: [stopDestroy] }],
        reports: 1,
    };
}

const NOTHING_STOPS: DestroyStop = {
    name: "nothing stops diagram.destroy",
    modules: [],
    reports: 0,
};

const STOPS: DestroyStop[] = [
    NOTHING_STOPS,
    stopping(600, "returning a value"),
    stopping(1000, "returning a value"),
    stopping(2000, "calling stopPropagation()"),
    stopping(3000, "calling stopPropagation()"),
];

function story(): DomainStoryDocument {
    return aStory()
        .titled("filing an invoice")
        .actor("alice", { label: "Alice", at: { x: 200, y: 200 } })
        .workObject("invoice", { label: "Invoice", at: { x: 450, y: 200 } })
        .workObject("receipt", { label: "Receipt", at: { x: 450, y: 400 } })
        .activity("alice", "invoice", {
            id: "writes",
            label: "writes",
            number: 1,
        })
        .toDocument({});
}

function hitOf(diagram: TestDiagram, id: string): Element {
    return diagram.container.querySelector(
        `[data-element-id="${id}"] .djs-hit`,
    )!;
}

function nextTask(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, 0));
}

function nextFrame(): Promise<void> {
    return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

function mouse(type: string, at: ClientPoint, buttons = 0): MouseEvent {
    return new MouseEvent(type, {
        ...at,
        button: 0,
        buttons,
        bubbles: true,
        cancelable: true,
        view: window,
    });
}

function key(type: string, name: string): KeyboardEvent {
    return new KeyboardEvent(type, {
        key: name,
        bubbles: true,
        cancelable: true,
    });
}

function dblClickOn(target: Element): void {
    const at = centreOf(target);
    target.dispatchEvent(mouse("mousedown", at, 1));
    target.dispatchEvent(mouse("mouseup", at));
    target.dispatchEvent(mouse("click", at));
    target.dispatchEvent(mouse("mousedown", at, 1));
    target.dispatchEvent(mouse("mouseup", at));
    target.dispatchEvent(mouse("click", at));
    target.dispatchEvent(mouse("dblclick", at));
}

/**
 * What a user does on the host page once the client is gone: the pointer
 * moves on and is released, a click lands beside the canvas, and Enter and
 * Escape are pressed. Each would finish one of the things the user has open.
 */
function actOnThePage(from: ClientPoint): void {
    const elsewhere = {
        clientX: from.clientX + 3 * PAST_DRAG_THRESHOLD,
        clientY: from.clientY + PAST_DRAG_THRESHOLD,
    };
    document.dispatchEvent(mouse("mousemove", elsewhere, 1));
    document.dispatchEvent(mouse("mouseup", elsewhere));
    document.body.dispatchEvent(mouse("mousedown", elsewhere, 1));
    document.body.dispatchEvent(mouse("mouseup", elsewhere));
    document.body.dispatchEvent(mouse("click", elsewhere));
    for (const target of [document.activeElement, document.documentElement]) {
        target?.dispatchEvent(key("keydown", "Enter"));
        target?.dispatchEvent(key("keyup", "Enter"));
    }
    document.dispatchEvent(key("keydown", "Escape"));
    document.dispatchEvent(key("keyup", "Escape"));
}

/**
 * What the user can have open when the client is destroyed: a gesture, an
 * interaction (an activity popup or a label editor), the popup menu or the
 * color picker.
 */
interface OpenAtDestroy {
    readonly name: string;
    /** Opens it, and returns where on the page the user's pointer is. */
    open(diagram: TestDiagram): Promise<ClientPoint>;
}

/**
 * In this order: the first activity popup on the page is one that is typed
 * into, because a form drawn only once keeps nothing (see `firstClients`).
 */
const OPEN_AT_DESTROY: OpenAtDestroy[] = [
    {
        name: "a gesture held past the drag threshold",
        open: async (diagram) => {
            const at = centreOf(hitOf(diagram, "alice"));
            const pointer = pressOn(hitOf(diagram, "alice"), at);
            const moved = {
                clientX: at.clientX + PAST_DRAG_THRESHOLD,
                clientY: at.clientY,
            };
            pointer.moveTo(moved);
            expect(
                diagram.services.get<Dragging>("dragging").context(),
            ).toBeTruthy();
            return moved;
        },
    },
    {
        name: "an activity popup with typed input, armed for an outside click",
        open: async (diagram) => {
            dblClickOn(hitOf(diagram, "writes"));
            const popup = diagram.container.querySelector<HTMLElement>(
                "[data-numbering-popup]",
            );
            expect(popup).not.toBeNull();
            const label = popup!.querySelector<HTMLInputElement>(
                'input[name="label"]',
            )!;
            label.value = "sends";
            label.dispatchEvent(new Event("input", { bubbles: true }));
            await nextTask();
            return centreOf(label);
        },
    },
    {
        name: "an activity popup opened in the same task as the destroy",
        open: async (diagram) => {
            dblClickOn(hitOf(diagram, "writes"));
            expect(
                diagram.container.querySelector("[data-numbering-popup]"),
            ).not.toBeNull();
            return centreOf(hitOf(diagram, "writes"));
        },
    },
    {
        name: "a popup menu opened from the context pad",
        open: async (diagram) => {
            const actor = diagram.services
                .get<ElementRegistry>("elementRegistry")
                .get("alice")!;
            diagram.services.get<Selection>("selection").select(actor);
            const entry = diagram.container.querySelector(
                '.djs-context-pad .entry[data-action="replace"]',
            )!;
            entry.dispatchEvent(mouse("click", centreOf(entry)));
            const menu = diagram.container.querySelector(".djs-popup");
            expect(menu).not.toBeNull();
            await nextTask();
            return centreOf(entry);
        },
    },
    {
        name: "the built-in color picker opened from the context pad",
        open: async (diagram) => {
            const actor = diagram.services
                .get<ElementRegistry>("elementRegistry")
                .get("alice")!;
            diagram.services.get<Selection>("selection").select(actor);
            const entry = diagram.container.querySelector(
                '.djs-context-pad .entry[data-action="colorChange"]',
            )!;
            entry.dispatchEvent(mouse("click", centreOf(entry)));
            await nextTask();
            const picker = document.querySelector<HTMLInputElement>(
                '[data-egon-color-picker] input[name="color"]',
            );
            expect(picker).not.toBeNull();
            picker!.value = "#ff0000";
            picker!.dispatchEvent(new Event("input", { bubbles: true }));
            return centreOf(picker!);
        },
    },
    {
        name: "a label editor on an actor with typed input",
        open: async (diagram) => openLabelEditor(diagram, "alice", "Bob"),
    },
    {
        name: "a label editor on a work object opened in the same task as the destroy",
        open: async (diagram) => {
            dblClickOn(hitOf(diagram, "receipt"));
            const editor = diagram.container.querySelector<HTMLElement>(
                ".djs-direct-editing-content",
            );
            expect(editor).not.toBeNull();
            return centreOf(editor!);
        },
    },
    {
        name: "a label editor on a work object with typed input and its suggestions",
        open: async (diagram) => openLabelEditor(diagram, "receipt", "In"),
    },
];

async function openLabelEditor(
    diagram: TestDiagram,
    id: string,
    typed: string,
): Promise<ClientPoint> {
    dblClickOn(hitOf(diagram, id));
    const editor = diagram.container.querySelector<HTMLElement>(
        ".djs-direct-editing-content",
    );
    expect(editor).not.toBeNull();
    await nextTask();
    editor!.innerText = typed;
    editor!.dispatchEvent(new Event("input", { bubbles: true }));
    return centreOf(editor!);
}

/** Records the event bus of every editor session the client creates. */
function sessionTracker(): {
    module: ModuleDeclaration;
    buses: EventBus[];
} {
    const buses: EventBus[] = [];
    function track(eventBus: EventBus): void {
        buses.push(eventBus);
    }
    track.$inject = ["eventBus"];
    return { module: { __init__: [track] }, buses };
}

/** Records weakly what each editor session the client creates is made of. */
function weakSessionTracker(): {
    module: ModuleDeclaration;
    refs: Map<string, WeakRef<object>>;
} {
    const refs = new Map<string, WeakRef<object>>();
    let sessions = 0;
    function track(injector: object, eventBus: object, canvas: Canvas): void {
        const session = `session ${sessions++}`;
        refs.set(`${session}: injector`, new WeakRef(injector));
        refs.set(`${session}: event bus`, new WeakRef(eventBus));
        refs.set(`${session}: canvas`, new WeakRef(canvas));
        refs.set(
            `${session}: canvas container`,
            new WeakRef(canvas.getContainer()),
        );
    }
    track.$inject = ["injector", "eventBus", "canvas"];
    return { module: { __init__: [track] }, refs };
}

function listenerNames(eventBus: EventBus): string[] {
    return Object.keys(
        (eventBus as unknown as { _listeners: object })._listeners,
    );
}

/**
 * Collects in a task of its own. A synchronous collection runs on top of the
 * case that asks for it, and a stale pointer on that stack can keep a session
 * alive at every try.
 */
async function collectGarbage(): Promise<void> {
    const gc = (
        globalThis as {
            gc?: (options: {
                type: "major";
                execution: "async";
            }) => Promise<void>;
        }
    ).gc;
    if (!gc) {
        throw new Error("The browser project must expose gc()");
    }
    await gc({ type: "major", execution: "async" });
}

/**
 * Preact holds an unmounted popup until it flushes its effects after the
 * next frame, so a collection may need a few tries; a reference the page
 * keeps never lets go.
 */
async function expectNothingReachable(
    refs: ReadonlyMap<string, WeakRef<object>>,
): Promise<void> {
    await expect
        .poll(
            async () => {
                await collectGarbage();
                return [...refs]
                    .filter(([, ref]) => ref.deref() !== undefined)
                    .map(([name]) => name);
            },
            { timeout: 2000, interval: 20 },
        )
        .toEqual([]);
}

describe("the teardown of a client", () => {
    const diagrams: TestDiagram[] = [];
    const containers: HTMLElement[] = [];
    let reported: ReturnType<typeof vi.fn>;
    const firstClients = new Map<string, Map<string, WeakRef<object>>>();

    // What a module of the page keeps from its first use, such as a template's
    // static nodes, refers to the first client only, and every later one passes.
    // Before all cases, so no other case takes that place, whichever cases run.
    beforeAll(async () => {
        for (const opened of OPEN_AT_DESTROY) {
            firstClients.set(opened.name, await destroyWhileOpen([], opened));
        }
    });

    afterEach(() => {
        diagrams.splice(0).forEach((diagram) => diagram.cleanup());
        containers.splice(0).forEach((container) => container.remove());
    });

    async function mount(modules: ModuleDeclaration[]): Promise<TestDiagram> {
        reported = vi.fn();
        vi.stubGlobal("reportError", reported);
        const diagram = await createTestDiagram({}, modules);
        diagrams.push(diagram);
        diagram.client.import(story());
        return diagram;
    }

    describe.each(STOPS)("when $name", (stop) => {
        it("leaves no listener on the bus of any session the client created", async () => {
            const sessions = sessionTracker();
            const diagram = await mount([sessions.module, ...stop.modules]);
            diagram.client.import(story());
            diagram.client.import(story());

            diagram.client.destroy();

            expect(sessions.buses.length).toBeGreaterThan(1);
            expect(sessions.buses.map(listenerNames)).toEqual(
                sessions.buses.map(() => []),
            );
            expect(reported).toHaveBeenCalledTimes(stop.reports);
        });

        describe.each(OPEN_AT_DESTROY)("with $name open", (opened) => {
            it("runs no command and throws nothing when the user goes on on the page", async () => {
                const diagram = await mount(stop.modules);
                const at = await opened.open(diagram);
                const commandStack =
                    diagram.services.get<CommandStack>("commandStack");
                const execute = vi.spyOn(commandStack, "execute");
                const page = windowErrors();

                try {
                    expect(() => diagram.client.destroy()).not.toThrow();
                    actOnThePage(at);
                    await nextTask();
                    await nextFrame();
                } finally {
                    page.stop();
                }

                expect(execute).not.toHaveBeenCalled();
                expect(page.errors).toEqual([]);
                expect(reported).toHaveBeenCalledTimes(stop.reports);
            });

            it("leaves nothing that keeps the client or its editor sessions reachable", async () => {
                await expectNothingReachable(
                    await destroyWhileOpen(stop.modules, opened),
                );
            });
        });
    });

    describe("when it is the first client on the page", () => {
        it.each(OPEN_AT_DESTROY)(
            "leaves nothing that keeps it or its editor sessions reachable with $name open",
            async ({ name }) => {
                await expectNothingReachable(firstClients.get(name)!);
            },
        );
    });

    /**
     * Everything that refers to the client stays inside this function, so
     * after it returns only what the core left behind can reach the client.
     * The host keeps its container in the document, as a host that mounts
     * the next client there does.
     */
    async function destroyWhileOpen(
        modules: ModuleDeclaration[],
        opened: OpenAtDestroy,
    ): Promise<Map<string, WeakRef<object>>> {
        vi.stubGlobal("reportError", () => {});
        const container = document.createElement("div");
        container.style.width = "800px";
        container.style.height = "600px";
        document.body.appendChild(container);
        containers.push(container);
        const sessions = weakSessionTracker();
        const diagram = await createTestDiagram(
            {},
            [sessions.module, ...modules],
            container,
        );
        diagram.client.import(story());
        const at = await opened.open(diagram);
        sessions.refs.set("client", new WeakRef(diagram.client));
        for (const id of ["alice", "receipt", "writes"]) {
            sessions.refs.set(
                `element ${id}`,
                new WeakRef(
                    diagram.services
                        .get<ElementRegistry>("elementRegistry")
                        .get(id)!,
                ),
            );
        }

        diagram.client.destroy();
        actOnThePage(at);

        return sessions.refs;
    }
});
