// A host loads the package's styles. Without them an element's hit area
// takes no pointer, and the drag would miss the actor.
import "diagram-js/assets/diagram-js.css";
import "../../../../styles.scss";

import type Canvas from "diagram-js/lib/core/Canvas";
import type { ModuleDeclaration } from "didi";
import type { CollaborativeModeler } from "@miragon/modeler-api";
import { attachedHost } from "@miragon/modeler-api/conformance";
import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import { createCollaborativeModeler } from "../createCollaborativeModeler";
import buyingACinemaTicket from "./fixtures/buying-a-cinema-ticket.egn?raw";
import filingAnInvoice from "./fixtures/filing-an-invoice.egn?raw";

/**
 * Browser tier: the drop is a real pointer drag on a real canvas, and the
 * import it triggers draws a story (ADR TST-2). The client mounts through
 * its production factory, so the import waits for the factory's next task,
 * after every step of the drop's input handlers (ADR API-4).
 */

const SVG_NAMESPACE = "http://www.w3.org/2000/svg";

/** Follows the canvas of every editor session; the newest is the live one. */
function canvasProbe(): { module: ModuleDeclaration; canvas(): Canvas } {
    const canvases: Canvas[] = [];
    return {
        module: {
            __init__: ["importQueueCanvasProbe"],
            importQueueCanvasProbe: [
                "factory",
                [
                    "canvas",
                    (canvas: Canvas) => {
                        canvases.push(canvas);
                        return {};
                    },
                ],
            ],
        },
        canvas: () => {
            const canvas = canvases[canvases.length - 1];
            if (!canvas) throw new Error("The client has no editor session");
            return canvas;
        },
    };
}

/**
 * Playwright drops at the centre of an element; an empty stretch of the
 * canvas has none, so this stands in for the root there.
 */
function dropTargetOnTheRoot(canvas: Canvas): SVGElement {
    const target = document.createElementNS(SVG_NAMESPACE, "ellipse");
    target.setAttribute("class", "djs-element");
    target.setAttribute("data-element-id", canvas.getRootElement().id);
    target.setAttribute("cx", "300");
    target.setAttribute("cy", "520");
    target.setAttribute("rx", "30");
    target.setAttribute("ry", "30");
    target.setAttribute("fill", "rgba(0, 0, 0, 0.001)");
    canvas.getContainer().querySelector("svg")!.appendChild(target);
    return target;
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

const mounted: { modeler: CollaborativeModeler; host: HTMLElement }[] = [];

afterEach(async () => {
    await userEvent.cleanup();
    mounted.splice(0).forEach(({ modeler, host }) => {
        modeler.destroy();
        host.parentElement?.remove();
    });
});

describe("the import queue of the collaborative client", () => {
    it("runs an import from the change listener of a real drop once the drop has ended, with nothing thrown to the window", async () => {
        await page.viewport(1000, 800);
        const probe = canvasProbe();
        // An unfitted view keeps the story where its coordinates say.
        const modeler = createCollaborativeModeler({
            fitOnImport: false,
            additionalModules: [probe.module],
        });
        const host = attachedHost();
        mounted.push({ modeler, host });
        modeler.attachTo(host);
        await modeler.importText(filingAnInvoice);
        const imported = modeler.exportText();
        await modeler.importText(buyingACinemaTicket);
        const dropped = modeler.exportText();

        let importing: Promise<unknown> | undefined;
        const exportsInTheListener: string[] = [];
        const stopListening = modeler.onContentChanged(() => {
            if (importing) return;
            const atTheCall = modeler.exportText();
            importing = modeler.importText(filingAnInvoice);
            exportsInTheListener.push(atTheCall, modeler.exportText());
        });
        // A host's own listener for the release, after the drop's: diagram-js
        // binds its release listener when the press starts and stops the
        // release's propagation, so this one goes on the same node and phase
        // at the first move of the press. By then the drop's handler and
        // every microtask after it have run, but not the next task.
        const exportsAtTheEndOfTheRelease: string[] = [];
        const recordTheEndOfTheRelease = (): void => {
            if (importing)
                exportsAtTheEndOfTheRelease.push(modeler.exportText());
        };
        let pressed = false;
        const notePress = (): void => {
            pressed = true;
        };
        const listenForTheRelease = (): void => {
            if (!pressed) return;
            window.removeEventListener("mousemove", listenForTheRelease, true);
            document.addEventListener(
                "mouseup",
                recordTheEndOfTheRelease,
                true,
            );
        };
        window.addEventListener("mousedown", notePress, true);
        window.addEventListener("mousemove", listenForTheRelease, true);
        const errors = windowErrors();
        try {
            const actor = host.querySelector(
                '[data-element-id="shape_1001"] .djs-hit',
            )!;
            const dropTarget = dropTargetOnTheRoot(probe.canvas());
            await userEvent.dragAndDrop(actor, dropTarget, { steps: 10 });
            dropTarget.remove();
            await expect.poll(() => importing).toBeDefined();

            await expect(importing).resolves.toEqual({ warnings: [] });
            const exportedWhenSettled = modeler.exportText();
            await new Promise((resolve) => setTimeout(resolve, 50));

            const [atTheCall, rightAfterTheCall] = exportsInTheListener;
            expect(atTheCall).not.toBe(dropped);
            expect(rightAfterTheCall).toBe(atTheCall);
            expect(exportsAtTheEndOfTheRelease).toEqual([atTheCall]);
            expect(exportedWhenSettled).toBe(imported);
            expect(modeler.exportText()).toBe(imported);
            expect(errors.errors).toEqual([]);
        } finally {
            errors.stop();
            window.removeEventListener("mousedown", notePress, true);
            window.removeEventListener("mousemove", listenForTheRelease, true);
            document.removeEventListener(
                "mouseup",
                recordTheEndOfTheRelease,
                true,
            );
            stopListening();
        }
    });
});
