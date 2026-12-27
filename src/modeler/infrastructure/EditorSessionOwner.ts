import Diagram from "diagram-js";
import type Canvas from "diagram-js/lib/core/Canvas";
import type EventBus from "diagram-js/lib/core/EventBus";
import Clipboard from "diagram-js/lib/features/clipboard/Clipboard";
import type { ModuleDeclaration } from "didi";
import { Ids } from "ids";

import EgonPlugin from "./plugin";
import type { DomainStoryTextRendererConfig } from "../domain";
import type {
    CandidatePurpose,
    SessionPurpose,
} from "../domain/ports/EditorSessionPort";
import { FALLBACK_CANVAS_SIZE } from "../domain/model/ViewportKeeper";
import {
    ownSessionPurpose,
    type OwnedSessionPurpose,
} from "./EditorSessionPurpose";
import { fireEditorEvent } from "./events/editorEvents";
import {
    NEVER_READ_ONLY,
    type EditorReadOnly,
} from "./read-only/EditorReadOnly";
import { installCompletingEvents } from "../../shared/infrastructure/completingEvents";
import { reportPostCommitError } from "../../shared/infrastructure/reportError";
import { fireBusEvent } from "../../shared/infrastructure/eventBusListeners";
import { reachEveryListener } from "./reachEveryListener";

export interface EditorSession {
    readonly diagram: Diagram;
    readonly canvas: Canvas;
    readonly eventBus: EventBus;
    readonly iconStyleElement: HTMLStyleElement;
    readonly purpose: OwnedSessionPurpose;
    readonly stagingHost?: HTMLDivElement;
}

/** What an announcement tells what follows the live session. */
export interface SessionChange {
    /**
     * The session announced before, which what follows has followed until
     * now; `current` itself after a redraw in place.
     */
    readonly previous: EditorSession;
    readonly current: EditorSession;
}

export type SessionChangeListener = (change: SessionChange) => void;

/** A failed creation rethrows its own error; its cleanup's errors add nothing. */
function ignoreCleanupError(): void {}

/** Owns the one active diagram-js injector and any isolated import candidate. */
export class EditorSessionOwner {
    private active: EditorSession;
    /** Sessions drawn beside the active one, neither promoted nor disposed. */
    private readonly candidates = new WeakSet<EditorSession>();
    private readonly disposed = new WeakSet<EditorSession>();
    private readonly sessionIds = new Ids();
    private readonly sessionChangeListeners = new Set<SessionChangeListener>();
    /** The session announced last, or the first active one. */
    private announced: EditorSession;
    /** Shared by every session, so a host hears of each stop once. */
    private readonly reportedStops = new Set<string>();
    /** Where a stop goes; a release hands it its own reporter. */
    private reportStop: (error: unknown) => void = reportPostCommitError;
    /**
     * Every session copies to and pastes from this one, so what the user
     * copied outlives an import, a swap included (ADR ICO-7).
     */
    private readonly clipboard = new Clipboard();

    constructor(
        private readonly container: HTMLElement,
        private readonly width: string,
        private readonly height: string,
        private readonly additionalModules: ModuleDeclaration[] = [],
        private readonly textRenderer?: DomainStoryTextRendererConfig,
        private readonly colorPickerEnabled = true,
        /** The client's lock, which every session reads. */
        private readonly readOnly: EditorReadOnly = NEVER_READ_ONLY,
    ) {
        this.active = this.createSession("live");
        this.announced = this.active;
    }

    getActiveSession(): EditorSession {
        return this.active;
    }

    getActiveDiagram(): Diagram {
        return this.active.diagram;
    }

    /**
     * Hears each announcement that the live session was replaced or drawn
     * again in place, in the order the listeners subscribed. Returns the
     * unsubscribe.
     */
    onSessionChanged(listener: SessionChangeListener): () => void {
        this.sessionChangeListeners.add(listener);
        return () => this.sessionChangeListeners.delete(listener);
    }

    /**
     * Tells what follows the live session that it was replaced or drawn
     * again in place, at the one moment the import chooses and not at the
     * promotion, so the previous session's work can expire while the host
     * still listens to that session (ADR ARC-6). The extension modules of a
     * promoted session hear it last, so what one of them changes then
     * already reaches the host.
     */
    announce(session: EditorSession): void {
        if (session !== this.active) {
            throw new Error("Only the active editor session can be announced");
        }
        const change: SessionChange = {
            previous: this.announced,
            current: session,
        };
        this.announced = session;
        // The live session has changed already, so one listener that fails
        // must not keep the others on the session before.
        [...this.sessionChangeListeners].forEach((listener) => {
            try {
                listener(change);
            } catch (error) {
                reportPostCommitError(error);
            }
        });
        if (change.previous !== session) {
            const { eventBus } = session;
            reachEveryListener(eventBus, () =>
                fireEditorEvent(eventBus, "dst.session.live", {}),
            );
        }
    }

    /**
     * Empties a session in place: its canvas, injector and view stay. A stop
     * of the clear by an extension module is ignored, so the import never
     * draws the next story on top of the previous one (ADR ARC-8, ARC-10).
     */
    clear(session: EditorSession): void {
        this.requireUndisposed(session);
        session.diagram.clear();
    }

    /**
     * A disposed session's canvas and injector are gone, so a change to it
     * would fail halfway or do nothing at all: it is refused instead.
     */
    requireUndisposed(session: EditorSession): void {
        if (this.disposed.has(session)) {
            throw new Error("The editor session is disposed");
        }
    }

    /**
     * A candidate is laid out in an off-screen staging element of its own in
     * the document, because the host's container may be hidden or not in the
     * document, and then nothing in it can be measured. The staging element
     * is as large as the live canvas, its content box, so the candidate shows
     * a viewport at the same zoom.
     */
    createCandidate(purpose: CandidatePurpose): EditorSession {
        const ownerDocument = this.container.ownerDocument;
        const stagingHost = ownerDocument.createElement("div");
        stagingHost.setAttribute("data-egon-import-candidate", "");
        const size = this.stagingSize();
        Object.assign(stagingHost.style, {
            display: "block",
            position: "fixed",
            left: "0",
            top: "0",
            width: `${size.width}px`,
            height: `${size.height}px`,
            visibility: "hidden",
            pointerEvents: "none",
            overflow: "hidden",
        });
        (ownerDocument.body ?? ownerDocument.documentElement).appendChild(
            stagingHost,
        );

        try {
            const candidate = this.createSession(purpose, stagingHost);
            this.candidates.add(candidate);
            return candidate;
        } catch (error) {
            stagingHost.remove();
            throw error;
        }
    }

    /**
     * Atomically make a fully materialized candidate the active session.
     * What follows the live session hears of it only from `announce`.
     */
    promote(candidate: EditorSession): EditorSession {
        // A session promoted before keeps its staging element's reference,
        // and a disposed one has no canvas left to move.
        if (!candidate.stagingHost || !this.candidates.has(candidate)) {
            throw new Error("Only a candidate editor session can be promoted");
        }

        const previous = this.active;
        const previousCanvas = previous.canvas.getContainer();
        const candidateCanvas = candidate.canvas.getContainer();
        const previousMedia = previous.iconStyleElement.media;
        const previousHadFocus = previous.canvas.isFocused();

        try {
            // The two icon sets may reuse class names. Keep exactly one
            // stylesheet active throughout the swap so preparation cannot
            // restyle the document the user is still looking at.
            previous.iconStyleElement.media = "not all";
            this.container.insertBefore(
                candidate.iconStyleElement,
                previous.iconStyleElement,
            );
            this.container.insertBefore(candidateCanvas, previousCanvas);
        } catch (error) {
            // Only the moves can fail, and before them nothing but the live
            // stylesheet changed: the candidate's stays out of effect from
            // its creation on.
            previous.iconStyleElement.media = previousMedia;
            candidate.stagingHost.append(
                candidate.iconStyleElement,
                candidateCanvas,
            );
            throw error;
        }
        candidate.iconStyleElement.media = "";
        this.active = candidate;
        candidate.purpose.becomeLive();
        this.candidates.delete(candidate);

        candidate.stagingHost.remove();
        // The canvas left the staging element for the host's container, which
        // may differ in size or have none; the swap has happened.
        try {
            candidate.canvas.resized();
        } catch (error) {
            reportPostCommitError(error);
        }
        // The previous canvas leaves the document with its disposal, which
        // drops the focus to the body and stops the user's keyboard
        // shortcuts until they click the canvas again. `Canvas.focus()`
        // focuses with `preventScroll`, so the host's page stays where it is.
        if (previousHadFocus) {
            candidate.canvas.focus();
        }
        return previous;
    }

    /** A stop during the teardown is one of its errors. */
    private tearDown(
        eventBus: EventBus,
        destroy: () => void,
        reportCleanupError: (error: unknown) => void,
    ): void {
        const reportStop = this.reportStop;
        this.reportStop = reportCleanupError;
        try {
            reachEveryListener(eventBus, destroy, reportCleanupError);
        } finally {
            this.reportStop = reportStop;
        }
    }

    private reportStoppedEvent(eventName: string): void {
        // A failed creation's teardown reports nothing, so its stop must not
        // keep a later session's stop of the same event from the host.
        if (
            this.reportStop === ignoreCleanupError ||
            this.reportedStops.has(eventName)
        ) {
            return;
        }
        this.reportedStops.add(eventName);
        this.reportStop(
            new Error(
                `An extension module stopped ${eventName}: one of its listeners returned a value or called ` +
                    `stopPropagation() or preventDefault(). The core relies on every listener of ${eventName}, ` +
                    `so the stop was ignored (ADR ARC-10).`,
            ),
        );
    }

    private stagingSize(): { width: number; height: number } {
        const liveCanvas = this.active.canvas.getContainer();
        const width = liveCanvas.clientWidth;
        const height = liveCanvas.clientHeight;
        return width > 0 && height > 0
            ? { width, height }
            : FALLBACK_CANVAS_SIZE;
    }

    /**
     * Disposes a session beside the active one, once; the active one goes
     * only with `destroy`. Errors of the session's own cleanup go to
     * `reportCleanupError`, by default the post-commit error reporter.
     */
    dispose(
        session: EditorSession,
        reportCleanupError: (error: unknown) => void = reportPostCommitError,
    ): void {
        if (session === this.active) {
            throw new Error("The active editor session cannot be disposed");
        }
        if (this.disposed.has(session)) {
            throw new Error("The editor session is already disposed");
        }
        this.release(session, reportCleanupError);
    }

    destroy(reportCleanupError?: (error: unknown) => void): void {
        this.sessionChangeListeners.clear();
        this.release(this.active, reportCleanupError);
    }

    private release(
        session: EditorSession,
        reportCleanupError: (error: unknown) => void = reportPostCommitError,
    ): void {
        this.candidates.delete(session);
        this.disposed.add(session);
        const canvasContainer =
            typeof session.canvas.getContainer === "function"
                ? session.canvas.getContainer()
                : undefined;
        try {
            this.tearDown(
                session.eventBus,
                () => session.diagram.destroy(),
                reportCleanupError,
            );
        } finally {
            canvasContainer?.remove();
            session.iconStyleElement.remove();
            session.stagingHost?.remove();
        }
    }

    private createSession(
        purposeAtTheStart: SessionPurpose,
        stagingHost?: HTMLDivElement,
    ): EditorSession {
        const purpose = ownSessionPurpose(purposeAtTheStart);
        const canvasHost = stagingHost ?? this.container;
        const scopeId = this.sessionIds.next();
        const iconStyleElement = document.createElement("style");
        iconStyleElement.setAttribute("data-egon-icons-css", "");
        if (stagingHost) iconStyleElement.media = "not all";
        canvasHost.appendChild(iconStyleElement);

        let diagram: Diagram | undefined;
        let creationEventBus: EventBus | undefined;
        // The first module, so the events the core relies on complete
        // before the core or an extension module registers a listener.
        const captureEventBus = (eventBus: EventBus): object => {
            creationEventBus = eventBus;
            installCompletingEvents(eventBus, (eventName) =>
                this.reportStoppedEvent(eventName),
            );
            return {};
        };
        (captureEventBus as any).$inject = ["eventBus"];
        try {
            diagram = new Diagram({
                canvas: {
                    container: canvasHost,
                    width: this.width,
                    height: this.height,
                },
                domainStoryIconStyleSheet: {
                    styleElement: iconStyleElement,
                    scopeId,
                },
                ...(this.textRenderer
                    ? { textRenderer: this.textRenderer }
                    : {}),
                domainStoryColorPicker: {
                    enabled: this.colorPickerEnabled,
                },
                modules: [
                    {
                        __init__: ["domainStoryCreationCleanup"],
                        domainStoryCreationCleanup: [
                            "factory",
                            captureEventBus,
                        ],
                    },
                    EgonPlugin,
                    {
                        clipboard: ["value", this.clipboard],
                        editorSessionPurpose: ["value", purpose.service],
                        editorReadOnly: ["value", this.readOnly],
                    },
                    ...this.additionalModules,
                ],
            });
            const canvas = diagram.get<Canvas>("canvas");
            const eventBus = diagram.get<EventBus>("eventBus");
            canvas.getContainer().setAttribute("data-egon-icon-scope", scopeId);
            canvas.getRootElement();
            return {
                diagram,
                canvas,
                eventBus,
                iconStyleElement,
                purpose,
                stagingHost,
            };
        } catch (error) {
            try {
                const failedEventBus = creationEventBus;
                if (failedEventBus) {
                    this.tearDown(
                        failedEventBus,
                        () => fireBusEvent(failedEventBus, "diagram.destroy"),
                        ignoreCleanupError,
                    );
                } else {
                    diagram?.destroy();
                }
            } catch (cleanupError) {
                reportPostCommitError(cleanupError);
            } finally {
                iconStyleElement.remove();
            }
            throw error;
        }
    }
}
