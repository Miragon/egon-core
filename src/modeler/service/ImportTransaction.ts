import type { DomainStoryDocument } from "../../story/domain/DomainStoryDocument";
import type { ErrorReporter } from "../domain/ports/ErrorReporter";
import type {
    EditorSessionPort,
    PreparedStory,
    SessionFollower,
    SuspendedInteraction,
} from "../domain/ports/EditorSessionPort";

/** A document built completely in a candidate beside the live session. */
export interface Rehearsal<Session, Prepared> {
    /** The session that was live when the import started. */
    readonly previous: Session;
    readonly candidate: Session;
    readonly prepared: Prepared;
    /**
     * The document the candidate was drawn from. A prepared story is drawn
     * once, so a strategy that draws it into another session prepares it
     * again from this.
     */
    readonly document: DomainStoryDocument;
    /**
     * Whether the gesture the user held was cancelled and the interaction
     * the user had open suspended. Only a session held still may be cleared
     * (ADR ARC-8); a failure in either step was reported.
     */
    readonly heldStill: boolean;
}

/** A successful rehearsal, before the live session was held still. */
type RehearsedDocument<Session, Prepared> = Omit<
    Rehearsal<Session, Prepared>,
    "heldStill"
>;

/** What holding the live session still left behind. */
interface Stillness {
    readonly heldStill: boolean;
    readonly suspended: SuspendedInteraction | undefined;
}

/** The rehearsed document is what the user sees now. */
export interface CommittedPromotion<Session> {
    readonly outcome: "committed";
    readonly live: Session;
    /**
     * The sessions to let go, never the live one. The previous session and
     * the rehearsal's candidate are let go whenever they are not live, also
     * when the list leaves them out.
     */
    readonly retired: readonly Session[];
}

/**
 * The rehearsed document could not be shown, but the attempt changed the
 * live session or replaced it (ADR ARC-8), so the import is completed as a
 * rejection: nothing is published.
 */
export interface RejectedPromotion<Session> {
    readonly outcome: "rejected";
    /** What the import rejects with. */
    readonly error: unknown;
    readonly live: Session;
    /** As for a commit: the previous session and the candidate go too. */
    readonly retired: readonly Session[];
    /** Whether color-picker requests and pending visual exports expire. */
    readonly invalidatesWork: boolean;
    /**
     * Whether a replay on the session that stays live stops, because the
     * clear removed the elements its steps name (ADR EDT-4). A replay always
     * follows a session that replaced the live one.
     */
    readonly stopsReplay: boolean;
}

export type PromotionOutcome<Session> =
    CommittedPromotion<Session> | RejectedPromotion<Session>;

/** How a successful rehearsal becomes what the user sees. */
export interface PromotionStrategy<Session, Prepared> {
    /**
     * Commits the rehearsal, or rejects it after a change it reports in the
     * outcome. Throws in two cases, and the transaction then only reopens
     * the interaction on the active session and lets the candidate go:
     * - it rejects before it changed anything, with the live session
     *   unchanged and the candidate still undisposed;
     * - it can restore no session after the clear, and the host has to
     *   destroy the client (ADR ARC-8).
     */
    promote(rehearsal: Rehearsal<Session, Prepared>): PromotionOutcome<Session>;
}

/** Visual exports still running, which no longer apply after an import. */
export interface PendingExports {
    abortPending(): void;
}

export interface ImportTransactionPorts<
    Session,
    Prepared extends PreparedStory,
> {
    readonly sessions: EditorSessionPort<Session, Prepared>;
    readonly promotion: PromotionStrategy<Session, Prepared>;
    readonly pendingExports: PendingExports;
    readonly hostSubscriptions: SessionFollower<Session>;
    readonly replay: SessionFollower<Session>;
    readonly errors: ErrorReporter;
}

/**
 * The import of ADR ARC-6, synchronous and atomic. It rehearses the document
 * in a candidate session. Once the rehearsal succeeded, it cancels the
 * gesture the user holds and suspends the interaction the user has open,
 * because the promotion strategy may clear the live session (ADR ARC-8).
 * Then it lets the strategy commit, and runs the steps every commit needs:
 * it invalidates the work bound to the previous session, moves the host's
 * subscriptions and the replay, publishes the commit, reopens the
 * interaction and lets the retired sessions go.
 *
 * A rehearsal that fails rejects the import and leaves the live session,
 * its subscriptions, its pending work, its interaction and its gesture
 * untouched. A strategy that rejects reopens the interaction on the session
 * that is live afterwards, and publishes nothing; the cancelled gesture does
 * not come back. After the commit, a failure is reported and never turns the
 * import into a failure.
 */
export class ImportTransaction<Session, Prepared extends PreparedStory> {
    private running = false;

    constructor(
        private readonly ports: ImportTransactionPorts<Session, Prepared>,
    ) {}

    run(document: DomainStoryDocument): void {
        if (this.running) {
            throw new Error("Cannot start a reentrant import");
        }
        this.running = true;
        try {
            const rehearsed = this.rehearse(document);
            const { heldStill, suspended } = this.holdStill(rehearsed.previous);
            const rehearsal = { ...rehearsed, heldStill };
            const outcome = this.promote(rehearsal, suspended);
            if (outcome.outcome === "committed") {
                this.completeCommit(rehearsal, outcome, suspended);
            } else {
                this.completeRejection(rehearsal, outcome, suspended);
            }
        } finally {
            this.running = false;
        }
    }

    private rehearse(
        document: DomainStoryDocument,
    ): RehearsedDocument<Session, Prepared> {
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
            this.disposeRejected(candidate);
            throw error;
        }
        return { previous, candidate, prepared, document };
    }

    /**
     * Only an import whose rehearsal succeeded touches what the user is
     * doing, and it never commits the interaction: a remote re-import must
     * not cost the user what they were typing (ADR EDT-7). Both must stop
     * before a strategy clears the live session, which diagram-js would
     * otherwise go on dragging or editing (ADR ARC-8).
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

    private promote(
        rehearsal: Rehearsal<Session, Prepared>,
        suspended: SuspendedInteraction | undefined,
    ): PromotionOutcome<Session> {
        try {
            return this.ports.promotion.promote(rehearsal);
        } catch (error) {
            this.resumeOn(this.ports.sessions.active(), suspended);
            this.disposeRejected(rehearsal.candidate);
            throw error;
        }
    }

    private completeCommit(
        rehearsal: Rehearsal<Session, Prepared>,
        outcome: CommittedPromotion<Session>,
        suspended: SuspendedInteraction | undefined,
    ): void {
        const { previous, prepared } = rehearsal;
        const { live } = outcome;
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
        this.disposeAll(sessionsToLetGo(rehearsal, outcome));
    }

    /**
     * Nothing is published for a rejected document, but deliveries the
     * attempt scheduled describe a document the user no longer sees
     * (ADR ARC-8).
     */
    private completeRejection(
        rehearsal: Rehearsal<Session, Prepared>,
        rejection: RejectedPromotion<Session>,
        suspended: SuspendedInteraction | undefined,
    ): never {
        const { hostSubscriptions, replay } = this.ports;
        const { previous } = rehearsal;
        const { live } = rejection;
        if (rejection.invalidatesWork) this.invalidateWorkOf(previous);
        this.reportFailureOf(() => hostSubscriptions.sessionChanged(live));
        // A replay left on a replaced session would run on a disposed one.
        if (live !== previous || rejection.stopsReplay) {
            this.reportFailureOf(() => replay.sessionChanged(live));
        }
        this.resumeOn(live, suspended);
        this.disposeAll(sessionsToLetGo(rehearsal, rejection));
        throw rejection.error;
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

    private disposeAll(retired: readonly Session[]): void {
        retired.forEach((session) =>
            this.reportFailureOf(() => this.ports.sessions.dispose(session)),
        );
    }

    private disposeRejected(candidate: Session): void {
        this.reportFailureOf(() => this.ports.sessions.dispose(candidate));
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

/**
 * The sessions an outcome retires, and the previous session and the
 * candidate when neither is live, so that a strategy that leaves one out
 * leaks no canvas.
 */
function sessionsToLetGo<Session>(
    { previous, candidate }: Rehearsal<Session, unknown>,
    { live, retired }: PromotionOutcome<Session>,
): Session[] {
    return [...new Set([...retired, previous, candidate])].filter(
        (session) => session !== live,
    );
}
