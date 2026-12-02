import type { SessionFollower } from "../../domain/ports/EditorSessionPort";
import type {
    ReplayStartOptions,
    ReplayState,
} from "../../../story/domain/replay";
import type { EditorSession } from "../EditorSessionOwner";
import { ReplayController, replaySessionServices } from "./ReplayController";

/**
 * The replay of the live editor session (ADR EDT-4). A new live session gets
 * a new controller that keeps the group setting; a replay that was running
 * is stopped, and the host hears that it stopped.
 */
export class SessionReplay implements SessionFollower<EditorSession> {
    private controller: ReplayController;

    constructor(
        session: EditorSession,
        private readonly changed: (state: ReplayState) => void,
    ) {
        this.controller = this.createController(session, false);
    }

    getState(): ReplayState {
        return this.controller.getState();
    }

    start(options?: ReplayStartOptions): ReplayState {
        return this.controller.start(options);
    }

    stop(): ReplayState {
        return this.controller.stop();
    }

    next(): ReplayState {
        return this.controller.next();
    }

    previous(): ReplayState {
        return this.controller.previous();
    }

    seek(index: number): ReplayState {
        return this.controller.seek(index);
    }

    setShowGroups(value: boolean): ReplayState {
        return this.controller.setShowGroups(value);
    }

    sessionChanged(session: EditorSession): void {
        const previousState = this.controller.getState();
        this.controller.destroy();
        this.controller = this.createController(
            session,
            previousState.showGroups,
        );
        if (previousState.active) {
            this.changed(this.controller.getState());
        }
    }

    destroy(): void {
        this.controller.destroy();
    }

    private createController(
        session: EditorSession,
        showGroups: boolean,
    ): ReplayController {
        return new ReplayController(
            replaySessionServices(session.diagram),
            this.changed,
            showGroups,
        );
    }
}
