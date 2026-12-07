import type { DomainStoryDocument } from "../../story/domain/DomainStoryDocument";
import type { HostIconRegistrations } from "../../iconSet/domain/HostIconRegistrations";
import type { ViewportData } from "../domain/model/Viewport";
import type { ErrorReporter } from "../domain/ports/ErrorReporter";
import type {
    EditorSessionPort,
    PreparedStory,
    StoryState,
} from "../domain/ports/EditorSessionPort";
import type {
    PromotionOutcome,
    PromotionStrategy,
    Rehearsal,
    RejectedPromotion,
} from "./ImportTransaction";
import { PromoteCandidate } from "./PromoteCandidate";

/** What drawing the previous document again needs, taken before the clear. */
interface PreviousDocument {
    readonly document: DomainStoryDocument;
    readonly hostRegistrations: HostIconRegistrations;
    /** `undefined` when the live canvas keeps no view (ADR ARC-6). */
    readonly viewport: ViewportData | undefined;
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

interface FailuresSoFar {
    readonly applyFailure: unknown;
    readonly redrawFailure: unknown;
}

/**
 * ADR ARC-8's promotion: the rehearsed document is applied in place to the
 * live session, which is cleared and drawn again, so its canvas element,
 * its injector and its view stay.
 *
 * - An import requested while a diagram-js command runs, one whose live
 *   session could not be held still, and one whose snapshot or preparation
 *   fails before the clear take ADR ARC-6's swap instead, before anything
 *   changes.
 * - Applying that throws draws the previous document again in place and
 *   rejects the import.
 * - A redraw that throws too promotes a session built from the previous
 *   document and still rejects.
 * - If that session cannot be built or promoted either, the client is
 *   broken: the last failure is thrown, and the earlier ones are reported.
 */
export class InPlacePromotion<
    Session,
    Prepared extends PreparedStory,
> implements PromotionStrategy<Session, Prepared> {
    private readonly swap: PromoteCandidate<Session, Prepared>;

    constructor(
        private readonly sessions: EditorSessionPort<Session, Prepared>,
        private readonly errors: ErrorReporter,
    ) {
        this.swap = new PromoteCandidate(sessions);
    }

    promote(
        rehearsal: Rehearsal<Session, Prepared>,
    ): PromotionOutcome<Session> {
        const ready = this.readyToApply(rehearsal);
        if (!ready) return this.swap.promote(rehearsal);

        const { previous: live, candidate } = rehearsal;
        try {
            this.draw(live, ready.previous.hostRegistrations, ready.prepared);
        } catch (applyFailure) {
            return this.redraw(rehearsal, ready, applyFailure);
        }
        this.reportFailureOf(() => this.sessions.renew(live));
        return { outcome: "committed", live, retired: [candidate] };
    }

    /**
     * `undefined` when the import is not applied in place. The rest of a
     * running command would act on elements the clear removed, and a
     * gesture or an interaction still open would go on in the emptied
     * session (ADR ARC-8). Nothing here changes the live session, so the
     * swap is still open, which is what imports did before. The previous
     * document is prepared here too, so a snapshot that cannot be drawn
     * again is found before the clear.
     */
    private readyToApply({
        previous: live,
        document,
        heldStill,
    }: Rehearsal<Session, Prepared>): ReadyToApply<Prepared> | undefined {
        if (!heldStill) return undefined;
        try {
            if (this.sessions.commandStack(live).isRunning()) return undefined;
            const previous = this.previousDocumentOf(live);
            const importer = this.sessions.importer(live);
            return {
                previous,
                prepared: importer.prepare(document),
                preparedPrevious: importer.prepare(previous.document),
            };
        } catch (error) {
            this.errors.report(error);
            return undefined;
        }
    }

    private previousDocumentOf(live: Session): PreviousDocument {
        const { sessions } = this;
        return {
            document: sessions.exporter(live).createDocument(),
            hostRegistrations: sessions
                .iconCatalog(live)
                .readHostRegistrations(),
            viewport: sessions.viewport(live).get(),
            state: sessions.storyState(live).read(),
        };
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
        const { sessions } = this;
        sessions.clear(session);
        sessions
            .iconCatalog(session)
            .restoreHostRegistrations(hostRegistrations);
        sessions.importer(session).materialize(prepared);
    }

    /**
     * The clear closed the open color-picker request and emptied the undo
     * history, so the replay steps name removed elements; pending visual
     * exports still apply (ADR ARC-8).
     */
    private redraw(
        rehearsal: Rehearsal<Session, Prepared>,
        { previous, preparedPrevious }: ReadyToApply<Prepared>,
        applyFailure: unknown,
    ): PromotionOutcome<Session> {
        const { sessions } = this;
        const { previous: live, candidate } = rehearsal;
        try {
            this.draw(live, previous.hostRegistrations, preparedPrevious);
        } catch (redrawFailure) {
            return this.promotePrevious(rehearsal, previous, {
                applyFailure,
                redrawFailure,
            });
        }
        this.restoreStateOf(live, previous.state);
        this.reportFailureOf(() => sessions.renew(live));
        return {
            outcome: "rejected",
            error: applyFailure,
            live,
            retired: [candidate],
            invalidatesWork: false,
            stopsReplay: true,
        };
    }

    /**
     * The last fallback: the canvas element is replaced (ADR ARC-8). The
     * import rejects with the apply failure, and the redraw failure is
     * reported, because nothing else would tell of it.
     */
    private promotePrevious(
        { previous: broken, candidate }: Rehearsal<Session, Prepared>,
        previous: PreviousDocument,
        { applyFailure, redrawFailure }: FailuresSoFar,
    ): RejectedPromotion<Session> {
        let rebuilt: Session | undefined;
        try {
            rebuilt = this.sessions.createCandidate();
            this.buildFrom(rebuilt, previous);
            this.sessions.promote(rebuilt);
        } catch (lastFailure) {
            this.errors.report(applyFailure);
            this.errors.report(redrawFailure);
            if (rebuilt !== undefined) this.disposeQuietly(rebuilt);
            throw lastFailure;
        }
        this.errors.report(redrawFailure);
        this.restoreStateOf(rebuilt, previous.state);
        return {
            outcome: "rejected",
            error: applyFailure,
            live: rebuilt,
            retired: [broken, candidate],
            invalidatesWork: true,
            stopsReplay: true,
        };
    }

    /** A prepared story is drawn only once, so the snapshot is prepared again. */
    private buildFrom(session: Session, previous: PreviousDocument): void {
        const { sessions } = this;
        sessions
            .iconCatalog(session)
            .restoreHostRegistrations(previous.hostRegistrations);
        const importer = sessions.importer(session);
        importer.materialize(importer.prepare(previous.document));
        if (previous.viewport)
            sessions.viewport(session).set(previous.viewport);
    }

    /**
     * The redraw drew the document's export, which states the current
     * version, with an empty undo history. A failure here leaves the
     * document shown, so it is only reported.
     */
    private restoreStateOf(session: Session, state: StoryState): void {
        this.reportFailureOf(() =>
            this.sessions.storyState(session).restore(state),
        );
    }

    private disposeQuietly(session: Session): void {
        this.reportFailureOf(() => this.sessions.dispose(session));
    }

    private reportFailureOf(step: () => void): void {
        try {
            step();
        } catch (error) {
            this.errors.report(error);
        }
    }
}
