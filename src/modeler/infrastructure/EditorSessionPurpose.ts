import type { SessionPurpose } from "../domain/ports/EditorSessionPort";

/**
 * The didi service `editorSessionPurpose` of every editor session. An
 * extension module reads it, also in its constructor; the value of a session
 * that an import promotes changes to `"live"`, so a module reads `current`
 * each time instead of keeping it.
 */
export interface EditorSessionPurpose {
    readonly current: SessionPurpose;
}

/** The purpose of one session, which only the session's owner changes. */
export interface OwnedSessionPurpose {
    /** What the injector hands out; it can read the purpose, not change it. */
    readonly service: EditorSessionPurpose;
    becomeLive(): void;
}

export function ownSessionPurpose(
    purposeAtTheStart: SessionPurpose,
): OwnedSessionPurpose {
    let current = purposeAtTheStart;
    return {
        service: Object.freeze({
            get current(): SessionPurpose {
                return current;
            },
        }),
        becomeLive: () => {
            current = "live";
        },
    };
}
