import { afterEach, describe, expect, it, vi } from "vitest";
import type { ModuleDeclaration } from "didi";
import type CommandStack from "diagram-js/lib/command/CommandStack";
import type EventBus from "diagram-js/lib/core/EventBus";
import type Dragging from "diagram-js/lib/features/dragging/Dragging";

import {
    clickOn,
    pressEscape,
    pressOn,
    primaryModifier,
} from "../../../../__tests__/helpers/pointer";
import { swapOnNextImport } from "../../../../__tests__/helpers/swapOnNextImport";
import type { EditorSessionPurpose } from "../../EditorSessionPurpose";
import type { DomainStoryModeling } from "../../modeling/DomainStoryModeling";
import type { EditorReadOnly } from "../../read-only/EditorReadOnly";
import buyingACinemaTicket from "./fixtures/buying-a-cinema-ticket.egn?raw";
import filingAnInvoice from "./fixtures/filing-an-invoice.egn?raw";
import { MountedClient } from "./mountedClient";

/**
 * When the lock of a client's domain story holds, and what its change does to
 * what the user has open or holds at that moment (ADR EDT-11). Browser tier
 * (ADR TST-2): imports build editor sessions with a real canvas, and the
 * drags and the label editor run on one.
 */

const CLERK = "shape_3001";
const INVOICE = "shape_3002";
const FILES = "connection_4001";

let on: MountedClient;

async function open(...additionalModules: ModuleDeclaration[]): Promise<void> {
    on = new MountedClient({ additionalModules, fitOnImport: false }).mount();
    await on.client.importText(filingAnInvoice);
}

afterEach(() => {
    vi.unstubAllGlobals();
    on.unmount();
});

/** A module that hears the signal, and what it and `editorReadOnly` said. */
function listeningModule(): {
    module: ModuleDeclaration;
    heard: boolean[];
    readInConstructor: boolean[];
} {
    const heard: boolean[] = [];
    const readInConstructor: boolean[] = [];
    const listenToTheLock = (
        eventBus: EventBus,
        readOnly: EditorReadOnly,
    ): void => {
        readInConstructor.push(readOnly.current);
        eventBus.on("dst.readOnly.changed", (event: { readOnly: boolean }) => {
            expect(readOnly.current).toBe(event.readOnly);
            heard.push(event.readOnly);
        });
    };
    return {
        module: {
            __init__: [
                Object.assign(listenToTheLock, {
                    $inject: ["eventBus", "editorReadOnly"],
                }),
            ],
        },
        heard,
        readInConstructor,
    };
}

function onTheBus(
    name: string,
    listener: (event: never) => void,
    priority = 1000,
): ModuleDeclaration {
    const register = (eventBus: EventBus): void =>
        eventBus.on(name, priority, listener);
    return {
        __init__: [Object.assign(register, { $inject: ["eventBus"] })],
    };
}

function openLabelEditor(id: string): HTMLElement {
    on.hitOf(id).dispatchEvent(
        new MouseEvent("dblclick", { bubbles: true, cancelable: true }),
    );
    return on.host.querySelector<HTMLElement>(".djs-direct-editing-content")!;
}

function popup(): HTMLElement | null {
    return on.host.querySelector<HTMLElement>("[data-numbering-popup]");
}

function holdsADrag(): boolean {
    return Boolean(on.get<Dragging>("dragging").context());
}

/** The user holds the clerk, some way from where it was. */
function dragTheClerk() {
    const pointer = pressOn(on.hitOf(CLERK));
    pointer.moveTo(on.at(300, 400), on.emptyCanvas());
    pointer.moveTo(on.at(300, 450), on.emptyCanvas());
    return pointer;
}

/** Previews of a drag, and its marks on what it drags or would drop onto. */
function whatADragDraws(): (string | null)[] {
    return [
        ...on.host.querySelectorAll(
            ".djs-drag-group, .djs-dragger, .djs-dragging," +
                " .new-parent, .drop-ok, .drop-not-ok, .djs-drag-active",
        ),
    ].map((drawn) => drawn.getAttribute("class"));
}

function deleteByKey(id: string): void {
    on.select(id);
    on.pressKey({ key: "Delete", code: "Delete" });
}

describe("the lock holds in every editor session of the client", () => {
    it("starts unlocked, and a module reads it in its constructor", async () => {
        const lock = listeningModule();
        await open(lock.module);

        expect(on.client.isReadOnly()).toBe(false);
        expect(lock.readInConstructor.every((readOnly) => !readOnly)).toBe(
            true,
        );
    });

    it("set before the client is attached, it holds from the first session on", async () => {
        const lock = listeningModule();
        on = new MountedClient({ additionalModules: [lock.module] });
        on.client.setReadOnly(true);
        on.mount();
        await on.client.importText(filingAnInvoice);

        deleteByKey(CLERK);

        expect(on.client.exportText()).toBe(filingAnInvoice);
        expect(lock.readInConstructor.every(Boolean)).toBe(true);
        expect(lock.heard).toEqual([]);
    });

    it("set by a module while the client attaches, it holds from then on", () => {
        const lockWhileAttaching = Object.assign(
            () => on.client.setReadOnly(true),
            { $inject: [] },
        );
        on = new MountedClient({
            additionalModules: [{ __init__: [lockWhileAttaching] }],
        });
        on.mount();

        expect(on.client.isReadOnly()).toBe(true);
        expect(on.get<EditorReadOnly>("editorReadOnly").current).toBe(true);
    });

    it("an import still replaces the story, and the lock holds after it", async () => {
        const lock = listeningModule();
        await open(lock.module);
        on.client.setReadOnly(true);

        await on.client.importText(buyingACinemaTicket);

        expect(on.client.exportText()).toBe(buyingACinemaTicket);
        expect(on.client.isReadOnly()).toBe(true);
        deleteByKey("shape_1001");
        expect(on.client.exportText()).toBe(buyingACinemaTicket);
        expect(lock.heard).toEqual([true]);
    });

    it("holds after a rejected import", async () => {
        await open();
        on.client.setReadOnly(true);

        await expect(on.client.importText("no story")).rejects.toThrow();

        deleteByKey(CLERK);
        expect(on.client.exportText()).toBe(filingAnInvoice);
        expect(on.client.isReadOnly()).toBe(true);
    });

    it("holds in the session an import swaps in, which starts locked and hears the unlock", async () => {
        const lock = listeningModule();
        await open(lock.module);
        swapOnNextImport(on.get<CommandStack>("commandStack"));
        const swappedOut = on.get("eventBus");
        on.client.setReadOnly(true);
        lock.readInConstructor.length = 0;

        await on.client.importText(buyingACinemaTicket);

        expect(on.get("eventBus")).not.toBe(swappedOut);
        expect(lock.readInConstructor).not.toHaveLength(0);
        expect(lock.readInConstructor.every(Boolean)).toBe(true);
        deleteByKey("shape_1001");
        expect(on.client.exportText()).toBe(buyingACinemaTicket);

        on.client.setReadOnly(false);
        expect(lock.heard).toEqual([true, false]);
        deleteByKey("shape_1001");
        expect(on.client.exportText()).not.toBe(buyingACinemaTicket);
    });

    it("set while an import draws the session it swaps in, that session's modules hear it", async () => {
        const toldLast = new Map<EventBus, boolean>();
        let lockAtTheNextDrawing = false;
        const follow = (
            eventBus: EventBus,
            readOnly: EditorReadOnly,
            purpose: EditorSessionPurpose,
        ): void => {
            toldLast.set(eventBus, readOnly.current);
            eventBus.on(
                "dst.readOnly.changed",
                (event: { readOnly: boolean }) => {
                    toldLast.set(eventBus, event.readOnly);
                },
            );
            eventBus.on("shape.added", () => {
                if (!lockAtTheNextDrawing || purpose.current === "live") return;
                on.client.setReadOnly(true);
            });
        };
        await open({
            __init__: [
                Object.assign(follow, {
                    $inject: [
                        "eventBus",
                        "editorReadOnly",
                        "editorSessionPurpose",
                    ],
                }),
            ],
        });
        swapOnNextImport(on.get<CommandStack>("commandStack"));
        lockAtTheNextDrawing = true;

        await on.client.importText(buyingACinemaTicket);

        expect(on.client.isReadOnly()).toBe(true);
        expect(toldLast.get(on.get<EventBus>("eventBus"))).toBe(true);
    });

    it("set by a module as an import starts, it holds in the imported story", async () => {
        let lockNow = false;
        await open(
            onTheBus("import.render.start", () => {
                if (lockNow) on.client.setReadOnly(true);
            }),
        );
        lockNow = true;

        await on.client.importText(buyingACinemaTicket);

        deleteByKey("shape_1001");
        expect(on.client.exportText()).toBe(buyingACinemaTicket);
    });
});

describe("the signal of the lock", () => {
    it("fires once for each real change", async () => {
        const lock = listeningModule();
        await open(lock.module);

        on.client.setReadOnly(false);
        on.client.setReadOnly(true);
        on.client.setReadOnly(true);
        on.client.setReadOnly(false);

        expect(lock.heard).toEqual([true, false]);
    });

    it("tells every module of a change that one of them takes back, in order", async () => {
        const heard: boolean[] = [];
        await open(
            onTheBus(
                "dst.readOnly.changed",
                ({ readOnly }: { readOnly: boolean }) => {
                    if (readOnly) on.client.setReadOnly(false);
                },
                2000,
            ),
            {
                __init__: [
                    Object.assign(
                        (eventBus: EventBus) =>
                            eventBus.on(
                                "dst.readOnly.changed",
                                (event: { readOnly: boolean }) => {
                                    heard.push(event.readOnly);
                                },
                            ),
                        { $inject: ["eventBus"] },
                    ),
                ],
            },
        );

        on.client.setReadOnly(true);

        expect(heard).toEqual([true, false]);
        expect(on.client.isReadOnly()).toBe(false);
        deleteByKey(CLERK);
        expect(on.client.exportText()).not.toContain(`"${CLERK}"`);
    });

    it("reaches every module although one throws, and the lock holds", async () => {
        const reported = vi.fn();
        vi.stubGlobal("reportError", reported);
        const failure = new Error("a faulty module");
        const lock = listeningModule();
        await open(
            onTheBus(
                "dst.readOnly.changed",
                () => {
                    throw failure;
                },
                2000,
            ),
            lock.module,
        );

        on.client.setReadOnly(true);

        expect(lock.heard).toEqual([true]);
        expect(reported).toHaveBeenCalledWith(failure);
        deleteByKey(CLERK);
        expect(on.client.exportText()).toBe(filingAnInvoice);
    });

    it("comes after what the user had open and held is gone", async () => {
        const steps: string[] = [];
        await open(
            onTheBus("dst.readOnly.changed", () => {
                steps.push("signal");
            }),
        );
        on.client.interaction.onChange((active) =>
            steps.push(`interaction ${active}`),
        );
        dragTheClerk();

        on.client.setReadOnly(true);

        expect(steps).toEqual([
            "interaction true",
            "interaction false",
            "signal",
        ]);
    });
});

describe("locking closes what the user has open and commits nothing", () => {
    it("a label editor with a typed label", async () => {
        await open();
        const contentChanged = vi.fn();
        on.client.onContentChanged(contentChanged);
        openLabelEditor(CLERK).innerText = "Never kept";

        on.client.setReadOnly(true);

        expect(on.query(".djs-direct-editing-parent")).toBeNull();
        expect(on.client.exportText()).toBe(filingAnInvoice);
        on.client.setReadOnly(false);
        expect(on.get<CommandStack>("commandStack").canUndo()).toBe(false);
        expect(on.query(".djs-direct-editing-parent")).toBeNull();
        expect(on.client.exportText()).toBe(filingAnInvoice);
        expect(contentChanged).not.toHaveBeenCalled();
    });

    it("an activity popup with a typed label, which a click outside then confirms no more", async () => {
        await open();
        openLabelEditor(FILES);
        const label = popup()!.querySelector<HTMLInputElement>(
            'input[name="label"]',
        )!;
        label.value = "Never kept";

        on.client.setReadOnly(true);
        expect(popup()).toBeNull();
        on.client.setReadOnly(false);
        clickOn(on.svg);

        expect(on.client.exportText()).toBe(filingAnInvoice);
    });

    it("a view change of the host does not bring a label editor back", async () => {
        let lockNow = false;
        await open(
            onTheBus("canvas.viewbox.changing", () => {
                if (lockNow) on.client.setReadOnly(true);
            }),
        );
        openLabelEditor(CLERK);
        lockNow = true;

        on.client.setViewState({ x: 50, y: 50, width: 800, height: 600 });

        expect(on.query(".djs-direct-editing-parent")).toBeNull();
    });
});

describe("locking ends a held gesture as Escape does", () => {
    it("a drag: the element is where it was, selected as before, and the release does nothing", async () => {
        await open();
        const active: boolean[] = [];
        on.client.interaction.onChange((now) => active.push(now));
        on.select(CLERK);
        const pointer = dragTheClerk();

        on.client.setReadOnly(true);

        expect(on.client.interaction.active()).toBe(false);
        expect(active).toEqual([true, false]);
        expect(on.selectedIds()).toEqual([CLERK]);
        pointer.release();
        expect(on.client.exportText()).toBe(filingAnInvoice);
        expect(active).toEqual([true, false]);
    });

    it.each([
        [
            "a press below the drag threshold",
            () => {
                pressOn(on.hitOf(CLERK));
            },
        ],
        [
            "a placement that follows the pointer",
            () => {
                clickOn(
                    on.query(
                        '.djs-palette [data-action="domainStory-actorPerson"]',
                    )!,
                ).moveTo(on.at(600, 400), on.emptyCanvas());
            },
        ],
        [
            "a lasso that is being drawn",
            () => {
                on.pressKey({ key: "l", code: "KeyL" });
                const pointer = pressOn(on.emptyCanvas(), on.at(50, 50));
                pointer.moveTo(on.at(400, 400));
                pointer.moveTo(on.at(410, 410));
            },
        ],
        [
            "an armed space tool",
            () => {
                on.pressKey({ key: "s", code: "KeyS" });
            },
        ],
    ])("%s", async (_what, hold) => {
        await open();
        hold();
        expect(holdsADrag()).toBe(true);

        on.client.setReadOnly(true);

        expect(holdsADrag()).toBe(false);
        expect(on.client.exportText()).toBe(filingAnInvoice);
    });

    it("spares the lasso and the hand tool the user has armed, and a pan", async () => {
        await open();
        on.pressKey({ key: "l", code: "KeyL" });
        on.client.setReadOnly(true);
        expect(holdsADrag()).toBe(true);
        on.client.setReadOnly(false);
        pressEscape();

        on.pressKey({ key: "h", code: "KeyH" });
        on.client.setReadOnly(true);
        expect(holdsADrag()).toBe(true);
        on.client.setReadOnly(false);
        pressEscape();

        const pan = pressOn(on.emptyCanvas(), on.at(600, 400));
        pan.moveTo(on.at(560, 400));
        on.client.setReadOnly(true);
        const view = JSON.stringify(on.client.getViewState());
        pan.moveTo(on.at(500, 400));
        expect(JSON.stringify(on.client.getViewState())).not.toBe(view);
        pan.release();
    });
});

describe("a lock that a listener sets in the middle of a step", () => {
    it("at the start of a drag, which clears the selection: the drag ends", async () => {
        await open();
        on.select(CLERK);
        const stop = on.client.elements.onSelection(() => {
            stop();
            on.client.setReadOnly(true);
        });

        const pointer = dragTheClerk();
        expect(on.client.interaction.active()).toBe(false);
        expect(holdsADrag()).toBe(false);
        pointer.release();

        expect(on.client.isReadOnly()).toBe(true);
        expect(on.client.exportText()).toBe(filingAnInvoice);
        expect(on.selectedIds()).toEqual([CLERK]);
    });

    it.each(["drag.init", "drag.start", "drag.end"])(
        "at %s, before anything changed: nothing changes",
        async (name) => {
            await open(onTheBus(name, () => on.client.setReadOnly(true)));

            dragTheClerk().release();

            expect(on.client.isReadOnly()).toBe(true);
            expect(holdsADrag()).toBe(false);
            expect(on.client.exportText()).toBe(filingAnInvoice);
        },
    );

    it.each([
        ["an element", () => pressOn(on.hitOf(CLERK))],
        [
            "a segment of an activity",
            () => pressOn(on.hitOf(FILES), on.at(362, 188)),
        ],
    ])(
        "as the client reports the gesture of dragging %s: nothing of it stays",
        async (_what, press) => {
            await open();
            on.client.interaction.onChange((active) => {
                if (active) on.client.setReadOnly(true);
            });

            const pointer = press();
            pointer.moveTo(on.at(362, 400), on.emptyCanvas());

            expect(on.client.isReadOnly()).toBe(true);
            expect(on.client.interaction.active()).toBe(false);
            expect(on.client.exportText()).toBe(filingAnInvoice);
            expect(whatADragDraws()).toEqual([]);
            pointer.release();
            expect(on.client.exportText()).toBe(filingAnInvoice);
        },
    );

    it("by a module at a move of the drag: no mark of the drop stays", async () => {
        await open(
            onTheBus(
                "shape.move.move",
                () => on.client.setReadOnly(true),
                2000,
            ),
        );

        const pointer = pressOn(on.hitOf(CLERK));
        pointer.moveTo(on.at(300, 400), on.emptyCanvas());

        expect(on.client.isReadOnly()).toBe(true);
        expect(whatADragDraws()).toEqual([]);
        pointer.release();
        expect(on.client.exportText()).toBe(filingAnInvoice);
    });

    it("as the hand tool is armed, which clears the selection: it still pans", async () => {
        await open();
        on.select(CLERK);
        // The tool starts at once where the pointer was seen last.
        document.dispatchEvent(
            new MouseEvent("mousemove", { bubbles: true, ...on.at(600, 400) }),
        );
        const stop = on.client.elements.onSelection(() => {
            stop();
            on.client.setReadOnly(true);
        });
        on.pressKey({ key: "h", code: "KeyH" });
        expect(on.client.isReadOnly()).toBe(true);
        const view = JSON.stringify(on.client.getViewState());

        const pan = pressOn(on.emptyCanvas(), on.at(600, 400));
        pan.moveTo(on.at(560, 400));
        pan.moveTo(on.at(500, 400));

        expect(JSON.stringify(on.client.getViewState())).not.toBe(view);
    });

    it("at the start and taken back at once: the next drag is not touched", async () => {
        let once = true;
        await open(
            onTheBus("shape.move.start", () => {
                if (!once) return;
                once = false;
                on.client.setReadOnly(true);
                on.client.setReadOnly(false);
            }),
        );

        dragTheClerk().release();
        expect(on.client.exportText()).toBe(filingAnInvoice);
        dragTheClerk().release();

        expect(on.client.exportText()).not.toBe(filingAnInvoice);
    });

    it("as the drop selects the placed element: the drop stands as one step, and nothing opens", async () => {
        await open();
        const pointer = clickOn(
            on.query('.djs-palette [data-action="domainStory-actorPerson"]')!,
        );
        pointer.moveTo(on.at(600, 400), on.emptyCanvas());
        pointer.moveTo(on.at(610, 400), on.emptyCanvas());
        const stop = on.client.elements.onSelection(() => {
            stop();
            on.client.setReadOnly(true);
        });

        pointer.release();

        expect(on.client.isReadOnly()).toBe(true);
        expect(on.client.elements.list()).toHaveLength(4);
        expect(on.query(".djs-direct-editing-parent")).toBeNull();
        expect(on.query(".djs-context-pad")).toBeNull();
        on.client.setReadOnly(false);
        on.pressKey({ key: "z", code: "KeyZ", ...primaryModifier() });
        expect(on.client.exportText()).toBe(filingAnInvoice);
    });

    it("inside a command: the command completes with all it consists of", async () => {
        await open(
            onTheBus("commandStack.elements.move.preExecute", () =>
                on.client.setReadOnly(true),
            ),
        );
        const modeling = on.get<DomainStoryModeling>("modeling");

        modeling.moveElements([on.shape(CLERK), on.shape(INVOICE)], {
            x: 0,
            y: 100,
        });

        expect(on.shape(CLERK).y).toBe(250);
        expect(on.shape(INVOICE).y).toBe(250);
        on.client.setReadOnly(false);
        on.get<CommandStack>("commandStack").undo();
        expect(on.client.exportText()).toBe(filingAnInvoice);
    });

    it("inside a command: what a listener runs after it is refused", async () => {
        const failures: unknown[] = [];
        await open(
            onTheBus("commandStack.changed", () => {
                on.client.setReadOnly(true);
                try {
                    on.get<DomainStoryModeling>("modeling").moveShape(
                        on.shape(INVOICE),
                        { x: 0, y: 100 },
                    );
                } catch (error) {
                    failures.push(error);
                }
            }),
        );
        on.get<DomainStoryModeling>("modeling").moveShape(on.shape(CLERK), {
            x: 0,
            y: 100,
        });

        expect(on.shape(CLERK).y).toBe(250);
        expect(on.shape(INVOICE).y).toBe(150);
        expect(failures).toHaveLength(1);
    });

    it("the host destroys the client as the gesture ends", async () => {
        await open();
        on.client.interaction.onChange((active) => {
            if (!active) on.client.destroy();
        });
        dragTheClerk();

        expect(() => on.client.setReadOnly(true)).not.toThrow();

        expect(() => on.client.setReadOnly(false)).toThrow("destroyed");
        await vi.waitFor(() => expect(on.query(".djs-container")).toBeNull());
    });
});
