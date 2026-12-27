import type { ErrorReporter } from "../domain/ports/ErrorReporter";
import type {
    EditorSessionPort,
    ImportOutcome,
    SessionNotifications,
} from "../domain/ports/EditorSessionPort";

export interface ImportLifecyclePorts<Session> {
    readonly sessions: Pick<
        EditorSessionPort<Session>,
        "active" | "notifications"
    >;
    readonly errors: ErrorReporter;
}

/**
 * Tells the start and the end of every import on the live session, so an
 * extension module can tell the import's view changes and element events
 * from the user's. Around everything the facade counts to its import: the
 * parse of a text before the transaction and the fit after it.
 *
 * Every start gets one end, also for an import that is rejected, on the
 * session that is live by then; only a session destroyed in between hears
 * none. No import runs inside another, so the pairs never nest. A listener
 * that fails is reported and never fails the import.
 */
export class ImportLifecycle<Session> {
    private running = false;

    constructor(private readonly ports: ImportLifecyclePorts<Session>) {}

    /** Runs the import and returns what it returns, or throws what it throws. */
    run<Result extends { readonly warnings: readonly string[] }>(
        importStory: () => Result,
    ): Result {
        if (this.running) {
            throw new Error("Cannot start a reentrant import");
        }
        this.running = true;
        try {
            this.tell((session) => session.importStarted());
            const result = this.runToldOnFailure(importStory);
            this.tellDone({ warnings: [...result.warnings] });
            return result;
        } finally {
            this.running = false;
        }
    }

    private runToldOnFailure<Result>(importStory: () => Result): Result {
        try {
            return importStory();
        } catch (error) {
            this.tellDone({ error, warnings: [] });
            throw error;
        }
    }

    private tellDone(outcome: ImportOutcome): void {
        this.tell((session) => session.importDone(outcome));
    }

    private tell(step: (session: SessionNotifications) => void): void {
        const { sessions, errors } = this.ports;
        try {
            step(sessions.notifications(sessions.active()));
        } catch (error) {
            errors.report(error);
        }
    }
}
