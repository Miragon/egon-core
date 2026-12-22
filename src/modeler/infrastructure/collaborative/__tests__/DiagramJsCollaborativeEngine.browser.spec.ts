import "diagram-js/assets/diagram-js.css";
import "../../../../styles.scss";

import { afterEach, describe, expect, it, vi } from "vitest";
import type { ModuleDeclaration } from "didi";
import type EventBus from "diagram-js/lib/core/EventBus";
import type { Shape } from "diagram-js/lib/model/Types";

import { DiagramJsCollaborativeEngine } from "../DiagramJsCollaborativeEngine";
import { ClientLifecycle } from "../../../domain/model/ClientLifecycle";
import { CollaborativeElements } from "../../../service/CollaborativeElements";
import { CollaborativeGestureWatch } from "../../../service/CollaborativeGestureWatch";
import {
    centreOf,
    clickOn,
    pressEscape,
    pressOn,
    type ClientPoint,
    type HeldPointer,
} from "../../../../__tests__/helpers/pointer";
import buyingACinemaTicket from "./fixtures/buying-a-cinema-ticket.egn?raw";
import filingAnInvoice from "./fixtures/filing-an-invoice.egn?raw";

/**
 * The collaborative engine's elements and gestures are those of the session
 * the user sees, also after an import cleared and drew it again in place
 * (ADR ARC-8), and a gesture an import ends is reported as ended. Browser tier (ADR TST-2):
 * every case imports into a real canvas and drives diagram-js's own pointer
 * handling with DOM events.
 */

/** Further than Dragging's threshold of 5 px. */
const PAST_DRAG_THRESHOLD = 40;

let mounted: { engine: DiagramJsCollaborativeEngine; host: HTMLElement }[] = [];

afterEach(() => {
    mounted.forEach(({ engine, host }) => {
        engine.destroy();
        host.remove();
    });
    mounted = [];
});

function mountEngine(additionalModules: ModuleDeclaration[] = []): {
    engine: DiagramJsCollaborativeEngine;
    host: HTMLElement;
} {
    const host = document.createElement("div");
    Object.assign(host.style, { width: "800px", height: "600px" });
    document.body.appendChild(host);
    const engine = new DiagramJsCollaborativeEngine(host, {
        undoRedoKeys: true,
        additionalModules,
    });
    mounted.push({ engine, host });
    return { engine, host };
}

function importText(engine: DiagramJsCollaborativeEngine, text: string): void {
    engine.import(JSON.parse(text));
}

function elementIds(engine: DiagramJsCollaborativeEngine): string[] {
    return engine
        .canvasItemSnapshots()
        .map(({ id }) => id)
        .sort();
}

function selectedIds(engine: DiagramJsCollaborativeEngine): string[] {
    return engine.selectedCanvasItemSnapshots().map(({ id }) => id);
}

function shifted(at: ClientPoint, distance: number): ClientPoint {
    return { clientX: at.clientX + distance, clientY: at.clientY + distance };
}

function hitOf(host: HTMLElement, elementId: string): Element {
    return host.querySelector(`[data-element-id="${elementId}"] .djs-hit`)!;
}

/** A press on the element, held past the drag threshold. */
function holdMoveOf(host: HTMLElement, elementId: string): HeldPointer {
    const hit = hitOf(host, elementId);
    const at = centreOf(hit);
    const pointer = pressOn(hit, at);
    pointer.moveTo(shifted(at, PAST_DRAG_THRESHOLD));
    pointer.moveTo(shifted(at, PAST_DRAG_THRESHOLD + 10));
    return pointer;
}

/** The gesture watch of a client attached to the engine. */
function watchGesturesOf(engine: DiagramJsCollaborativeEngine): {
    watch: CollaborativeGestureWatch;
    changes: boolean[];
} {
    const watch = new CollaborativeGestureWatch(
        new ClientLifecycle(),
        (error) => {
            throw error;
        },
    );
    watch.connect(engine);
    const changes: boolean[] = [];
    watch.onGestureChanged((running) => changes.push(running));
    return { watch, changes };
}

describe("the elements of the collaborative engine", () => {
    it("are those of the story the last import drew", () => {
        const { engine } = mountEngine();
        importText(engine, buyingACinemaTicket);

        importText(engine, filingAnInvoice);

        expect(elementIds(engine)).toEqual([
            "connection_4001",
            "shape_3001",
            "shape_3002",
        ]);
        expect(engine.canvasItemSnapshot("shape_3001")?.name).toBe("Clerk");
        expect(engine.canvasItemSnapshot("shape_1001")).toBeUndefined();
        expect(engine.drawnContentBox()).toBeDefined();
    });

    it("reveals and selects in the session the last import drew", () => {
        const { engine } = mountEngine();
        importText(engine, buyingACinemaTicket);
        importText(engine, filingAnInvoice);

        engine.reveal("shape_3002");

        expect(selectedIds(engine)).toEqual(["shape_3002"]);
    });

    it("reports a selection change after an import", () => {
        const { engine } = mountEngine();
        let calls = 0;
        engine.onSelectionChanged(() => {
            calls += 1;
        });
        importText(engine, buyingACinemaTicket);
        importText(engine, filingAnInvoice);
        calls = 0;

        engine.reveal("shape_3001");

        expect(calls).toBe(1);
        expect(selectedIds(engine)).toEqual(["shape_3001"]);
    });

    it("reports that an import emptied the selection, once the import has drawn the story", () => {
        const { engine } = mountEngine();
        importText(engine, buyingACinemaTicket);
        engine.reveal("shape_1001");
        const heard: { selected: string[]; ids: string[] }[] = [];
        engine.onSelectionChanged(() =>
            heard.push({
                selected: selectedIds(engine),
                ids: elementIds(engine),
            }),
        );

        importText(engine, filingAnInvoice);

        expect(heard).toEqual([
            {
                selected: [],
                ids: ["connection_4001", "shape_3001", "shape_3002"],
            },
        ]);
    });

    it("finishes an import whose report of the emptied selection destroys the engine", () => {
        const { engine, host } = mountEngine();
        importText(engine, buyingACinemaTicket);
        engine.reveal("shape_1001");
        mounted = [];
        engine.onSelectionChanged(() => engine.destroy());

        const imported = engine.import(JSON.parse(filingAnInvoice));
        host.remove();

        expect(imported).toEqual({
            removedConnectionIds: [],
            importedVersion: "4.0.0",
        });
    });

    it("runs an import that a listener starts from its report of the emptied selection", () => {
        const { engine } = mountEngine();
        importText(engine, buyingACinemaTicket);
        engine.reveal("shape_1001");
        let reimported = false;
        engine.onSelectionChanged(() => {
            if (!reimported) {
                reimported = true;
                importText(engine, buyingACinemaTicket);
            }
        });

        importText(engine, filingAnInvoice);

        expect(reimported).toBe(true);
        expect(elementIds(engine)).toEqual([
            "connection_2001",
            "connection_2002",
            "connection_2003",
            "shape_1001",
            "shape_1002",
            "shape_1003",
            "shape_1004",
            "shape_1005",
        ]);
    });

    it.each([
        ["a selection", "shape_1001", [[]]],
        ["no selection", undefined, []],
    ])(
        "an import over %s reaches the selection listeners of a client as an empty selection once at most",
        (_state, selected, expected) => {
            const { engine } = mountEngine();
            importText(engine, buyingACinemaTicket);
            if (selected) engine.reveal(selected);
            const elements = new CollaborativeElements(
                new ClientLifecycle(),
                (error) => {
                    throw error;
                },
            );
            elements.connect(engine);
            const heard: string[][] = [];
            elements.onSelection((ids) => heard.push(ids));

            importText(engine, filingAnInvoice);

            expect(heard).toEqual(expected);
            expect(elements.selection()).toEqual([]);
        },
    );

    it("stops reporting selection changes to a listener once it unsubscribed", () => {
        const { engine } = mountEngine();
        importText(engine, buyingACinemaTicket);
        let calls = 0;
        const unsubscribe = engine.onSelectionChanged(() => {
            calls += 1;
        });

        unsubscribe();
        engine.reveal("shape_1001");

        expect(calls).toBe(0);
    });
});

/**
 * Makes drawing fail in the first editor session, the live one, once armed:
 * an import then cannot be applied in place nor the previous story drawn
 * again, so a session built from it is promoted (ADR ARC-8).
 */
function failingLiveSession(): { module: ModuleDeclaration; arm(): void } {
    let sessions = 0;
    let armed = false;
    function failDrawing(eventBus: EventBus): void {
        const live = sessions === 0;
        sessions += 1;
        eventBus.on("shape.added", (event: { element: Shape }) => {
            if (live && armed && !event.element.id.startsWith("__implicit")) {
                throw new Error("injected live failure");
            }
        });
    }
    failDrawing.$inject = ["eventBus"];
    return {
        module: { __init__: [failDrawing] },
        arm: () => {
            armed = true;
        },
    };
}

describe("the story changes of the collaborative engine", () => {
    it("reach its listeners after an import applied in place", () => {
        const { engine } = mountEngine();
        importText(engine, buyingACinemaTicket);
        importText(engine, filingAnInvoice);
        let changes = 0;
        engine.onStoryChanged(() => {
            changes += 1;
        });

        engine.extensionPorts.labels.renameLabels([
            { category: "workObject", originalLabel: "Invoice", label: "Bill" },
        ]);

        expect(changes).toBe(1);
    });

    it("reach its listeners from the session the last fallback of a failed import promoted", () => {
        const failure = failingLiveSession();
        const { engine, host } = mountEngine([failure.module]);
        importText(engine, filingAnInvoice);
        const canvasBefore = host.querySelector(".djs-container");
        failure.arm();
        const reported = vi.fn();
        vi.stubGlobal("reportError", reported);
        try {
            expect(() => importText(engine, buyingACinemaTicket)).toThrow(
                "injected live failure",
            );
        } finally {
            vi.unstubAllGlobals();
        }
        let changes = 0;
        engine.onStoryChanged(() => {
            changes += 1;
        });

        engine.extensionPorts.labels.renameLabels([
            { category: "workObject", originalLabel: "Invoice", label: "Bill" },
        ]);

        expect(host.querySelector(".djs-container")).not.toBe(canvasBefore);
        expect(elementIds(engine)).toEqual([
            "connection_4001",
            "shape_3001",
            "shape_3002",
        ]);
        expect(changes).toBe(1);
    });
});

describe("the gestures on the collaborative engine", () => {
    it("a held move is a gesture that has started", () => {
        const { engine, host } = mountEngine();
        importText(engine, filingAnInvoice);
        const { watch, changes } = watchGesturesOf(engine);

        holdMoveOf(host, "shape_3001");

        expect(changes).toEqual([true]);
        expect(watch.active()).toBe(true);
        expect(engine.isGestureRunning()).toBe(true);
    });

    it("Escape ends a held move", () => {
        const { engine, host } = mountEngine();
        importText(engine, filingAnInvoice);
        const { watch, changes } = watchGesturesOf(engine);
        holdMoveOf(host, "shape_3001");

        pressEscape();

        expect(changes).toEqual([true, false]);
        expect(watch.active()).toBe(false);
    });

    it("an armed lasso is no gesture", () => {
        const { engine, host } = mountEngine();
        importText(engine, filingAnInvoice);
        const { watch, changes } = watchGesturesOf(engine);
        const canvas = host.querySelector(".djs-container svg")!;

        const pointer = clickOn(
            host.querySelector('.djs-palette [data-action="lasso-tool"]')!,
        );
        pointer.moveTo(centreOf(canvas), canvas);

        expect(changes).toEqual([]);
        expect(watch.active()).toBe(false);
    });

    it("an import ends a held move before it reports the emptied selection", () => {
        const { engine, host } = mountEngine();
        importText(engine, filingAnInvoice);
        engine.reveal("shape_3001");
        const { watch, changes } = watchGesturesOf(engine);
        holdMoveOf(host, "shape_3001");
        const heard: string[] = [];
        watch.onGestureChanged((running) => heard.push(`gesture ${running}`));
        engine.onSelectionChanged(() =>
            heard.push(`selection ${selectedIds(engine).length}`),
        );

        importText(engine, buyingACinemaTicket);

        expect(heard).toEqual(["gesture false", "selection 0"]);
        expect(changes).toEqual([true, false]);
        expect(watch.active()).toBe(false);
        expect(engine.isGestureRunning()).toBe(false);
    });

    it("an import that could not cancel a held move reports the move as ended once the swap has drawn the story", () => {
        let failCancelOnce = false;
        function failingCancel(eventBus: EventBus): void {
            eventBus.on("shape.move.cancel", () => {
                if (failCancelOnce) {
                    failCancelOnce = false;
                    throw new Error("injected cancel failure");
                }
            });
        }
        failingCancel.$inject = ["eventBus"];
        const { engine, host } = mountEngine([{ __init__: [failingCancel] }]);
        importText(engine, filingAnInvoice);
        const canvasBefore = host.querySelector(".djs-container");
        const { watch, changes } = watchGesturesOf(engine);
        holdMoveOf(host, "shape_3001");
        const heard: string[] = [];
        watch.onGestureChanged((running) =>
            heard.push(`gesture ${running} over ${elementIds(engine).length}`),
        );
        failCancelOnce = true;
        const reported = vi.fn();
        vi.stubGlobal("reportError", reported);
        try {
            importText(engine, buyingACinemaTicket);
        } finally {
            vi.unstubAllGlobals();
        }

        expect(host.querySelector(".djs-container")).not.toBe(canvasBefore);
        expect(reported).toHaveBeenCalledWith(
            expect.objectContaining({ message: "injected cancel failure" }),
        );
        expect(heard).toEqual(["gesture false over 8"]);
        expect(changes).toEqual([true, false]);
        expect(watch.active()).toBe(false);
        expect(engine.isGestureRunning()).toBe(false);
    });

    it("follows the gestures after an import", () => {
        const { engine, host } = mountEngine();
        const { changes } = watchGesturesOf(engine);
        importText(engine, buyingACinemaTicket);
        importText(engine, filingAnInvoice);

        holdMoveOf(host, "shape_3002");
        pressEscape();

        expect(changes).toEqual([true, false]);
    });

    it("reports nothing once the engine is destroyed, also the end of the gesture the destroy cancels", () => {
        const { engine, host } = mountEngine();
        importText(engine, filingAnInvoice);
        const changes: boolean[] = [];
        engine.onGestureChanged((running) => changes.push(running));
        holdMoveOf(host, "shape_3001");

        mounted = mounted.filter((entry) => entry.engine !== engine);
        engine.destroy();
        host.remove();

        expect(changes).toEqual([true]);
    });

    it("stops reporting gestures to a listener once it unsubscribed", () => {
        const { engine, host } = mountEngine();
        importText(engine, filingAnInvoice);
        const changes: boolean[] = [];
        const unsubscribe = engine.onGestureChanged((running) =>
            changes.push(running),
        );

        unsubscribe();
        holdMoveOf(host, "shape_3001");

        expect(changes).toEqual([]);
    });
});
