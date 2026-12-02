import type {
    EditorSessionPort,
    PreparedStory,
} from "../domain/ports/EditorSessionPort";
import type {
    Promotion,
    PromotionStrategy,
    Rehearsal,
} from "./ImportTransaction";

/**
 * ADR ARC-6's promotion: the rehearsed candidate becomes the live session,
 * and the session that was live is retired.
 */
export class PromoteCandidate<
    Session,
    Prepared extends PreparedStory,
> implements PromotionStrategy<Session, Prepared> {
    constructor(
        private readonly sessions: EditorSessionPort<Session, Prepared>,
    ) {}

    promote({ candidate }: Rehearsal<Session, Prepared>): Promotion<Session> {
        const retired = this.sessions.promote(candidate);
        return { live: candidate, retired };
    }
}
