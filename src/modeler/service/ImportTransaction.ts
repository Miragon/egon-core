import type { DomainStoryDocument } from "../../story/domain/DomainStoryDocument";
import type { ErrorReporter } from "../domain/ports/ErrorReporter";
import type {
    EditorSessionPort,
    PreparedStory,
    SessionFollower,
} from "../domain/ports/EditorSessionPort";

/** A document built completely in a candidate beside the live session. */
export interface Rehearsal<Session, Prepared> {
    /** The session that was live when the import started. */
    readonly previous: Session;
    readonly candidate: Session;
    readonly prepared: Prepared;
}

/** Which session is live after the commit, and which one is let go. */
export interface Promotion<Session> {
    readonly live: Session;
    readonly retired: Session;
}

/** How a successful rehearsal becomes what the user sees. */
export interface PromotionStrategy<Session, Prepared> {
    /**
     * Commits the rehearsal. Throws, with the live session unchanged and the
     * candidate still undisposed, when it cannot.
     */
    promote(rehearsal: Rehearsal<Session, Prepared>): Promotion<Session>;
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
 * in a candidate session, lets the promotion strategy commit it, and then
 * runs the steps every commit needs: it invalidates the work bound to the
 * previous session, moves the host's subscriptions and the replay, publishes
 * the commit, reopens the interaction the user had open and lets the retired
 * session go.
 *
 * Before the commit, a failure rejects the import and leaves the live
 * session, its subscriptions and its pending work untouched. After the
 * commit, a failure is reported and never turns the import into a failure.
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
            const rehearsal = this.rehearse(document);
            const promotion = this.promote(rehearsal);
            this.completeCommit(rehearsal, promotion);
        } finally {
            this.running = false;
        }
    }

    private rehearse(
        document: DomainStoryDocument,
    ): Rehearsal<Session, Prepared> {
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
        return { previous, candidate, prepared };
    }

    private promote(
        rehearsal: Rehearsal<Session, Prepared>,
    ): Promotion<Session> {
        try {
            return this.ports.promotion.promote(rehearsal);
        } catch (error) {
            this.disposeRejected(rehearsal.candidate);
            throw error;
        }
    }

    private completeCommit(
        { previous, prepared }: Rehearsal<Session, Prepared>,
        { live, retired }: Promotion<Session>,
    ): void {
        const { sessions, pendingExports, hostSubscriptions, replay } =
            this.ports;
        // The swap has happened, so every step is guarded on its own: one
        // failure must not skip publishing or disposal (ADR ARC-6).
        this.reportFailureOf(() => pendingExports.abortPending());
        // Only a commit expires the open request, and the previous
        // session's callbacks can still dismiss the host's picker.
        this.reportFailureOf(() =>
            sessions.colorPicker(previous).cancelActive(),
        );
        this.reportFailureOf(() => hostSubscriptions.sessionChanged(live));
        this.reportFailureOf(() => replay.sessionChanged(live));
        // Published once the host listens to the live session, so it
        // hears them before `import()` returns (ADR API-2, ADR DOC-2).
        this.publishCommit(live, prepared.removedConnections);
        this.reportFailureOf(() => this.carryInteraction(previous, live));
        this.reportFailureOf(() => sessions.dispose(retired));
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

    /**
     * Only a committed import touches the interaction the user has open, and
     * it never commits it: a remote re-import must not cost the user what
     * they were typing (ADR EDT-7).
     */
    private carryInteraction(previous: Session, live: Session): void {
        const { sessions } = this.ports;
        const suspended = sessions.interaction(previous).suspend();
        if (suspended) {
            sessions.interaction(live).resume(suspended);
        }
    }

    private disposeRejected(candidate: Session): void {
        this.reportFailureOf(() => this.ports.sessions.dispose(candidate));
    }

    private reportFailureOf(step: () => void): void {
        try {
            step();
        } catch (error) {
            this.ports.errors.report(error);
        }
    }
}
