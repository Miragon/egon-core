import { describe, expect, it } from "vitest";

import { aStory } from "../../../__tests__/builders/aStory";
import {
    FakeEditorSessionPort,
    FakeSessionFollower,
    INITIAL_SESSION_VIEWPORT,
    type FakePreparedStory,
    type FakeSession,
    type FakeSessionStep,
} from "../../../__tests__/fakes/FakeEditorSessionPort";
import { RecordingErrorReporter } from "../../../__tests__/fakes/RecordingErrorReporter";
import type { SuspendedInteraction } from "../../domain/ports/EditorSessionPort";
import type { DomainStoryDocument } from "../../../story/domain/DomainStoryDocument";
import { ImportTransaction, type Rehearsal } from "../ImportTransaction";
import { InPlacePromotion } from "../InPlacePromotion";

const PREVIOUS_ARTWORK = "<svg>previous</svg>";
const IMPORTED_ARTWORK = "<svg>imported</svg>";
const HOST_ARTWORK = "<svg>host</svg>";
const LIVE_VIEW = { x: 21, y: 34, width: 410, height: 310 };

const OPEN_LABEL_EDITOR: SuspendedInteraction = {
    interaction: "labelEditor",
    elementId: "shape_alice",
    text: "Alice at noon",
    openedWith: { text: "Alice" },
    selection: { anchor: 5, focus: 5 },
};

function story(
    title: string,
    actorIcons: Record<string, string>,
): DomainStoryDocument {
    return aStory()
        .titled(title)
        .actor("shape_alice", { icon: "Person", label: "Alice" })
        .workObject("shape_ticket", { icon: "Ticket", label: "ticket" })
        .activity("shape_alice", "shape_ticket", {
            id: "connection_buys",
            label: "buys",
            number: 1,
        })
        .toDocument({ name: title, actors: actorIcons });
}

/** The story the user edits: imported from an older file, and changed. */
function previousStory(): DomainStoryDocument {
    const document = story("previous", {
        Person: PREVIOUS_ARTWORK,
        Former: PREVIOUS_ARTWORK,
    });
    return {
        ...document,
        domainStory: { ...document.domainStory, version: "3.0.0" },
    };
}

const importedStory = () => story("imported", { Person: IMPORTED_ARTWORK });

/**
 * Fails one drawing by its place in the order, counted from the moment it
 * is armed, whichever session it is in.
 */
class CountingDrawingsPort extends FakeEditorSessionPort {
    private drawings = 0;
    private failing:
        { readonly drawing: number; readonly error: Error } | undefined;
    private failingPreparation:
        { readonly title: string; readonly error: Error } | undefined;

    failDrawing(drawing: number, error: Error): void {
        this.drawings = 0;
        this.failing = { drawing, error };
    }

    /** Fails every preparation of a document with this title. */
    failPreparing(title: string, error: Error): void {
        this.failingPreparation = { title, error };
    }

    override importer(session: FakeSession) {
        const importer = super.importer(session);
        return {
            prepare: (document: DomainStoryDocument) => {
                if (
                    document.domainStory.title ===
                    this.failingPreparation?.title
                ) {
                    throw this.failingPreparation.error;
                }
                return importer.prepare(document);
            },
            materialize: (prepared: FakePreparedStory) => {
                this.drawings += 1;
                if (this.drawings === this.failing?.drawing) {
                    throw this.failing.error;
                }
                importer.materialize(prepared);
            },
        };
    }
}

function setup() {
    const sessions = new CountingDrawingsPort();
    const live = sessions.active();
    const importer = sessions.importer(live);
    importer.materialize(importer.prepare(previousStory()));
    live.iconCatalog.registerByHost("Kept", HOST_ARTWORK);
    live.viewport = { ...LIVE_VIEW };
    live.dirty = true;
    live.openColorRequest = "request_1";
    const errors = new RecordingErrorReporter();
    const strategy = new InPlacePromotion(sessions, errors);

    /**
     * What the transaction hands the strategy: the document drawn in a
     * candidate beside the live session, which it then held still.
     */
    function rehearse(
        heldStill = true,
    ): Rehearsal<FakeSession, FakePreparedStory> {
        const document = importedStory();
        const candidate = sessions.createCandidate();
        sessions
            .iconCatalog(candidate)
            .restoreHostRegistrations(
                sessions.iconCatalog(live).readHostRegistrations(),
            );
        const prepared = sessions.importer(live).prepare(document);
        sessions.importer(candidate).materialize(prepared);
        return { previous: live, candidate, prepared, document, heldStill };
    }

    const titleOf = (session: FakeSession) => session.story?.domainStory.title;
    return { sessions, live, errors, strategy, rehearse, titleOf };
}

function failEach(
    sessions: CountingDrawingsPort,
    steps: readonly FakeSessionStep[],
): Error[] {
    return steps.map((step, index) => {
        const failure = new Error(`injected failure ${index + 1} at ${step}`);
        sessions.failNext(step, failure);
        return failure;
    });
}

describe("InPlacePromotion", () => {
    describe("an import applied in place (ADR ARC-8)", () => {
        it("shows the imported document in the live session, renews it and retires the candidate", () => {
            const { sessions, live, strategy, rehearse, titleOf } = setup();
            const rehearsal = rehearse();

            const outcome = strategy.promote(rehearsal);

            expect(outcome).toEqual({
                outcome: "committed",
                live,
                retired: [rehearsal.candidate],
            });
            expect(sessions.active()).toBe(live);
            expect(titleOf(live)).toBe("imported");
            expect(sessions.renewals).toEqual([live]);
        });

        it("draws with the host's artwork and the imported document's, never the artwork the previous story document brought (ADR ICO-7)", () => {
            const { live, strategy, rehearse } = setup();

            strategy.promote(rehearse());

            expect(live.iconCatalog.artworkFor("Person")).toBe(
                IMPORTED_ARTWORK,
            );
            expect(live.iconCatalog.artworkFor("Kept")).toBe(HOST_ARTWORK);
            expect(live.iconCatalog.artworkFor("Former")).toBeUndefined();
        });

        it("keeps the view and leaves the imported version without unsaved changes", () => {
            const { sessions, live, strategy, rehearse } = setup();

            strategy.promote(rehearse());

            expect(sessions.viewport(live).get()).toEqual(LIVE_VIEW);
            expect(sessions.storyState(live).read()).toEqual({
                importedVersion: "4.0.0",
                dirty: false,
            });
        });

        it("reports a renewal that fails and still commits", () => {
            const { sessions, live, errors, strategy, rehearse, titleOf } =
                setup();
            const [failure] = failEach(sessions, ["renew"]);

            const outcome = strategy.promote(rehearse());

            expect(outcome.outcome).toBe("committed");
            expect(titleOf(live)).toBe("imported");
            expect(errors.reported).toEqual([failure]);
        });
    });

    describe("an import that is not applied in place takes the swap of ADR ARC-6, before anything changes", () => {
        function expectSwapped(
            { sessions, live, titleOf }: ReturnType<typeof setup>,
            rehearsal: Rehearsal<FakeSession, FakePreparedStory>,
            outcome: unknown,
        ) {
            expect(outcome).toEqual({
                outcome: "committed",
                live: rehearsal.candidate,
                retired: [live],
            });
            expect(sessions.active()).toBe(rehearsal.candidate);
            expect(titleOf(rehearsal.candidate)).toBe("imported");
            expect(titleOf(live)).toBe("previous");
            expect(live.openColorRequest).toBe("request_1");
            expect(sessions.renewals).toEqual([]);
        }

        it("when a diagram-js command runs in the live session", () => {
            const harness = setup();
            harness.live.commandRunning = true;
            const rehearsal = harness.rehearse();

            const outcome = harness.strategy.promote(rehearsal);

            expectSwapped(harness, rehearsal, outcome);
            expect(harness.errors.reported).toEqual([]);
        });

        it("when the live session could not be held still", () => {
            const harness = setup();
            harness.live.heldGesture = true;
            const rehearsal = harness.rehearse(false);

            const outcome = harness.strategy.promote(rehearsal);

            expectSwapped(harness, rehearsal, outcome);
            expect(harness.errors.reported).toEqual([]);
        });

        it.each<FakeSessionStep>([
            "readCommandStack",
            "createDocument",
            "readIconCatalog",
            "readViewport",
            "readStoryState",
            "prepare",
        ])("when %s fails, which it reports", (step) => {
            const harness = setup();
            const rehearsal = harness.rehearse();
            const [failure] = failEach(harness.sessions, [step]);

            const outcome = harness.strategy.promote(rehearsal);

            expectSwapped(harness, rehearsal, outcome);
            expect(harness.errors.reported).toEqual([failure]);
        });

        it("when the previous document cannot be prepared again from its export, which it reports", () => {
            const harness = setup();
            const rehearsal = harness.rehearse();
            const failure = new Error("injected failure preparing the export");
            harness.sessions.failPreparing("previous", failure);

            const outcome = harness.strategy.promote(rehearsal);

            expectSwapped(harness, rehearsal, outcome);
            expect(harness.errors.reported).toEqual([failure]);
        });
    });

    describe("an apply in place that throws draws the previous document again in place", () => {
        it.each<FakeSessionStep>([
            "clear",
            "restoreIconCatalog",
            "materialize",
        ])(
            "when %s fails, and rejects with that failure, stops the replay but keeps other work",
            (step) => {
                const { sessions, live, errors, strategy, rehearse, titleOf } =
                    setup();
                const rehearsal = rehearse();
                const [failure] = failEach(sessions, [step]);

                const outcome = strategy.promote(rehearsal);

                expect(outcome).toEqual({
                    outcome: "rejected",
                    error: failure,
                    live,
                    retired: [rehearsal.candidate],
                    invalidatesWork: false,
                    stopsReplay: true,
                });
                expect(sessions.active()).toBe(live);
                expect(titleOf(live)).toBe("previous");
                expect(live.notifications).toEqual([]);
                expect(sessions.renewals).toEqual([live]);
                expect(errors.reported).toEqual([]);
            },
        );

        it("restores the version the previous document was imported with and its unsaved changes, and keeps the view", () => {
            const { sessions, live, strategy, rehearse } = setup();
            const rehearsal = rehearse();
            failEach(sessions, ["materialize"]);

            strategy.promote(rehearsal);

            expect(sessions.storyState(live).read()).toEqual({
                importedVersion: "3.0.0",
                dirty: true,
            });
            expect(sessions.viewport(live).get()).toEqual(LIVE_VIEW);
        });

        it("leaves a session that had imported no story document without a version and without unsaved changes", () => {
            const sessions = new CountingDrawingsPort();
            const live = sessions.active();
            const strategy = new InPlacePromotion(
                sessions,
                new RecordingErrorReporter(),
            );
            const document = importedStory();
            const candidate = sessions.createCandidate();
            const prepared = sessions.importer(live).prepare(document);
            sessions.importer(candidate).materialize(prepared);
            failEach(sessions, ["materialize"]);

            const outcome = strategy.promote({
                previous: live,
                candidate,
                prepared,
                document,
                heldStill: true,
            });

            expect(outcome).toMatchObject({ outcome: "rejected", live });
            expect(sessions.storyState(live).read()).toEqual({
                importedVersion: "",
                dirty: false,
            });
            expect(live.story?.domainStory.businessObjects).toEqual([]);
        });

        it("draws it with the artwork the previous document brought and the host's", () => {
            const { sessions, live, strategy, rehearse } = setup();
            const rehearsal = rehearse();
            failEach(sessions, ["materialize"]);

            strategy.promote(rehearsal);

            expect(live.iconCatalog.artworkFor("Person")).toBe(
                PREVIOUS_ARTWORK,
            );
            expect(live.iconCatalog.artworkFor("Kept")).toBe(HOST_ARTWORK);
        });

        it.each<FakeSessionStep>(["restoreStoryState", "renew"])(
            "reports a failure at %s after the redraw and still rejects with the apply failure",
            (step) => {
                const { sessions, live, errors, strategy, rehearse, titleOf } =
                    setup();
                const rehearsal = rehearse();
                const [applyFailure, failure] = failEach(sessions, [
                    "materialize",
                    step,
                ]);

                const outcome = strategy.promote(rehearsal);

                expect(outcome).toMatchObject({
                    outcome: "rejected",
                    error: applyFailure,
                    live,
                });
                expect(titleOf(live)).toBe("previous");
                expect(errors.reported).toEqual([failure]);
            },
        );
    });

    describe("a redraw that throws too promotes a session built from the previous document", () => {
        it.each<FakeSessionStep>([
            "clear",
            "restoreIconCatalog",
            "materialize",
        ])(
            "when %s fails twice, and rejects with the apply failure, invalidates the work and retires both other sessions",
            (step) => {
                const { sessions, live, errors, strategy, rehearse, titleOf } =
                    setup();
                const rehearsal = rehearse();
                const [applyFailure, redrawFailure] = failEach(sessions, [
                    step,
                    step,
                ]);

                const outcome = strategy.promote(rehearsal);

                const rebuilt = sessions.active();
                expect(outcome).toEqual({
                    outcome: "rejected",
                    error: applyFailure,
                    live: rebuilt,
                    retired: [live, rehearsal.candidate],
                    invalidatesWork: true,
                    stopsReplay: true,
                });
                expect(rebuilt).not.toBe(live);
                expect(rebuilt).not.toBe(rehearsal.candidate);
                expect(titleOf(rebuilt)).toBe("previous");
                expect(rebuilt.notifications).toEqual([]);
                expect(errors.reported).toEqual([redrawFailure]);
            },
        );

        it("gives that session the view, the host's artwork, the imported version and the unsaved changes of the previous one", () => {
            const { sessions, strategy, rehearse } = setup();
            const rehearsal = rehearse();
            failEach(sessions, ["materialize", "materialize"]);

            strategy.promote(rehearsal);

            const rebuilt = sessions.active();
            expect(sessions.viewport(rebuilt).get()).toEqual(LIVE_VIEW);
            expect(rebuilt.iconCatalog.artworkFor("Kept")).toBe(HOST_ARTWORK);
            expect(rebuilt.iconCatalog.artworkFor("Person")).toBe(
                PREVIOUS_ARTWORK,
            );
            expect(sessions.storyState(rebuilt).read()).toEqual({
                importedVersion: "3.0.0",
                dirty: true,
            });
        });

        it("leaves that session its own view when the previous one kept none", () => {
            const { sessions, live, strategy, rehearse } = setup();
            live.viewport = undefined;
            const rehearsal = rehearse();
            failEach(sessions, ["materialize", "materialize"]);

            strategy.promote(rehearsal);

            expect(sessions.viewport(sessions.active()).get()).toEqual(
                INITIAL_SESSION_VIEWPORT,
            );
        });

        it.each<[string, FakeSessionStep]>([
            ["it cannot be created", "createCandidate"],
            ["the previous document cannot be drawn in it", "materialize"],
            ["it cannot show the view", "setViewport"],
            ["it cannot be promoted", "promote"],
        ])(
            "throws the last failure when %s, reports the earlier ones and leaves no session behind but the broken live one (ADR ARC-8)",
            (_case, step) => {
                const { sessions, live, errors, strategy, rehearse } = setup();
                const rehearsal = rehearse();
                const [applyFailure, redrawFailure] = failEach(sessions, [
                    "materialize",
                    "materialize",
                ]);
                const [lastFailure] = failEach(sessions, [step]);

                expect(() => strategy.promote(rehearsal)).toThrow(lastFailure);

                expect(sessions.active()).toBe(live);
                expect(errors.reported).toEqual([applyFailure, redrawFailure]);
                const built = sessions.sessions.slice(2);
                expect(built.every((session) => session.disposed)).toBe(true);
                expect(rehearsal.candidate.disposed).toBe(false);
            },
        );

        it("reports a session it built that cannot be disposed, and still throws the failure that stopped it", () => {
            const { sessions, errors, strategy, rehearse } = setup();
            const rehearsal = rehearse();
            const [applyFailure, redrawFailure, lastFailure, disposeFailure] =
                failEach(sessions, [
                    "materialize",
                    "materialize",
                    "materialize",
                    "dispose",
                ]);

            expect(() => strategy.promote(rehearsal)).toThrow(lastFailure);

            expect(errors.reported).toEqual([
                applyFailure,
                redrawFailure,
                disposeFailure,
            ]);
        });
    });

    describe("through the import transaction", () => {
        function transactionSetup() {
            const harness = setup();
            const { sessions, live, errors } = harness;
            live.openInteraction = OPEN_LABEL_EDITOR;
            live.heldGesture = true;
            const hostSubscriptions = new FakeSessionFollower(live);
            const replay = new FakeSessionFollower(live);
            let aborted = 0;
            const transaction = new ImportTransaction({
                sessions,
                promotion: harness.strategy,
                pendingExports: { abortPending: () => aborted++ },
                hostSubscriptions,
                replay,
                errors,
            });
            return {
                ...harness,
                transaction,
                hostSubscriptions,
                replay,
                aborted: () => aborted,
            };
        }

        it("commits in the same session, publishes there, reopens the interaction and lets the candidate go", () => {
            const { sessions, live, transaction, titleOf } = transactionSetup();

            transaction.run(importedStory());

            expect(sessions.active()).toBe(live);
            expect(titleOf(live)).toBe("imported");
            expect(live.notifications).toEqual([
                { name: "iconSetChanged" },
                { name: "importCommitted" },
            ]);
            expect(live.openInteraction).toEqual(OPEN_LABEL_EDITOR);
            expect(live.heldGesture).toBe(false);
            const [, candidate] = sessions.sessions;
            expect(candidate!.disposed).toBe(true);
        });

        it("takes the swap when the held gesture could not be cancelled, and reports why", () => {
            const { sessions, live, errors, transaction, titleOf } =
                transactionSetup();
            const [failure] = failEach(sessions, ["cancelGesture"]);

            transaction.run(importedStory());

            const promoted = sessions.active();
            expect(promoted).not.toBe(live);
            expect(titleOf(promoted)).toBe("imported");
            expect(live.disposed).toBe(true);
            expect(errors.reported).toEqual([failure]);
        });

        it("rejects after a redraw, publishes nothing, keeps the pending visual exports and reopens the interaction", () => {
            const { sessions, live, transaction, titleOf, replay, aborted } =
                transactionSetup();
            const applyFailure = new Error("injected apply failure");
            // The rehearsal draws first; the second drawing is the apply.
            sessions.failDrawing(2, applyFailure);

            expect(() => transaction.run(importedStory())).toThrow(
                applyFailure,
            );

            expect(sessions.active()).toBe(live);
            expect(titleOf(live)).toBe("previous");
            expect(live.notifications).toEqual([]);
            expect(aborted()).toBe(0);
            expect(replay.moves).toEqual([live]);
            expect(live.openInteraction).toEqual(OPEN_LABEL_EDITOR);
        });
    });
});
