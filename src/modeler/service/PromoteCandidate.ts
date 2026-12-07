import type {
    EditorSessionPort,
    PreparedStory,
} from "../domain/ports/EditorSessionPort";
import type {
    CommittedPromotion,
    PromotionStrategy,
    Rehearsal,
} from "./ImportTransaction";

/**
 * ADR ARC-6's promotion: the rehearsed candidate becomes the live session,
 * and the session that was live is retired. A promotion that throws has
 * changed nothing, so it never rejects after a change.
 */
export class PromoteCandidate<
    Session,
    Prepared extends PreparedStory,
> implements PromotionStrategy<Session, Prepared> {
    constructor(
        private readonly sessions: EditorSessionPort<Session, Prepared>,
    ) {}

    promote({
        candidate,
    }: Rehearsal<Session, Prepared>): CommittedPromotion<Session> {
        const retired = this.sessions.promote(candidate);
        return { outcome: "committed", live: candidate, retired: [retired] };
    }
}
