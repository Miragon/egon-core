import "diagram-js/assets/diagram-js.css";
import "../../../styles.scss";

import { afterEach, describe, expect, it, vi } from "vitest";
import type CommandStack from "diagram-js/lib/command/CommandStack";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type EventBus from "diagram-js/lib/core/EventBus";
import type Dragging from "diagram-js/lib/features/dragging/Dragging";
import type Modeling from "diagram-js/lib/features/modeling/Modeling";
import type Selection from "diagram-js/lib/features/selection/Selection";
import type { Shape } from "diagram-js/lib/model/Types";

import {
    describeEditorSessionPortContract,
    type ImportHeard,
} from "../../../__tests__/fakes/editorSessionPortContract";
import { aStory } from "../../../__tests__/builders/aStory";
import {
    centreOf,
    clientPointOf,
    pressOn,
} from "../../../__tests__/helpers/pointer";
import { HostIconRegistrations } from "../../../iconSet/domain/HostIconRegistrations";
import type { DomainStoryDocument } from "../../../story/domain/DomainStoryDocument";
import type { ImportOutcome } from "../../domain/ports/EditorSessionPort";
import { isBackground } from "../../../story/domain/elementPredicates";
import type { ColorPickerCoordinator } from "../color-picker/ColorPickerCoordinator";
import { DiagramJsEditorSessions } from "../DiagramJsEditorSessions";
import {
    EditorSessionOwner,
    type EditorSession,
    type SessionChange,
} from "../EditorSessionOwner";
import type { EditorSessionPurpose } from "../EditorSessionPurpose";
import type { GestureTracker } from "../gesture/GestureTracker";
import type { DomainStoryInteractions } from "../interaction/DomainStoryInteractions";

/** Further than Dragging's threshold of 5 px. */
const PAST_DRAG_THRESHOLD = 40;

/**
 * Makes the next read of diagram-js's execution state throw, the state the
 * command check reads (ADR ARC-8); later reads find it as it was.
 */
function failNextReadOfExecution(
    commandStack: CommandStack,
    failure: Error,
): void {
    const execution: unknown = Reflect.get(commandStack, "_currentExecution");
    Object.defineProperty(commandStack, "_currentExecution", {
        configurable: true,
        get: () => {
            Object.defineProperty(commandStack, "_currentExecution", {
                configurable: true,
                writable: true,
                value: execution,
            });
            throw failure;
        },
    });
}

// Browser tier: drawing a story into a session makes the canvas run (ADR TST-2).
describeEditorSessionPortContract("DiagramJsEditorSessions", () => {
    const container = document.createElement("div");
    container.style.width = "800px";
    container.style.height = "600px";
    document.body.appendChild(container);
    const liveSignals = new Map<unknown, number>();
    const countLiveSignals = (eventBus: EventBus): void => {
        eventBus.on("dst.session.live", () => {
            liveSignals.set(eventBus, (liveSignals.get(eventBus) ?? 0) + 1);
        });
    };
    countLiveSignals.$inject = ["eventBus"];
    const importsHeard = new Map<unknown, ImportHeard[]>();
    const recordImports = (eventBus: EventBus): void => {
        const heard: ImportHeard[] = [];
        importsHeard.set(eventBus, heard);
        eventBus.on("import.render.start", () => {
            heard.push("started");
        });
        eventBus.on("import.done", (event: ImportOutcome) => {
            const { warnings } = event;
            heard.push(
                "error" in event
                    ? { error: event.error, warnings }
                    : { warnings },
            );
        });
    };
    recordImports.$inject = ["eventBus"];
    const owner = new EditorSessionOwner(container, "800px", "600px", [
        { __init__: [countLiveSignals, recordImports] },
    ]);
    let commands = 0;
    const changes: SessionChange[] = [];
    owner.onSessionChanged((change) => changes.push(change));
    const openRequests = new Map<EditorSession, Set<string>>();
    const followColorPickerOf = (session: EditorSession) => {
        if (openRequests.has(session)) return;
        const open = new Set<string>();
        openRequests.set(session, open);
        session.eventBus.on(
            "dst.colorPicker.requested",
            (event: { requestId: string }) => {
                open.add(event.requestId);
            },
        );
        session.eventBus.on(
            "dst.colorPicker.closed",
            (event: { requestId: string }) => {
                open.delete(event.requestId);
            },
        );
    };
    return {
        port: new DiagramJsEditorSessions(owner),
        changesHeard: () => [...changes],
        purposeOf: (session) =>
            session.diagram.get<EditorSessionPurpose>("editorSessionPurpose")
                .current,
        importsHeard: (session) => importsHeard.get(session.eventBus) ?? [],
        toldItIsLive: (session) => liveSignals.get(session.eventBus) ?? 0,
        openColorPickerRequest: (session) => {
            followColorPickerOf(session);
            const actor = session.diagram
                .get<ElementRegistry>("elementRegistry")
                .get("actor_alice") as Shape;
            session.diagram.get<Selection>("selection").select(actor);
            session.diagram
                .get<ColorPickerCoordinator>(
                    "domainStoryColorPickerCoordinator",
                )
                .request(actor);
        },
        hasOpenColorPickerRequest: (session) =>
            (openRequests.get(session)?.size ?? 0) > 0,
        // Each session beside the active one is staged in an element of its
        // own, which its disposal removes.
        sessionsBesideActive: () =>
            document.querySelectorAll("[data-egon-import-candidate]").length,
        holdGesture: (session) => {
            const hit = session.diagram
                .get<ElementRegistry>("elementRegistry")
                .getGraphics("actor_alice")
                .querySelector(".djs-hit")!;
            const at = centreOf(hit);
            pressOn(hit, at).moveTo({
                clientX: at.clientX + PAST_DRAG_THRESHOLD,
                clientY: at.clientY + PAST_DRAG_THRESHOLD,
            });
        },
        holdsGesture: (session) =>
            session.diagram
                .get<GestureTracker>("gestureTracker")
                .isGestureRunning(),
        whileCommandRuns: (session, during) => {
            const commandStack =
                session.diagram.get<CommandStack>("commandStack");
            commandStack.register(`contract.during.${++commands}`, {
                execute: () => {
                    during();
                    return [];
                },
                revert: () => [],
            });
            commandStack.execute(`contract.during.${commands}`, {});
        },
        failNextHoldStep: (session, step, failure) => {
            const fail = () => {
                throw failure;
            };
            if (step === "cancelGesture") {
                vi.spyOn(
                    session.diagram.get<GestureTracker>("gestureTracker"),
                    "cancelHeld",
                ).mockImplementationOnce(fail);
            } else if (step === "suspendInteraction") {
                vi.spyOn(
                    session.diagram.get<DomainStoryInteractions>(
                        "domainStoryInteractions",
                    ),
                    "suspend",
                ).mockImplementationOnce(fail);
            } else {
                failNextReadOfExecution(
                    session.diagram.get<CommandStack>("commandStack"),
                    failure,
                );
            }
        },
        cleanup: () => {
            owner.destroy();
            container.remove();
        },
    };
});

const STORY = aStory()
    .titled("in place")
    .actor("actor_alice", { label: "Alice", at: { x: 200, y: 200 } })
    .workObject("work_invoice", { label: "Invoice", at: { x: 450, y: 200 } })
    .activity("actor_alice", "work_invoice", {
        id: "activity_writes",
        label: "writes",
        number: 1,
    })
    .toDocument({});

/**
 * What only the diagram-js sessions can show, beyond the shared contract:
 * the canvas, the injector, the command stack and the pointer that an
 * import applied in place keeps or cancels (ADR ARC-8).
 */
describe("DiagramJsEditorSessions with the diagram-js canvas", () => {
    let container: HTMLElement | undefined;
    let owner: EditorSessionOwner | undefined;

    function begin({ showStory = true } = {}): {
        port: DiagramJsEditorSessions;
        live: EditorSession;
    } {
        container = document.createElement("div");
        container.style.width = "800px";
        container.style.height = "600px";
        document.body.appendChild(container);
        owner = new EditorSessionOwner(container, "800px", "600px");
        const port = new DiagramJsEditorSessions(owner);
        const live = port.active();
        if (showStory) drawInPlace(port, live, STORY);
        return { port, live };
    }

    /** Holds the session still and draws the document into it in place. */
    function drawInPlace(
        port: DiagramJsEditorSessions,
        session: EditorSession,
        document: DomainStoryDocument,
    ): void {
        port.drawInPlace(port.holdStill(session).still!, {
            story: port.importer(session).prepare(document),
            hostRegistrations: HostIconRegistrations.none(),
        });
    }

    afterEach(() => {
        owner?.destroy();
        container?.remove();
        owner = undefined;
        container = undefined;
    });

    function actorOf(session: EditorSession): Shape {
        return session.diagram
            .get<ElementRegistry>("elementRegistry")
            .get("actor_alice") as Shape;
    }

    function idsShownBy(port: DiagramJsEditorSessions, session: EditorSession) {
        return port
            .exporter(session)
            .createDocument()
            .domainStory.businessObjects.map(
                (record) => (record as { id: string }).id,
            )
            .sort();
    }

    it("draws in place without a commandStack.changed event and leaves nothing to undo or redo", () => {
        const { port, live } = begin();
        const commandStack = live.diagram.get<CommandStack>("commandStack");
        const modeling = live.diagram.get<Modeling>("modeling");
        modeling.moveShape(actorOf(live), { x: 10, y: 0 });
        modeling.moveShape(actorOf(live), { x: 10, y: 0 });
        commandStack.undo();
        const changes: unknown[] = [];
        live.eventBus.on("commandStack.changed", (event: unknown) => {
            changes.push(event);
        });

        drawInPlace(port, live, STORY);

        expect(changes).toEqual([]);
        expect(commandStack.canUndo()).toBe(false);
        expect(commandStack.canRedo()).toBe(false);
    });

    it("closes an open color-picker request exactly once, before drawing in place returns", () => {
        const { port, live } = begin();
        const actor = actorOf(live);
        live.diagram.get<Selection>("selection").select(actor);
        const coordinator = live.diagram.get<ColorPickerCoordinator>(
            "domainStoryColorPickerCoordinator",
        );
        expect(coordinator.request(actor)).toBe(true);
        const closed: string[] = [];
        live.eventBus.on(
            "dst.colorPicker.closed",
            (event: { requestId: string }) => {
                closed.push(event.requestId);
            },
        );

        drawInPlace(port, live, STORY);
        expect(closed).toHaveLength(1);
        port.colorPicker(live).cancelActive();

        expect(closed).toHaveLength(1);
    });

    it("dst.config.changed fires once per draw, after the elements are on the canvas", () => {
        const { port, live } = begin({ showStory: false });
        const registry = live.diagram.get<ElementRegistry>("elementRegistry");
        const drawnWhenFired: string[][] = [];
        live.eventBus.on("dst.config.changed", () => {
            drawnWhenFired.push(
                ["actor_alice", "work_invoice", "activity_writes"].filter(
                    (id) => registry.get(id) !== undefined,
                ),
            );
        });

        drawInPlace(port, live, STORY);

        expect(drawnWhenFired).toEqual([
            ["actor_alice", "work_invoice", "activity_writes"],
        ]);
    });

    it("keeps the canvas element, its container and the injector of the session it draws into in place", () => {
        const { port, live } = begin();
        const svg = container!.querySelector("svg");
        const canvasContainer = live.canvas.getContainer();
        const injector = live.diagram.get("injector");

        drawInPlace(port, live, STORY);

        expect(container!.querySelector("svg")).toBe(svg);
        expect(live.canvas.getContainer()).toBe(canvasContainer);
        expect(live.diagram.get("injector")).toBe(injector);
        expect(port.active()).toBe(live);
    });

    it("draws the story again onto a new background, which is still told apart from the elements", () => {
        const { port, live } = begin();
        const rootBefore = live.canvas.getRootElement();

        drawInPlace(port, live, STORY);

        const root = live.canvas.getRootElement();
        expect(root.id).not.toBe(rootBefore.id);
        expect(isBackground(root)).toBe(true);
        expect(actorOf(live).parent).toBe(root);
        expect(idsShownBy(port, live)).toEqual([
            "activity_writes",
            "actor_alice",
            "work_invoice",
        ]);
    });

    it("draws one prepared story into two sessions that share no element record", () => {
        const { port, live } = begin({ showStory: false });
        const prepared = port.importer(live).prepare(STORY);
        const candidate = port.drawInNewSession({
            purpose: "rehearsal",
            story: prepared,
            hostRegistrations: HostIconRegistrations.none(),
        });
        port.drawInPlace(port.holdStill(live).still!, {
            story: prepared,
            hostRegistrations: HostIconRegistrations.none(),
        });

        candidate.diagram
            .get<{ updateLabel(element: Shape, label: string): void }>(
                "modeling",
            )
            .updateLabel(actorOf(candidate), "Bob");

        const alice = port
            .exporter(live)
            .createDocument()
            .domainStory.businessObjects.find(
                (record) => (record as { id: string }).id === "actor_alice",
            );
        expect(alice).toMatchObject({ name: "Alice" });
        port.dispose(candidate);
    });

    it("cancels a held move, which then moves nothing at its release", () => {
        const { port, live } = begin();
        const actor = actorOf(live);
        const before = { x: actor.x, y: actor.y };
        const at = clientPointOf(live.canvas, { x: 200, y: 200 });
        const hit = live.diagram
            .get<ElementRegistry>("elementRegistry")
            .getGraphics(actor)
            .querySelector(".djs-hit")!;
        const pointer = pressOn(hit, at);
        pointer.moveTo({
            clientX: at.clientX + PAST_DRAG_THRESHOLD,
            clientY: at.clientY + PAST_DRAG_THRESHOLD,
        });
        const dragging = live.diagram.get<Dragging>("dragging");
        expect(dragging.context()).not.toBeNull();

        port.holdStill(live);
        pointer.release();

        expect(dragging.context()).toBeNull();
        expect(live.diagram.get<CommandStack>("commandStack").canUndo()).toBe(
            false,
        );
        expect({ x: actor.x, y: actor.y }).toEqual(before);
    });

    it("restores the imported version, which the version banner shows again", () => {
        const { port, live } = begin();
        drawInPlace(port, live, port.exporter(live).createDocument());
        expect(container!.textContent).toContain("Version 4.0.0");

        port.storyState(live).restore({ importedVersion: "3.0.0" });

        expect(container!.textContent).toContain("Version 3.0.0");
        expect(container!.textContent).not.toContain("Version 4.0.0");
    });

    it("shows no version banner again in a session that had imported no story document and is drawn again from its export", () => {
        const { port, live } = begin({ showStory: false });
        const { document: exported, state } = port.snapshot(live);
        drawInPlace(port, live, exported);

        port.storyState(live).restore(state);

        expect(state).toEqual({ importedVersion: "" });
        expect(container!.textContent).not.toContain("Version");
    });

    it("holds a session still for a listener inside a command only once the command ended", () => {
        const { port, live } = begin();
        const seen: boolean[] = [];
        live.eventBus.on("shape.remove", () => {
            seen.push(port.holdStill(live).still !== undefined);
        });

        live.diagram.get<Modeling>("modeling").removeShape(actorOf(live));

        expect(seen).toEqual([false]);
        expect(port.holdStill(live).still?.session).toBe(live);
    });
});
