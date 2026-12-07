// A host loads the package's styles. Without them an element's hit area
// takes no pointer.
import "diagram-js/assets/diagram-js.css";
import "../../../../styles.scss";

import type Canvas from "diagram-js/lib/core/Canvas";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type { ModuleDeclaration } from "didi";
import type { CollaborativeModeler } from "@miragon/modeler-api";
import { attachedHost } from "@miragon/modeler-api/conformance";
import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import { createCollaborativeModeler } from "../createCollaborativeModeler";
import {
    centreOf,
    type ClientPoint,
    type HeldPointer,
    pressOn,
} from "../../../../__tests__/helpers/pointer";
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
}

/** Follows every editor session; the newest is the live one. */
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
                    (canvas: Canvas, elementRegistry: ElementRegistry) => {
                        sessions.push({ canvas, elementRegistry });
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

function windowErrors(): { errors: string[]; stop(): void } {
    const errors: string[] = [];
    const onError = (event: ErrorEvent): void => {
        errors.push(String(event.error ?? event.message));
        event.preventDefault();
    };
    const onRejection = (event: PromiseRejectionEvent): void => {
        errors.push(String(event.reason));
        event.preventDefault();
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return {
        errors,
        stop: () => {
            window.removeEventListener("error", onError);
            window.removeEventListener("unhandledrejection", onRejection);
        },
    };
}

function shifted(at: ClientPoint, distance: number): ClientPoint {
    return { clientX: at.clientX + distance, clientY: at.clientY + distance };
}

function canvasOf(host: HTMLElement): Element | null {
    return host.querySelector(".djs-container");
}

/** The release a user's later mouseup gives, on the page. */
function releaseOnThePage(at: ClientPoint): void {
    document.dispatchEvent(
        new MouseEvent("mouseup", {
            ...at,
            bubbles: true,
            cancelable: true,
            view: window,
        }),
    );
}

const mounted: { client: CollaborativeModeler; host: HTMLElement }[] = [];
let stopRecording: (() => void) | undefined;

afterEach(() => {
    stopRecording?.();
    stopRecording = undefined;
    mounted.splice(0).forEach(({ client, host }) => {
        client.destroy();
        host.parentElement?.remove();
    });
});

async function mountedClient(): Promise<{
    client: CollaborativeModeler;
    host: HTMLElement;
    session: Session;
}> {
    await page.viewport(1000, 800);
    const probe = sessionProbe();
    // An unfitted view keeps the story where its coordinates say.
    const client = createCollaborativeModeler({
        fitOnImport: false,
        additionalModules: [probe.module],
    });
    const host = attachedHost();
    mounted.push({ client, host });
    client.attachTo(host);
    await client.importText(buyingACinemaTicket);
    return { client, host, session: probe.live() };
}

/** A move of the actor `shape_1001`, past the drag threshold, over the root. */
function moveTheActor(session: Session): {
    pointer: HeldPointer;
    end: ClientPoint;
} {
    const hit = session.elementRegistry
        .getGraphics("shape_1001")
        .querySelector(".djs-hit")!;
    const start = centreOf(hit);
    const pointer = pressOn(hit, start);
    const root = session.elementRegistry.getGraphics(
        session.canvas.getRootElement(),
    );
    pointer.moveTo(shifted(start, PAST_THRESHOLD / 2), root);
    const end = shifted(start, PAST_THRESHOLD);
    pointer.moveTo(end, root);
    return { pointer, end };
}

describe("a destroy of the collaborative client while the user's input runs", () => {
    it("throws nothing from a drop whose change listener destroyed the client, calls no later listener, and a later release reaches nothing", async () => {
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
        const { pointer, end } = moveTheActor(session);

        pointer.release();

        expect(heard).toEqual(["the destroying listener"]);
        // diagram-js goes on with the drop after its change listeners.
        expect(canvasOf(host)).not.toBeNull();
        await expect.poll(() => canvasOf(host)).toBeNull();

        releaseOnThePage(end);

        expect(heard).toEqual(["the destroying listener"]);
        expect(recorded.errors).toEqual([]);
    });

    it("throws nothing when the client is destroyed while a move is held, and a later release reaches nothing", async () => {
        const { client, host, session } = await mountedClient();
        const heard: string[] = [];
        client.onContentChanged(() => heard.push("a change"));
        const recorded = windowErrors();
        stopRecording = recorded.stop;
        const { pointer } = moveTheActor(session);

        client.destroy();

        expect(canvasOf(host)).toBeNull();

        pointer.release();

        expect(heard).toEqual([]);
        expect(recorded.errors).toEqual([]);
    });
});
