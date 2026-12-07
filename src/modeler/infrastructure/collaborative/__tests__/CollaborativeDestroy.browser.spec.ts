// A host loads the package's styles. Without them an element's hit area
// takes no pointer.
import "diagram-js/assets/diagram-js.css";
import "../../../../styles.scss";

import type Canvas from "diagram-js/lib/core/Canvas";
import type EventBus from "diagram-js/lib/core/EventBus";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type { ModuleDeclaration } from "didi";
import type { CollaborativeModeler } from "@miragon/modeler-api";
import { attachedHost } from "@miragon/modeler-api/conformance";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";

import { createCollaborativeModeler } from "../createCollaborativeModeler";
import {
    centreOf,
    type ClientPoint,
    type HeldPointer,
    pressOn,
} from "../../../../__tests__/helpers/pointer";
import { windowErrors } from "../../../../__tests__/helpers/windowErrors";
import buyingACinemaTicket from "./fixtures/buying-a-cinema-ticket.egn?raw";

/**
 * A host may destroy the client from its listener while the user's input
 * still runs (ADR API-4). Browser tier (ADR TST-2): the input is diagram-js's
 * own pointer handling, driven by DOM events on a real canvas that an import
 * drew, and the client mounts through its production factory, so a deferred
 * teardown waits for the factory's next task.
 */

/** Further than Dragging's threshold of 5 px, along both axes. */
const PAST_THRESHOLD = 40;

interface Session {
    canvas: Canvas;
    elementRegistry: ElementRegistry;
    eventBus: EventBus;
}

/**
 * Follows every editor session that is not destroyed. Between imports that
 * is only the live one, since an import lets its rehearsal go (ADR ARC-8).
 */
function sessionProbe(): { module: ModuleDeclaration; live(): Session } {
    const sessions: Session[] = [];
    return {
        module: {
            __init__: ["destroySessionProbe"],
            destroySessionProbe: [
                "factory",
                [
                    "canvas",
                    "elementRegistry",
                    "eventBus",
                    (
                        canvas: Canvas,
                        elementRegistry: ElementRegistry,
                        eventBus: EventBus,
                    ) => {
                        const session = { canvas, elementRegistry, eventBus };
                        sessions.push(session);
                        eventBus.on("diagram.destroy", () => {
                            sessions.splice(sessions.indexOf(session), 1);
                        });
                        return {};
                    },
                ],
            ],
        },
        live: () => {
            const session = sessions[sessions.length - 1];
            if (!session) throw new Error("The client has no editor session");
            return session;
        },
    };
}

/**
 * A host's module whose cleanup fails when an editor session is removed,
 * once armed: the import that mounts the client also retires a session.
 */
function failingCleanup(failure: Error): {
    module: ModuleDeclaration;
    arm(): void;
} {
    let armed = false;
    return {
        module: {
            __init__: ["failingCleanup"],
            failingCleanup: [
                "factory",
                [
                    "eventBus",
                    (eventBus: EventBus) => {
                        eventBus.on("diagram.destroy", () => {
                            if (armed) throw failure;
                        });
                        return {};
                    },
                ],
            ],
        },
        arm: () => {
            armed = true;
        },
    };
}

/** Dragging's own steps of a drag, in the order the session's bus fires them. */
function dragSteps(session: Session): string[] {
    const steps: string[] = [];
    for (const step of ["cancel", "cleanup", "end"]) {
        session.eventBus.on(`drag.${step}`, () => {
            steps.push(step);
        });
    }
    return steps;
}

function shifted(at: ClientPoint, distance: number): ClientPoint {
    return { clientX: at.clientX + distance, clientY: at.clientY + distance };
}

function canvasOf(host: HTMLElement): Element | null {
    return host.querySelector(".djs-container");
}

const mounted: { client: CollaborativeModeler; host: HTMLElement }[] = [];
let stopRecording: (() => void) | undefined;

afterEach(() => {
    vi.restoreAllMocks();
    stopRecording?.();
    stopRecording = undefined;
    mounted.splice(0).forEach(({ client, host }) => {
        client.destroy();
        host.parentElement?.remove();
    });
});

async function mountedClient(
    additionalModules: ModuleDeclaration[] = [],
): Promise<{
    client: CollaborativeModeler;
    host: HTMLElement;
    session: Session;
}> {
    await page.viewport(1000, 800);
    const probe = sessionProbe();
    // An unfitted view keeps the story where its coordinates say.
    const client = createCollaborativeModeler({
        fitOnImport: false,
        additionalModules: [probe.module, ...additionalModules],
    });
    const host = attachedHost();
    mounted.push({ client, host });
    client.attachTo(host);
    await client.importText(buyingACinemaTicket);
    return { client, host, session: probe.live() };
}

/** A move of the actor `shape_1001`, past the drag threshold, over the root. */
function moveTheActor(session: Session): { pointer: HeldPointer } {
    const hit = session.elementRegistry
        .getGraphics("shape_1001")
        .querySelector(".djs-hit")!;
    const start = centreOf(hit);
    const pointer = pressOn(hit, start);
    const root = session.elementRegistry.getGraphics(
        session.canvas.getRootElement(),
    );
    pointer.moveTo(shifted(start, PAST_THRESHOLD / 2), root);
    pointer.moveTo(shifted(start, PAST_THRESHOLD), root);
    return { pointer };
}

describe("a destroy of the collaborative client while the user's input runs", () => {
    it("throws nothing from a drop whose change listener destroyed the client, and calls no later listener", async () => {
        const { client, host, session } = await mountedClient();
        const heard: string[] = [];
        client.onContentChanged(() => {
            heard.push("the destroying listener");
            client.destroy();
            client.destroy();
        });
        client.onContentChanged(() => heard.push("a later listener"));
        const recorded = windowErrors();
        stopRecording = recorded.stop;
        const { pointer } = moveTheActor(session);

        pointer.release();

        expect(heard).toEqual(["the destroying listener"]);
        // diagram-js goes on with the drop after its change listeners.
        expect(canvasOf(host)).not.toBeNull();
        await expect.poll(() => canvasOf(host)).toBeNull();
        expect(heard).toEqual(["the destroying listener"]);
        expect(recorded.errors).toEqual([]);
    });

    it("keeps the error of a teardown that waited for a drop from the window", async () => {
        const failure = new Error("the host's cleanup failed");
        const cleanup = failingCleanup(failure);
        const { client, host, session } = await mountedClient([cleanup.module]);
        cleanup.arm();
        const logged = vi.spyOn(console, "error").mockImplementation(() => {});
        client.onContentChanged(() => client.destroy());
        const recorded = windowErrors();
        stopRecording = recorded.stop;
        const { pointer } = moveTheActor(session);

        pointer.release();
        await expect.poll(() => canvasOf(host)).toBeNull();

        expect(recorded.errors).toEqual([]);
        expect(logged).toHaveBeenCalledWith(failure);
    });

    it("cancels a held move through Dragging's own cancel when destroyed at rest, so a later release ends no drag", async () => {
        const { client, host, session } = await mountedClient();
        const recorded = windowErrors();
        stopRecording = recorded.stop;
        const { pointer } = moveTheActor(session);
        const steps = dragSteps(session);

        client.destroy();

        expect(canvasOf(host)).toBeNull();
        expect(steps).toEqual(["cancel", "cleanup"]);

        pointer.release();

        expect(steps).toEqual(["cancel", "cleanup"]);
        expect(recorded.errors).toEqual([]);
    });
});
