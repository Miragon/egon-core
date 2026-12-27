import { describe, expect, it } from "vitest";

import {
    FakeEditorSessionPort,
    type FakeSession,
} from "../../../__tests__/fakes/FakeEditorSessionPort";
import { RecordingErrorReporter } from "../../../__tests__/fakes/RecordingErrorReporter";
import { aStory } from "../../../__tests__/builders/aStory";
import { HostIconRegistrations } from "../../../iconSet/domain/HostIconRegistrations";
import { ImportLifecycle } from "../ImportLifecycle";

/**
 * Unit tier (ADR TST-2): the lifecycle works against the session port. What
 * an import does in between is the caller's, so a plain function stands for
 * it; `ImportEvents.browser.spec.ts` covers both facades on a real canvas.
 */

function setup() {
    const sessions = new FakeEditorSessionPort();
    const errors = new RecordingErrorReporter();
    const lifecycle = new ImportLifecycle({ sessions, errors });
    return { sessions, errors, lifecycle, live: sessions.active() };
}

function promoteNew(sessions: FakeEditorSessionPort): FakeSession {
    const candidate = sessions.drawInNewSession({
        purpose: "rehearsal",
        story: sessions
            .importer(sessions.active())
            .prepare(aStory().actor("actor_alice").toDocument({})),
        hostRegistrations: HostIconRegistrations.none(),
    });
    sessions.promote(candidate);
    return candidate;
}

describe("ImportLifecycle", () => {
    it("tells the live session the start before the import runs and the end, with its warnings, after it, and returns what the import read", () => {
        const { lifecycle, live, errors } = setup();
        const read = { warnings: ["Migrated"], title: "after" };
        let toldBefore: unknown;

        const result = lifecycle.run(() => {
            toldBefore = live.notifications;
            return read;
        });

        expect(result).toBe(read);
        expect(toldBefore).toEqual([{ name: "importStarted" }]);
        expect(live.notifications).toEqual([
            { name: "importStarted" },
            { name: "importDone", outcome: { warnings: ["Migrated"] } },
        ]);
        expect(errors.reported).toEqual([]);
    });

    it("hands out a copy of the warnings, so a listener cannot change what the import returns", () => {
        const { lifecycle, live } = setup();
        const read = { warnings: ["Migrated"] };

        lifecycle.run(() => read);

        const [, done] = live.notifications;
        expect(done).toHaveProperty("outcome.warnings");
        expect(
            (done as { outcome: { warnings: unknown } }).outcome.warnings,
        ).not.toBe(read.warnings);
    });

    it("tells the end with the error of an import that throws, once, and rethrows it", () => {
        const { lifecycle, live } = setup();
        const failure = new Error("rejected");

        expect(() =>
            lifecycle.run(() => {
                throw failure;
            }),
        ).toThrow(failure);

        expect(live.notifications).toEqual([
            { name: "importStarted" },
            { name: "importDone", outcome: { error: failure, warnings: [] } },
        ]);
    });

    it("tells the end to the session that is live by then", () => {
        const { lifecycle, live, sessions } = setup();

        lifecycle.run(() => {
            promoteNew(sessions);
            return { warnings: [] };
        });

        expect(live.notifications).toEqual([{ name: "importStarted" }]);
        expect(sessions.active()).not.toBe(live);
        expect(sessions.active().notifications).toEqual([
            { name: "importDone", outcome: { warnings: [] } },
        ]);
    });

    it.each(["importStarted", "importDone"] as const)(
        "reports a failure of telling %s and goes on with the import",
        (step) => {
            const { lifecycle, sessions, errors } = setup();
            const failure = new Error("injected");
            sessions.failNext(step, failure);
            const read = { warnings: [] };

            expect(lifecycle.run(() => read)).toBe(read);

            expect(errors.reported).toEqual([failure]);
        },
    );

    it("reports a failure of telling the end of a rejected import, which still rejects with its own error", () => {
        const { lifecycle, sessions, errors } = setup();
        const failure = new Error("injected");
        sessions.failNext("importDone", failure);

        expect(() =>
            lifecycle.run(() => {
                throw new Error("rejected");
            }),
        ).toThrow("rejected");

        expect(errors.reported).toEqual([failure]);
    });

    it.each(["importStarted", "importDone"] as const)(
        "refuses an import from a listener of %s, which tells no start or end of its own",
        (step) => {
            const { lifecycle, live, sessions, errors } = setup();
            let nestedRan = false;
            sessions.beforeNext(step, () => {
                lifecycle.run(() => {
                    nestedRan = true;
                    return { warnings: [] };
                });
            });

            lifecycle.run(() => ({ warnings: [] }));

            expect(nestedRan).toBe(false);
            expect(errors.reported).toEqual([
                new Error("Cannot start a reentrant import"),
            ]);
            // The hook threw before the notification it stands in front of.
            expect(live.notifications).toHaveLength(1);
        },
    );

    it("runs the next import after one that rejected", () => {
        const { lifecycle, live } = setup();
        expect(() =>
            lifecycle.run(() => {
                throw new Error("rejected");
            }),
        ).toThrow();

        lifecycle.run(() => ({ warnings: [] }));

        expect(live.notifications.map(({ name }) => name)).toEqual([
            "importStarted",
            "importDone",
            "importStarted",
            "importDone",
        ]);
    });
});
