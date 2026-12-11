import Diagram from "diagram-js";
import type Canvas from "diagram-js/lib/core/Canvas";
import type EventBus from "diagram-js/lib/core/EventBus";
import type { ModuleDeclaration } from "didi";
import { Ids } from "ids";

import EgonPlugin from "./plugin";
import type { DomainStoryTextRendererConfig } from "../domain";
import { FALLBACK_CANVAS_SIZE } from "../domain/model/ViewportKeeper";
import { reportPostCommitError } from "../../shared/infrastructure/reportError";

export interface EditorSession {
    readonly diagram: Diagram;
    readonly canvas: Canvas;
    readonly eventBus: EventBus;
    readonly iconStyleElement: HTMLStyleElement;
    readonly stagingHost?: HTMLDivElement;
}

type PromotionListener = (
    previous: EditorSession,
    current: EditorSession,
) => void;

type RenewalListener = (session: EditorSession) => void;

/** What an announcement tells what follows the live session. */
export interface SessionChange {
    /**
     * The session announced before, which what follows has followed until
     * now; `current` itself after a redraw in place.
     */
    readonly previous: EditorSession;
    readonly current: EditorSession;
}

type SessionChangeListener = (change: SessionChange) => void;

/**
 * Fires diagram teardown without allowing one faulty listener to strand the
 * listeners and DOM owned by the remaining services.
 */
function destroyEventBus(
    eventBus: EventBus,
    destroy: () => void = () => eventBus.fire("diagram.destroy"),
    reportCleanupError: (error: unknown) => void = reportPostCommitError,
): void {
    const cleanupErrors: unknown[] = [];
    const handleCleanupError = (event: unknown): false => {
        cleanupErrors.push((event as { error: unknown }).error);
        return false;
    };
    eventBus.on("error", handleCleanupError);
    try {
        destroy();
    } catch (error) {
        cleanupErrors.push(error);
    } finally {
        eventBus.off("error", handleCleanupError);
    }
    cleanupErrors.forEach((error) => reportCleanupError(error));
}

/** A failed creation rethrows its own error; its cleanup's errors add nothing. */
function ignoreCleanupError(): void {}

/** Owns the one active diagram-js injector and any isolated import candidate. */
export class EditorSessionOwner {
    private active: EditorSession;
    /** Sessions drawn beside the active one, neither promoted nor disposed. */
    private readonly candidates = new WeakSet<EditorSession>();
    private readonly disposed = new WeakSet<EditorSession>();
    private readonly sessionIds = new Ids();
    private readonly promotionListeners = new Set<PromotionListener>();
    private readonly renewalListeners = new Set<RenewalListener>();
    private readonly sessionChangeListeners = new Set<SessionChangeListener>();
    /** The session announced last, or the first active one. */
    private announced: EditorSession;

    constructor(
        private readonly container: HTMLElement,
        private readonly width: string,
        private readonly height: string,
        private readonly additionalModules: ModuleDeclaration[] = [],
        private readonly textRenderer?: DomainStoryTextRendererConfig,
        private readonly colorPickerEnabled = true,
    ) {
        this.active = this.createSession();
        this.announced = this.active;
    }

    getActiveSession(): EditorSession {
        return this.active;
    }

    getActiveDiagram(): Diagram {
        return this.active.diagram;
    }

    onPromotion(listener: PromotionListener): () => void {
        this.promotionListeners.add(listener);
        return () => this.promotionListeners.delete(listener);
    }

    /**
     * Hears that the active session was cleared and drawn again in place,
     * whether an import was applied or the previous document redrawn
     * (ADR ARC-8). Nothing moves, unlike after a promotion, but deliveries
     * scheduled before no longer apply.
     */
    onRenewal(listener: RenewalListener): () => void {
        this.renewalListeners.add(listener);
        return () => this.renewalListeners.delete(listener);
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
     * still listens to that session (ADR ARC-6).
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
    }

    /** Empties a session in place: its canvas, injector and view stay. */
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

    renew(session: EditorSession): void {
        if (session !== this.active) {
            throw new Error("Only the active editor session can be renewed");
        }
        // Listeners run after the document was drawn, so one that fails
        // must not stop the others from dropping what no longer applies.
        [...this.renewalListeners].forEach((listener) => {
            try {
                listener(session);
            } catch (error) {
                reportPostCommitError(error);
            }
        });
    }

    /**
     * A candidate is laid out in an off-screen staging element of its own in
     * the document, because the host's container may be hidden or not in the
     * document, and then nothing in it can be measured. The staging element
     * is as large as the live canvas, its content box, so the candidate shows
     * a viewport at the same zoom.
     */
    createCandidate(): EditorSession {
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
            const candidate = this.createSession(stagingHost);
            this.candidates.add(candidate);
            return candidate;
        } catch (error) {
            stagingHost.remove();
            throw error;
        }
    }

    /** Atomically make a fully materialized candidate the active session. */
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
        this.candidates.delete(candidate);

        this.promotionListeners.forEach((listener) => {
            try {
                listener(previous, candidate);
            } catch (error) {
                reportPostCommitError(error);
            }
        });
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
        this.promotionListeners.clear();
        this.renewalListeners.clear();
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
            destroyEventBus(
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

    private createSession(stagingHost?: HTMLDivElement): EditorSession {
        const canvasHost = stagingHost ?? this.container;
        const scopeId = this.sessionIds.next();
        const iconStyleElement = document.createElement("style");
        iconStyleElement.setAttribute("data-egon-icons-css", "");
        if (stagingHost) iconStyleElement.media = "not all";
        canvasHost.appendChild(iconStyleElement);

        let diagram: Diagram | undefined;
        let creationEventBus: EventBus | undefined;
        const captureEventBus = (eventBus: EventBus): object => {
            creationEventBus = eventBus;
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
                stagingHost,
            };
        } catch (error) {
            try {
                if (creationEventBus) {
                    destroyEventBus(
                        creationEventBus,
                        () => creationEventBus?.fire("diagram.destroy"),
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
