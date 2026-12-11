import type { DomainStoryDocument } from "../../story/domain/DomainStoryDocument";
import type { HostIconRegistrations } from "../../iconSet/domain/HostIconRegistrations";
import type { ViewportData } from "../domain/model/Viewport";
import type { ErrorReporter } from "../domain/ports/ErrorReporter";
import type {
    EditorSessionPort,
    PreparedStory,
    SessionFollower,
    StoryState,
    SuspendedInteraction,
} from "../domain/ports/EditorSessionPort";

/** Visual exports still running, which no longer apply after an import. */
export interface PendingExports {
    abortPending(): void;
}

export interface ImportTransactionPorts<
    Session,
    Prepared extends PreparedStory,
> {
    readonly sessions: EditorSessionPort<Session, Prepared>;
    readonly pendingExports: PendingExports;
    readonly hostSubscriptions: SessionFollower<Session>;
    readonly replay: SessionFollower<Session>;
    readonly errors: ErrorReporter;
}

/** What an import read from the story document it committed. */
export interface ImportReading {
    /** The EGN version the parser read the story document as (ADR DOC-1). */
    readonly importedVersion: string;
    /** The connections the import repair dropped, in document order (ADR DOC-2). */
    readonly removedConnectionIds: readonly string[];
}

/** A document built completely in a candidate beside the live session. */
interface Rehearsed<Session, Prepared> {
    /** The session that was live when the import started. */
    readonly previous: Session;
    readonly candidate: Session;
    readonly prepared: Prepared;
    /**
     * The document the candidate was drawn from. A prepared story is drawn
     * once, so a draw into another session prepares it again from this.
     */
    readonly document: DomainStoryDocument;
}

/** What holding the live session still left behind. */
interface Stillness {
    /**
     * Whether the held gesture was cancelled and the open interaction
     * suspended, so that the live session may be cleared (ADR ARC-8).
     */
    readonly heldStill: boolean;
    readonly suspended: SuspendedInteraction | undefined;
}

/** What drawing the previous document again needs, taken before the clear. */
interface PreviousDocument {
    readonly document: DomainStoryDocument;
    readonly hostRegistrations: HostIconRegistrations;
    /** `undefined` when the live canvas keeps no view (ADR ARC-6). */
    readonly viewport: ViewportData | undefined;
    /**
     * Restored after a redraw, which drew the export and so states the
     * current version; a failure leaves the document shown and is reported.
     */
    readonly state: StoryState;
}

/** A rehearsal that the live session is ready to receive in place. */
interface ReadyToApply<Prepared> {
    readonly previous: PreviousDocument;
    /** The rehearsed document, prepared again for the live session. */
    readonly prepared: Prepared;
    /** The previous document, prepared for a redraw in the live session. */
    readonly preparedPrevious: Prepared;
}

/**
 * The previous document is shown again, and the import rejects with the
 * failure of the apply in place.
 */
type Rejection<S> = {
    readonly path: "redrawn" | "rebuilt";
    readonly live: S;
    readonly error: unknown;
};

/** Where an import ended that may have changed the live session. */
type Ending<S> =
    { readonly path: "inPlace" | "swap"; readonly live: S } | Rejection<S>;

/**
 * The import of ADR ARC-6, synchronous and atomic. It rehearses the document
 * in a candidate session, holds the live session still, and applies the
 * document in place to it, which keeps its canvas element, its injector and
 * its view (ADR ARC-8). An import that cannot be applied in place swaps the
 * candidate in instead, before anything changes (ADR ARC-6). Applying that
 * throws draws the previous document again in place, and a redraw that
 * throws too promotes a session rebuilt from it; both reject the import.
 *
 * A rehearsal that fails leaves the live session, its subscriptions, its
 * pending work, its interaction and its gesture untouched. A rejection after
 * a change reopens the interaction on the session live afterwards and
 * publishes nothing; the cancelled gesture does not come back. After the
 * commit, a failure is reported and never turns the import into a failure.
 */
export class ImportTransaction<Session, Prepared extends PreparedStory> {
    private running = false;

    constructor(
        private readonly ports: ImportTransactionPorts<Session, Prepared>,
    ) {}

    /**
     * Returns what it read, taken from the rehearsal before anything is
     * published, so a host that destroys the client from a callback still
     * gets it.
     */
    run(document: DomainStoryDocument): ImportReading {
        if (this.running) {
            throw new Error("Cannot start a reentrant import");
        }
        this.running = true;
        try {
            const rehearsed = this.rehearse(document);
            const { prepared } = rehearsed;
            const reading: ImportReading = {
                importedVersion: prepared.metadata.version,
                removedConnectionIds: prepared.removedConnections.map(
                    (connection) => connection.id,
                ),
            };
            const stillness = this.holdStill(rehearsed.previous);
            const ending = this.show(rehearsed, stillness);
            if ("error" in ending) {
                this.completeRejection(rehearsed, ending, stillness);
            } else {
                this.completeCommit(rehearsed, ending.live, stillness);
            }
            return reading;
        } finally {
            this.running = false;
        }
    }

    private rehearse(
        document: DomainStoryDocument,
    ): Rehearsed<Session, Prepared> {
        const { sessions } = this.ports;
        const previous = sessions.active();
        const prepared = sessions.importer(previous).prepare(document);
        const viewport = sessions.viewport(previous).get();

        const candidate = sessions.createCandidate();
        try {
            // Only the host's registrations: the artwork the previous story
            // document brought must not reach this one (ADR ICO-7).
            sessions
                .iconCatalog(candidate)
                .restoreHostRegistrations(
                    sessions.iconCatalog(previous).readHostRegistrations(),
                );
            sessions.importer(candidate).materialize(prepared);
            // A previous session that keeps no view leaves the candidate's
            // own, as a client that has not shown a story yet has it.
            if (viewport) sessions.viewport(candidate).set(viewport);
        } catch (error) {
            this.letGo([candidate]);
            throw error;
        }
        return { previous, candidate, prepared, document };
    }

    /**
     * Only an import whose rehearsal succeeded touches what the user is
     * doing, and it never commits the interaction: a remote re-import must
     * not cost the user what they were typing (ADR EDT-7). Both must stop
     * before the live session is cleared, which diagram-js would otherwise
     * go on dragging or editing (ADR ARC-8).
     */
    private holdStill(previous: Session): Stillness {
        const { sessions } = this.ports;
        const cancelled = this.reportFailureOf(() =>
            sessions.gesture(previous).cancelHeld(),
        );
        let suspended: SuspendedInteraction | undefined;
        const suspendedAll = this.reportFailureOf(() => {
            suspended = sessions.interaction(previous).suspend();
        });
        return { heldStill: cancelled && suspendedAll, suspended };
    }

    /**
     * Throws when the swap fails, which changed nothing, and when the last
     * fallback can restore no session, so that the host has to destroy the
     * client (ADR ARC-8). Either way the interaction reopens on the active
     * session and the candidate goes.
     */
    private show(
        rehearsed: Rehearsed<Session, Prepared>,
        { heldStill, suspended }: Stillness,
    ): Ending<Session> {
        try {
            const ready = heldStill ? this.readyToApply(rehearsed) : undefined;
            return ready
                ? this.applyInPlace(rehearsed.previous, ready)
                : this.swap(rehearsed.candidate);
        } catch (error) {
            this.resumeOn(this.ports.sessions.active(), suspended);
            this.letGo([rehearsed.candidate]);
            throw error;
        }
    }

    /**
     * `undefined` when the import is not applied in place. The rest of a
     * running command would act on elements the clear removed (ADR ARC-8).
     * Nothing here changes the live session, so the swap is still open. The
     * previous document is prepared here too, so a snapshot that cannot be
     * drawn again is found before the clear.
     */
    private readyToApply({
        previous: live,
        document,
    }: Rehearsed<Session, Prepared>): ReadyToApply<Prepared> | undefined {
        const { sessions, errors } = this.ports;
        try {
            if (sessions.commandStack(live).isRunning()) return undefined;
            const previous: PreviousDocument = {
                document: sessions.exporter(live).createDocument(),
                hostRegistrations: sessions
                    .iconCatalog(live)
                    .readHostRegistrations(),
                viewport: sessions.viewport(live).get(),
                state: sessions.storyState(live).read(),
            };
            const importer = sessions.importer(live);
            return {
                previous,
                prepared: importer.prepare(document),
                preparedPrevious: importer.prepare(previous.document),
            };
        } catch (error) {
            errors.report(error);
            return undefined;
        }
    }

    private applyInPlace(
        live: Session,
        ready: ReadyToApply<Prepared>,
    ): Ending<Session> {
        try {
            this.draw(live, ready.previous.hostRegistrations, ready.prepared);
        } catch (applyFailure) {
            return this.redraw(live, ready, applyFailure);
        }
        this.reportFailureOf(() => this.ports.sessions.renew(live));
        return { path: "inPlace", live };
    }

    /** ADR ARC-6's swap: the rehearsed candidate becomes the live session. */
    private swap(candidate: Session): Ending<Session> {
        this.ports.sessions.promote(candidate);
        return { path: "swap", live: candidate };
    }

    /**
     * The host's registrations come back before the drawing, so the artwork
     * the previous story document brought is gone (ADR ICO-7).
     */
    private draw(
        session: Session,
        hostRegistrations: HostIconRegistrations,
        prepared: Prepared,
    ): void {
        const { sessions } = this.ports;
        sessions.clear(session);
        sessions
            .iconCatalog(session)
            .restoreHostRegistrations(hostRegistrations);
        sessions.importer(session).materialize(prepared);
    }

    private redraw(
        live: Session,
        { previous, preparedPrevious }: ReadyToApply<Prepared>,
        applyFailure: unknown,
    ): Rejection<Session> {
        try {
            this.draw(live, previous.hostRegistrations, preparedPrevious);
        } catch (redrawFailure) {
            return this.rebuild(previous, applyFailure, redrawFailure);
        }
        this.restoreStateOf(live, previous.state);
        this.reportFailureOf(() => this.ports.sessions.renew(live));
        return { path: "redrawn", live, error: applyFailure };
    }

    /**
     * The last fallback: the canvas element is replaced (ADR ARC-8). The
     * import rejects with the apply failure, and the redraw failure is
     * reported, because nothing else would tell of it.
     */
    private rebuild(
        previous: PreviousDocument,
        applyFailure: unknown,
        redrawFailure: unknown,
    ): Rejection<Session> {
        const { sessions, errors } = this.ports;
        let rebuilt: Session | undefined;
        try {
            rebuilt = sessions.createCandidate();
            sessions
                .iconCatalog(rebuilt)
                .restoreHostRegistrations(previous.hostRegistrations);
            // A prepared story is drawn only once, so the snapshot is
            // prepared again.
            const importer = sessions.importer(rebuilt);
            importer.materialize(importer.prepare(previous.document));
            if (previous.viewport)
                sessions.viewport(rebuilt).set(previous.viewport);
            sessions.promote(rebuilt);
        } catch (lastFailure) {
            errors.report(applyFailure);
            errors.report(redrawFailure);
            if (rebuilt !== undefined) this.letGo([rebuilt]);
            throw lastFailure;
        }
        errors.report(redrawFailure);
        this.restoreStateOf(rebuilt, previous.state);
        return { path: "rebuilt", live: rebuilt, error: applyFailure };
    }

    private restoreStateOf(session: Session, state: StoryState): void {
        this.reportFailureOf(() =>
            this.ports.sessions.storyState(session).restore(state),
        );
    }

    private completeCommit(
        rehearsed: Rehearsed<Session, Prepared>,
        live: Session,
        { suspended }: Stillness,
    ): void {
        const { previous, prepared } = rehearsed;
        const { hostSubscriptions, replay } = this.ports;
        // The live session has changed, so every step is guarded on its own:
        // one failure must not skip publishing or disposal (ADR ARC-6).
        this.invalidateWorkOf(previous);
        this.reportFailureOf(() => hostSubscriptions.sessionChanged(live));
        this.reportFailureOf(() => replay.sessionChanged(live));
        // Published once the host listens to the live session, so it
        // hears them before `import()` returns (ADR API-2, ADR DOC-2).
        this.publishCommit(live, prepared.removedConnections);
        this.resumeOn(live, suspended);
        this.letGo([previous, rehearsed.candidate], live);
    }

    /**
     * Nothing is published for a rejected document. A redraw keeps pending
     * visual exports, and its clear closed the color-picker request; only a
     * rebuilt session expires the previous one's work. The clear removed
     * the elements the replay's steps name (ADR EDT-4), and deliveries the
     * attempt scheduled describe a document no longer shown (ADR ARC-8).
     */
    private completeRejection(
        rehearsed: Rehearsed<Session, Prepared>,
        { live, error }: Rejection<Session>,
        { suspended }: Stillness,
    ): never {
        const { previous, candidate } = rehearsed;
        const { hostSubscriptions, replay } = this.ports;
        if (live !== previous) this.invalidateWorkOf(previous);
        this.reportFailureOf(() => hostSubscriptions.sessionChanged(live));
        this.reportFailureOf(() => replay.sessionChanged(live));
        this.resumeOn(live, suspended);
        this.letGo([previous, candidate], live);
        throw error;
    }

    /**
     * Expires the work bound to the previous session. The open request is
     * cancelled while the host still listens to that session, whose
     * callbacks can still dismiss the host's picker.
     */
    private invalidateWorkOf(previous: Session): void {
        const { sessions, pendingExports } = this.ports;
        this.reportFailureOf(() => pendingExports.abortPending());
        this.reportFailureOf(() =>
            sessions.colorPicker(previous).cancelActive(),
        );
    }

    private publishCommit(
        live: Session,
        removedConnections: PreparedStory["removedConnections"],
    ): void {
        const notifications = this.ports.sessions.notifications(live);
        this.reportFailureOf(() => notifications.iconSetChanged());
        this.reportFailureOf(() => notifications.importCommitted());
        if (removedConnections.length > 0) {
            this.reportFailureOf(() =>
                notifications.importRepaired(removedConnections),
            );
        }
    }

    private resumeOn(
        live: Session,
        suspended: SuspendedInteraction | undefined,
    ): void {
        if (suspended) {
            this.reportFailureOf(() =>
                this.ports.sessions.interaction(live).resume(suspended),
            );
        }
    }

    /** Disposes each session but the live one. */
    private letGo(sessions: readonly Session[], live?: Session): void {
        sessions
            .filter((session) => session !== live)
            .forEach((session) =>
                this.reportFailureOf(() =>
                    this.ports.sessions.dispose(session),
                ),
            );
    }

    /** Whether the step succeeded; a failure is reported. */
    private reportFailureOf(step: () => void): boolean {
        try {
            step();
            return true;
        } catch (error) {
            this.ports.errors.report(error);
            return false;
        }
    }
}
