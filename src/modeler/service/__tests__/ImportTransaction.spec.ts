import { describe, expect, it } from "vitest";

import { aStory } from "../../../__tests__/builders/aStory";
import {
    FakeEditorSessionPort,
    FakeSession,
    FakeSessionFollower,
    INITIAL_SESSION_VIEWPORT,
    type FakeSessionStep,
} from "../../../__tests__/fakes/FakeEditorSessionPort";
import { FakeVisualRenderingPort } from "../../../__tests__/fakes/FakeVisualRenderingPort";
import { RecordingErrorReporter } from "../../../__tests__/fakes/RecordingErrorReporter";
import { Dictionary } from "../../../story/domain/dictionary";
import type {
    SessionColorPicker,
    SessionGesture,
    SessionImporter,
    SessionInteraction,
    SessionNotifications,
    SuspendedInteraction,
} from "../../domain/ports/EditorSessionPort";
import type { DomainStoryDocument } from "../../../story/domain/DomainStoryDocument";
import type { PreparedStoryDocument } from "../../../story/domain/storyDocumentPreparation";
import {
    ImportTransaction,
    type PromotionOutcome,
    type PromotionStrategy,
    type Rehearsal,
} from "../ImportTransaction";
import { PromoteCandidate } from "../PromoteCandidate";
import { VisualExportService } from "../VisualExportService";

const ICON = "<svg/>";

const OPEN_LABEL_EDITOR: SuspendedInteraction = {
    interaction: "labelEditor",
    elementId: "shape_alice",
    text: "Alice at noon",
    openedWith: { text: "Alice" },
    selection: { anchor: 5, focus: 5 },
};

function story(title: string): DomainStoryDocument {
    return aStory()
        .titled(title)
        .actor("shape_alice", { icon: "Person", label: "Alice" })
        .workObject("shape_ticket", { icon: "Ticket", label: "ticket" })
        .activity("shape_alice", "shape_ticket", {
            id: "connection_buys",
            label: "buys",
            number: 1,
        })
        .toDocument({ name: title, actors: { Person: ICON } });
}

/** A story whose second activity points at an element the file lacks. */
function damagedStory(title: string): DomainStoryDocument {
    const document = story(title);
    return {
        ...document,
        domainStory: {
            ...document.domainStory,
            businessObjects: [
                ...document.domainStory.businessObjects,
                {
                    id: "connection_dangling",
                    type: "domainStory:activity",
                    source: "shape_alice",
                    target: "shape_missing",
                },
            ],
        },
    };
}

/**
 * The fake session port, writing each step whose order is the import's
 * contract into a journal shared with the followers and pending exports.
 */
class JournalingSessionPort extends FakeEditorSessionPort {
    readonly journal: string[] = [];

    override promote(candidate: FakeSession): FakeSession {
        const previous = super.promote(candidate);
        this.journal.push(`promote ${candidate.name}`);
        return previous;
    }

    override dispose(session: FakeSession): void {
        super.dispose(session);
        this.journal.push(`dispose ${session.name}`);
    }

    override clear(session: FakeSession): void {
        super.clear(session);
        this.journal.push(`clear ${session.name}`);
    }

    override renew(session: FakeSession): void {
        super.renew(session);
        this.journal.push(`renew ${session.name}`);
    }

    override importer(
        session: FakeSession,
    ): SessionImporter<PreparedStoryDocument> {
        const importer = super.importer(session);
        return {
            prepare: (document) => importer.prepare(document),
            materialize: (prepared) => {
                importer.materialize(prepared);
                this.journal.push(`draw in ${session.name}`);
            },
        };
    }

    override gesture(session: FakeSession): SessionGesture {
        const gesture = super.gesture(session);
        return {
            cancelHeld: () => {
                gesture.cancelHeld();
                this.journal.push(`cancel gesture in ${session.name}`);
            },
        };
    }

    override interaction(session: FakeSession): SessionInteraction {
        const interaction = super.interaction(session);
        return {
            suspend: () => {
                const suspended = interaction.suspend();
                this.journal.push(`suspend interaction in ${session.name}`);
                return suspended;
            },
            resume: (suspended) => {
                interaction.resume(suspended);
                this.journal.push(`resume interaction in ${session.name}`);
            },
        };
    }

    override colorPicker(session: FakeSession): SessionColorPicker {
        const colorPicker = super.colorPicker(session);
        return {
            cancelActive: () => {
                colorPicker.cancelActive();
                this.journal.push(`cancel color picker in ${session.name}`);
            },
        };
    }

    override notifications(session: FakeSession): SessionNotifications {
        const notifications = super.notifications(session);
        return {
            iconSetChanged: () => {
                notifications.iconSetChanged();
                this.journal.push(`publish icon set in ${session.name}`);
            },
            importCommitted: () => {
                notifications.importCommitted();
                this.journal.push(`publish commit in ${session.name}`);
            },
            importRepaired: (removedConnections) => {
                notifications.importRepaired(removedConnections);
                this.journal.push(`publish repair in ${session.name}`);
            },
        };
    }
}

class JournalingFollower extends FakeSessionFollower {
    constructor(
        private readonly role: string,
        private readonly journal: string[],
        following: FakeSession,
    ) {
        super(following);
    }

    override sessionChanged(session: FakeSession): void {
        super.sessionChanged(session);
        this.journal.push(`move ${this.role} to ${session.name}`);
    }
}

class CountingPendingExports {
    aborted = 0;
    failure?: unknown;

    constructor(private readonly journal: string[] = []) {}

    abortPending(): void {
        if (this.failure !== undefined) {
            const failure = this.failure;
            this.failure = undefined;
            throw failure;
        }
        this.aborted++;
        this.journal.push("abort pending exports");
    }
}

type StrategyFor = (
    sessions: JournalingSessionPort,
) => PromotionStrategy<FakeSession, PreparedStoryDocument>;

function setup(
    promotionFor: StrategyFor = (sessions) => new PromoteCandidate(sessions),
) {
    const sessions = new JournalingSessionPort();
    const original = sessions.active();
    const importer = sessions.importer(original);
    importer.materialize(importer.prepare(story("original")));
    original.iconCatalog.registerByHost("Kept", ICON);
    original.viewport = { x: 21, y: 34, width: 410, height: 310 };
    original.openColorRequest = "request_1";
    original.openInteraction = OPEN_LABEL_EDITOR;
    original.heldGesture = true;
    const { journal } = sessions;
    journal.length = 0;

    const hostSubscriptions = new JournalingFollower(
        "host subscriptions",
        journal,
        original,
    );
    const replay = new JournalingFollower("replay", journal, original);
    const pendingExports = new CountingPendingExports(journal);
    const errors = new RecordingErrorReporter();
    const transaction = new ImportTransaction({
        sessions,
        promotion: promotionFor(sessions),
        pendingExports,
        hostSubscriptions,
        replay,
        errors,
    });
    const titleOf = (session: FakeSession) => session.story?.domainStory.title;
    return {
        sessions,
        journal,
        original,
        hostSubscriptions,
        replay,
        pendingExports,
        errors,
        transaction,
        titleOf,
    };
}

/**
 * ADR ARC-8's apply in place, reduced to what the transaction sees: the
 * rehearsed document is drawn again into the session that stays live.
 */
const applyInPlace: StrategyFor = (sessions) => ({
    promote: ({ previous, candidate, document }) => {
        sessions.clear(previous);
        const importer = sessions.importer(previous);
        importer.materialize(importer.prepare(document));
        sessions.renew(previous);
        return {
            outcome: "committed",
            live: previous,
            retired: [candidate],
        };
    },
});

/**
 * ADR ARC-8's redraw fallback, reduced to what the transaction sees: the
 * apply in place failed after the clear, and the previous document is drawn
 * again in the session that stays live.
 */
function redrawAfterFailure(
    error: unknown,
    effects: { stopsReplay: boolean; invalidatesWork: boolean },
): StrategyFor {
    return (sessions) => ({
        promote: ({ previous, candidate }) => {
            const snapshot = sessions.exporter(previous).createDocument();
            sessions.clear(previous);
            const importer = sessions.importer(previous);
            importer.materialize(importer.prepare(snapshot));
            sessions.renew(previous);
            return {
                outcome: "rejected",
                error,
                live: previous,
                retired: [candidate],
                ...effects,
            };
        },
    });
}

/**
 * ADR ARC-8's last fallback, reduced to what the transaction sees: a
 * session built from the previous document is promoted, and the import is
 * still rejected.
 */
function promotePreviousDocument(
    error: unknown,
    reported: { retiresBoth: boolean; stopsReplay: boolean } = {
        retiresBoth: true,
        stopsReplay: true,
    },
): StrategyFor {
    return (sessions) => ({
        promote: ({ previous, candidate }) => {
            const snapshot = sessions.exporter(previous).createDocument();
            const fallback = sessions.createCandidate();
            const importer = sessions.importer(fallback);
            importer.materialize(importer.prepare(snapshot));
            sessions.promote(fallback);
            return {
                outcome: "rejected",
                error,
                live: fallback,
                retired: reported.retiresBoth ? [previous, candidate] : [],
                invalidatesWork: true,
                stopsReplay: reported.stopsReplay,
            };
        },
    });
}

/** A strategy that changes nothing and hands back the outcome built here. */
function outcomeOf(
    build: (
        rehearsal: Rehearsal<FakeSession, PreparedStoryDocument>,
    ) => PromotionOutcome<FakeSession>,
): StrategyFor {
    return () => ({ promote: build });
}

describe("ImportTransaction", () => {
    describe("the order of an accepted import, which is its contract", () => {
        it("cancels the held gesture and suspends the interaction after the rehearsal and before the promotion, then invalidates, moves, publishes, reopens and disposes", () => {
            const { journal, transaction } = setup();

            transaction.run(story("imported"));

            expect(journal).toEqual([
                "draw in session_2",
                "cancel gesture in session_1",
                "suspend interaction in session_1",
                "promote session_2",
                "abort pending exports",
                "cancel color picker in session_1",
                "move host subscriptions to session_2",
                "move replay to session_2",
                "publish icon set in session_2",
                "publish commit in session_2",
                "resume interaction in session_2",
                "dispose session_1",
            ]);
        });

        it("commits a document a strategy applied in place on the session that stays live, and lets the candidate go (ADR ARC-8)", () => {
            const { sessions, journal, original, transaction, titleOf } =
                setup(applyInPlace);

            transaction.run(story("imported"));

            expect(journal).toEqual([
                "draw in session_2",
                "cancel gesture in session_1",
                "suspend interaction in session_1",
                "clear session_1",
                "draw in session_1",
                "renew session_1",
                "abort pending exports",
                "cancel color picker in session_1",
                "move host subscriptions to session_1",
                "move replay to session_1",
                "publish icon set in session_1",
                "publish commit in session_1",
                "resume interaction in session_1",
                "dispose session_2",
            ]);
            expect(sessions.active()).toBe(original);
            expect(titleOf(original)).toBe("imported");
            expect(original.openInteraction).toEqual(OPEN_LABEL_EDITOR);
        });

        it("lets the candidate go when a strategy applied in place leaves it out of the sessions it retires", () => {
            const { sessions, original, errors, transaction } = setup(
                (port) => ({
                    promote: (rehearsal) => {
                        const outcome = applyInPlace(port).promote(rehearsal);
                        return { ...outcome, retired: [] };
                    },
                }),
            );

            transaction.run(story("imported"));

            const [, candidate] = sessions.sessions;
            expect(candidate!.disposed).toBe(true);
            expect(original.disposed).toBe(false);
            expect(sessions.active()).toBe(original);
            expect(errors.reported).toEqual([]);
        });

        it("ends the gesture the user held in the previous session", () => {
            const { original, transaction } = setup();

            transaction.run(story("imported"));

            expect(original.heldGesture).toBe(false);
        });
    });

    describe("a successful import", () => {
        it("shows the imported story in a new session with the viewport and the host's icons of the previous one", () => {
            const { sessions, original, transaction, titleOf } = setup();

            transaction.run(story("imported"));

            const live = sessions.active();
            expect(live).not.toBe(original);
            expect(titleOf(live)).toBe("imported");
            expect(live.viewport).toEqual({
                x: 21,
                y: 34,
                width: 410,
                height: 310,
            });
            expect(live.iconCatalog.toDictionary().toRecord()).toEqual({
                Kept: ICON,
                Person: ICON,
            });
        });

        it("gives the new session no viewport when the previous one keeps none", () => {
            const { sessions, original, transaction } = setup();
            original.viewport = undefined;

            transaction.run(story("imported"));

            expect(sessions.active()).not.toBe(original);
            expect(sessions.active().viewport).toEqual(
                INITIAL_SESSION_VIEWPORT,
            );
        });

        it("leaves the artwork the previous story document brought behind (ADR ICO-7)", () => {
            const { sessions, original, transaction } = setup();
            original.iconCatalog.receiveDocumentIconSet({
                name: "original",
                actors: Dictionary.fromRecord({ Boss: "<boss/>" }),
                workObjects: new Dictionary<string>(),
            });

            transaction.run(story("imported"));

            expect(
                sessions.active().iconCatalog.toDictionary().toRecord(),
            ).toEqual({ Kept: ICON, Person: ICON });
        });

        it("keeps the imported artwork over the host's artwork of the same icon name", () => {
            const { sessions, original, transaction } = setup();
            original.iconCatalog.registerByHost("Person", "<previous person/>");
            const imported = story("imported");

            transaction.run({
                ...imported,
                iconSet: { ...imported.iconSet, actors: { Person: "<new/>" } },
            });

            expect(
                sessions.active().iconCatalog.toDictionary().toRecord(),
            ).toEqual({
                Kept: ICON,
                Person: "<new/>",
            });
        });

        it("disposes the previous session and every candidate but the live one", () => {
            const { sessions, original, transaction } = setup();

            transaction.run(story("imported"));

            expect(original.disposed).toBe(true);
            expect(
                sessions.sessions.map((session) => session.disposed),
            ).toEqual([true, false]);
        });

        it("moves the host subscriptions and the replay to the new session", () => {
            const { sessions, hostSubscriptions, replay, transaction } =
                setup();

            transaction.run(story("imported"));

            expect(hostSubscriptions.moves).toEqual([sessions.active()]);
            expect(replay.moves).toEqual([sessions.active()]);
        });

        it("invalidates pending visual exports and the open color-picker request", () => {
            const { original, pendingExports, transaction } = setup();

            transaction.run(story("imported"));

            expect(pendingExports.aborted).toBe(1);
            expect(original.openColorRequest).toBeUndefined();
        });

        it("reopens the interaction open in the previous session, uncommitted, on the element with the same id in the new one (ADR EDT-7)", () => {
            const { sessions, original, transaction, errors } = setup();

            transaction.run(story("imported"));

            expect(sessions.active().openInteraction).toEqual(
                OPEN_LABEL_EDITOR,
            );
            expect(original.openInteraction).toBeUndefined();
            expect(errors.reported).toEqual([]);
        });

        it("closes the interaction of an element the imported story lacks", () => {
            const { sessions, original, transaction } = setup();
            original.openInteraction = {
                ...OPEN_LABEL_EDITOR,
                elementId: "shape_bob",
            };

            transaction.run(story("imported"));

            expect(sessions.active().openInteraction).toBeUndefined();
            expect(original.openInteraction).toBeUndefined();
        });

        it("publishes the icon set and the commit on the new session only", () => {
            const { sessions, original, transaction, errors } = setup();

            transaction.run(story("imported"));

            expect(sessions.active().notifications).toEqual([
                { name: "iconSetChanged" },
                { name: "importCommitted" },
            ]);
            expect(original.notifications).toEqual([]);
            expect(errors.reported).toEqual([]);
        });

        it("publishes a lossy repair after the commit, with the ids it dropped", () => {
            const { sessions, transaction } = setup();

            transaction.run(damagedStory("damaged"));

            expect(sessions.active().notifications).toEqual([
                { name: "iconSetChanged" },
                { name: "importCommitted" },
                {
                    name: "importRepaired",
                    removedConnectionIds: ["connection_dangling"],
                },
            ]);
        });

        it("cancels the color-picker request while the host still listens to the previous session, then moves, publishes and disposes", () => {
            const { sessions, original, replay, pendingExports, errors } =
                setup();
            const seen: Record<string, unknown> = {};
            const hostSubscriptions = new (class extends FakeSessionFollower {
                override sessionChanged(session: FakeSession): void {
                    seen["colorRequest"] = original.openColorRequest;
                    seen["published"] = session.notifications.length;
                    seen["previousDisposed"] = original.disposed;
                    super.sessionChanged(session);
                }
            })(original);
            const transaction = new ImportTransaction({
                sessions,
                promotion: new PromoteCandidate(sessions),
                pendingExports,
                hostSubscriptions,
                replay,
                errors,
            });

            transaction.run(story("imported"));

            expect(seen).toEqual({
                colorRequest: undefined,
                published: 0,
                previousDisposed: false,
            });
        });
    });

    describe("a failure before the commit", () => {
        it.each<FakeSessionStep>([
            "prepare",
            "readViewport",
            "createCandidate",
            "readIconCatalog",
            "restoreIconCatalog",
            "materialize",
            "setViewport",
        ])(
            "at %s rejects the import and leaves the live session, its subscriptions, its pending work, its interaction and its gesture untouched",
            (step) => {
                const {
                    sessions,
                    original,
                    hostSubscriptions,
                    replay,
                    pendingExports,
                    errors,
                    transaction,
                    titleOf,
                } = setup();
                const failure = new Error(`injected failure at ${step}`);
                sessions.failNext(step, failure);

                expect(() => transaction.run(story("rejected"))).toThrow(
                    failure,
                );

                expect(sessions.active()).toBe(original);
                expect(titleOf(original)).toBe("original");
                expect(original.disposed).toBe(false);
                expect(original.viewport).toEqual({
                    x: 21,
                    y: 34,
                    width: 410,
                    height: 310,
                });
                expect(
                    sessions.sessions
                        .filter((session) => session !== original)
                        .every((candidate) => candidate.disposed),
                ).toBe(true);
                expect(
                    sessions.sessions.flatMap(
                        (session) => session.notifications,
                    ),
                ).toEqual([]);
                expect(hostSubscriptions.following).toBe(original);
                expect(hostSubscriptions.moves).toEqual([]);
                expect(replay.moves).toEqual([]);
                expect(pendingExports.aborted).toBe(0);
                expect(original.openColorRequest).toBe("request_1");
                expect(original.openInteraction).toEqual(OPEN_LABEL_EDITOR);
                expect(original.heldGesture).toBe(true);
                expect(errors.reported).toEqual([]);
            },
        );

        it("at the promotion rejects the import, keeps the live session and reopens its interaction on it, but the gesture stays cancelled", () => {
            const {
                sessions,
                journal,
                original,
                hostSubscriptions,
                replay,
                pendingExports,
                errors,
                transaction,
                titleOf,
            } = setup();
            const failure = new Error("injected failure at promote");
            sessions.failNext("promote", failure);

            expect(() => transaction.run(story("rejected"))).toThrow(failure);

            expect(journal).toEqual([
                "draw in session_2",
                "cancel gesture in session_1",
                "suspend interaction in session_1",
                "resume interaction in session_1",
                "dispose session_2",
            ]);
            expect(sessions.active()).toBe(original);
            expect(titleOf(original)).toBe("original");
            expect(original.openInteraction).toEqual(OPEN_LABEL_EDITOR);
            expect(original.heldGesture).toBe(false);
            expect(hostSubscriptions.moves).toEqual([]);
            expect(replay.moves).toEqual([]);
            expect(pendingExports.aborted).toBe(0);
            expect(original.openColorRequest).toBe("request_1");
            expect(errors.reported).toEqual([]);
        });

        it("rejects a document that is no story document before it builds a candidate", () => {
            const { sessions, transaction } = setup();

            expect(() =>
                transaction.run({} as unknown as DomainStoryDocument),
            ).toThrow("Unrecognized domain story file");

            expect(sessions.sessions).toHaveLength(1);
        });

        it("rejects a story document whose element has no position, and leaves the live session's story, imported version and notifications as they were", () => {
            const { sessions, original, transaction } = setup();
            original.importedVersion = "3.0.0";
            const shown = structuredClone(original.story);
            const document = story("rejected");
            const [alice, ...rest] = document.domainStory.businessObjects;
            const aliceWithoutX: Record<string, unknown> = {
                ...(alice as object),
            };
            delete aliceWithoutX["x"];

            expect(() =>
                transaction.run({
                    ...document,
                    domainStory: {
                        ...document.domainStory,
                        businessObjects: [aliceWithoutX, ...rest],
                    },
                }),
            ).toThrow(
                'domainStory.businessObjects[0] (element "shape_alice").x: expected a finite number',
            );

            expect(sessions.active()).toBe(original);
            expect(original.story).toEqual(shown);
            expect(original.importedVersion).toBe("3.0.0");
            expect(
                sessions.sessions.flatMap((session) => session.notifications),
            ).toEqual([]);
        });

        it("reports a candidate that cannot be disposed and still rejects with the original failure", () => {
            const { sessions, original, errors, transaction } = setup();
            const failure = new Error("injected materialize failure");
            const cleanup = new Error("injected dispose failure");
            sessions.failNext("materialize", failure);
            sessions.failNext("dispose", cleanup);

            expect(() => transaction.run(story("rejected"))).toThrow(failure);

            expect(errors.reported).toEqual([cleanup]);
            expect(sessions.active()).toBe(original);
        });

        it("lets the next import run after a rejected one", () => {
            const { sessions, transaction, titleOf } = setup();
            sessions.failNext("materialize", new Error("injected"));
            expect(() => transaction.run(story("rejected"))).toThrow();

            transaction.run(story("accepted"));

            expect(titleOf(sessions.active())).toBe("accepted");
        });
    });

    describe("a promotion that changed the live session and still rejects (ADR ARC-8)", () => {
        it("after a redraw in place rejects with its error, publishes nothing, drops pending deliveries, stops the replay and reopens the interaction, but keeps the pending visual exports", () => {
            const failure = new Error("injected failure while applying");
            const {
                sessions,
                journal,
                original,
                hostSubscriptions,
                replay,
                pendingExports,
                errors,
                transaction,
                titleOf,
            } = setup(
                redrawAfterFailure(failure, {
                    stopsReplay: true,
                    invalidatesWork: false,
                }),
            );

            expect(() => transaction.run(story("rejected"))).toThrow(failure);

            expect(journal).toEqual([
                "draw in session_2",
                "cancel gesture in session_1",
                "suspend interaction in session_1",
                "clear session_1",
                "draw in session_1",
                "renew session_1",
                "move host subscriptions to session_1",
                "move replay to session_1",
                "resume interaction in session_1",
                "dispose session_2",
            ]);
            expect(sessions.active()).toBe(original);
            expect(titleOf(original)).toBe("original");
            expect(
                sessions.sessions.flatMap((session) => session.notifications),
            ).toEqual([]);
            expect(hostSubscriptions.moves).toEqual([original]);
            expect(replay.moves).toEqual([original]);
            expect(pendingExports.aborted).toBe(0);
            // The clear closed it (ADR ARC-8), not an invalidation.
            expect(original.openColorRequest).toBeUndefined();
            expect(original.openInteraction).toEqual(OPEN_LABEL_EDITOR);
            expect(errors.reported).toEqual([]);
        });

        it("drops pending deliveries but leaves the replay running on the session that stays live when the outcome does not stop it", () => {
            const failure = new Error("injected failure while applying");
            const { original, hostSubscriptions, replay, transaction } = setup(
                redrawAfterFailure(failure, {
                    stopsReplay: false,
                    invalidatesWork: false,
                }),
            );

            expect(() => transaction.run(story("rejected"))).toThrow(failure);

            expect(hostSubscriptions.moves).toEqual([original]);
            expect(replay.moves).toEqual([]);
        });

        it("after promoting the previous document invalidates the work, moves the followers to the promoted session, reopens the interaction there and lets both other sessions go", () => {
            const failure = new Error("injected failure while drawing again");
            const {
                sessions,
                journal,
                original,
                hostSubscriptions,
                replay,
                pendingExports,
                errors,
                transaction,
                titleOf,
            } = setup(promotePreviousDocument(failure));

            expect(() => transaction.run(story("rejected"))).toThrow(failure);

            const [, candidate, fallback] = sessions.sessions;
            expect(journal).toEqual([
                "draw in session_2",
                "cancel gesture in session_1",
                "suspend interaction in session_1",
                "draw in session_3",
                "promote session_3",
                "abort pending exports",
                "cancel color picker in session_1",
                "move host subscriptions to session_3",
                "move replay to session_3",
                "resume interaction in session_3",
                "dispose session_1",
                "dispose session_2",
            ]);
            expect(sessions.active()).toBe(fallback);
            expect(titleOf(fallback!)).toBe("original");
            expect(
                sessions.sessions.flatMap((session) => session.notifications),
            ).toEqual([]);
            expect(hostSubscriptions.following).toBe(fallback);
            expect(replay.following).toBe(fallback);
            expect(pendingExports.aborted).toBe(1);
            expect(original.openColorRequest).toBeUndefined();
            expect(fallback!.openInteraction).toEqual(OPEN_LABEL_EDITOR);
            expect([original.disposed, candidate!.disposed]).toEqual([
                true,
                true,
            ]);
            expect(errors.reported).toEqual([]);
        });

        it("moves the replay to a session that replaced the live one and lets the sessions the outcome left out go", () => {
            const failure = new Error("injected failure while drawing again");
            const { sessions, original, replay, errors, transaction } = setup(
                promotePreviousDocument(failure, {
                    retiresBoth: false,
                    stopsReplay: false,
                }),
            );

            expect(() => transaction.run(story("rejected"))).toThrow(failure);

            const [, candidate, fallback] = sessions.sessions;
            expect(sessions.active()).toBe(fallback);
            expect(replay.following).toBe(fallback);
            expect([original.disposed, candidate!.disposed]).toEqual([
                true,
                true,
            ]);
            expect(errors.reported).toEqual([]);
        });

        it("reports a step that fails while it completes the rejection, runs every other step and still rejects with the outcome's error", () => {
            const failure = new Error("injected failure while applying");
            const subscriptionFailure = new Error(
                "injected subscription failure",
            );
            const disposeFailure = new Error("injected dispose failure");
            const {
                sessions,
                original,
                hostSubscriptions,
                replay,
                pendingExports,
                errors,
                transaction,
            } = setup(
                outcomeOf(({ previous, candidate }) => ({
                    outcome: "rejected",
                    error: failure,
                    live: previous,
                    retired: [candidate],
                    invalidatesWork: true,
                    stopsReplay: true,
                })),
            );
            hostSubscriptions.failNext(subscriptionFailure);
            sessions.failNext("dispose", disposeFailure);

            expect(() => transaction.run(story("rejected"))).toThrow(failure);

            expect(errors.reported).toEqual([
                subscriptionFailure,
                disposeFailure,
            ]);
            expect(pendingExports.aborted).toBe(1);
            expect(replay.moves).toEqual([original]);
            expect(original.openInteraction).toEqual(OPEN_LABEL_EDITOR);
            expect(sessions.active()).toBe(original);
        });
    });

    describe("a failure while the live session is held still for the promotion", () => {
        it.each<[FakeSessionStep, string]>([
            ["cancelGesture", "cancelling the held gesture"],
            ["suspendInteraction", "suspending the open interaction"],
        ])("at %s (%s) is reported and the import still commits", (step) => {
            const {
                sessions,
                original,
                hostSubscriptions,
                errors,
                transaction,
                titleOf,
            } = setup();
            const failure = new Error(`injected failure at ${step}`);
            sessions.failNext(step, failure);

            expect(() => transaction.run(story("imported"))).not.toThrow();

            const live = sessions.active();
            expect(titleOf(live)).toBe("imported");
            expect(errors.reported).toEqual([failure]);
            expect(hostSubscriptions.following).toBe(live);
            expect(live.notifications).toHaveLength(2);
            expect(original.disposed).toBe(true);
        });

        it.each<[string, FakeSessionStep | undefined, boolean]>([
            ["both steps succeeded", undefined, true],
            ["cancelling the gesture failed", "cancelGesture", false],
            ["suspending the interaction failed", "suspendInteraction", false],
        ])(
            "tells the strategy whether it held the live session still when %s, because only then may it clear it (ADR ARC-8)",
            (_case, failingStep, heldStill) => {
                const told: boolean[] = [];
                const { sessions, transaction } = setup((port) => ({
                    promote: (rehearsal) => {
                        told.push(rehearsal.heldStill);
                        return new PromoteCandidate(port).promote(rehearsal);
                    },
                }));
                if (failingStep) {
                    sessions.failNext(failingStep, new Error("injected"));
                }

                transaction.run(story("imported"));

                expect(told).toEqual([heldStill]);
            },
        );
    });

    describe("a failure after the commit", () => {
        const allNotifications = [
            { name: "iconSetChanged" },
            { name: "importCommitted" },
            {
                name: "importRepaired",
                removedConnectionIds: ["connection_dangling"],
            },
        ];

        it.each<[FakeSessionStep, string]>([
            ["cancelColorPicker", "cancelling the color-picker request"],
            ["iconSetChanged", "publishing the icon set"],
            ["importCommitted", "publishing the commit"],
            ["importRepaired", "publishing the repair"],
            ["resumeInteraction", "reopening the interaction"],
        ])(
            "at %s (%s) is reported, keeps the import and runs every other step",
            (step) => {
                const {
                    sessions,
                    original,
                    hostSubscriptions,
                    replay,
                    errors,
                    transaction,
                    titleOf,
                } = setup();
                const failure = new Error(`injected failure at ${step}`);
                sessions.failNext(step, failure);

                expect(() =>
                    transaction.run(damagedStory("imported")),
                ).not.toThrow();

                const live = sessions.active();
                expect(titleOf(live)).toBe("imported");
                expect(errors.reported).toEqual([failure]);
                expect(hostSubscriptions.following).toBe(live);
                expect(replay.following).toBe(live);
                expect(live.notifications).toEqual(
                    allNotifications.filter(
                        (notification) => notification.name !== step,
                    ),
                );
                expect(original.disposed).toBe(true);
            },
        );

        it("is reported when the host subscriptions cannot move, and every other step runs", () => {
            const {
                sessions,
                original,
                hostSubscriptions,
                replay,
                errors,
                transaction,
            } = setup();
            const failure = new Error("injected subscription failure");
            hostSubscriptions.failNext(failure);

            expect(() => transaction.run(story("imported"))).not.toThrow();

            const live = sessions.active();
            expect(errors.reported).toEqual([failure]);
            expect(replay.following).toBe(live);
            expect(live.notifications).toHaveLength(2);
            expect(original.disposed).toBe(true);
        });

        it("is reported when the previous session cannot be disposed", () => {
            const { sessions, errors, transaction, titleOf } = setup();
            const failure = new Error("injected dispose failure");
            sessions.failNext("dispose", failure);

            expect(() => transaction.run(story("imported"))).not.toThrow();

            expect(titleOf(sessions.active())).toBe("imported");
            expect(sessions.active().notifications).toHaveLength(2);
            expect(errors.reported).toEqual([failure]);
        });

        it.each<["pendingExports" | "replay", string]>([
            ["pendingExports", "cancelling pending visual exports"],
            ["replay", "moving the replay"],
        ])(
            "at %s (%s) is reported, keeps the import and still publishes and disposes",
            (collaborator) => {
                const {
                    sessions,
                    original,
                    replay,
                    pendingExports,
                    errors,
                    transaction,
                    titleOf,
                } = setup();
                const failure = new Error(`injected ${collaborator} failure`);
                if (collaborator === "replay") replay.failNext(failure);
                else pendingExports.failure = failure;

                expect(() => transaction.run(story("imported"))).not.toThrow();

                expect(titleOf(sessions.active())).toBe("imported");
                expect(errors.reported).toEqual([failure]);
                expect(sessions.active().notifications).toEqual([
                    { name: "iconSetChanged" },
                    { name: "importCommitted" },
                ]);
                expect(original.disposed).toBe(true);
            },
        );
    });

    describe("with the visual exports", () => {
        it("keeps a pending PNG export through a rejected import and cancels it with a committed one", async () => {
            const { sessions, original, hostSubscriptions, replay, errors } =
                setup();
            const rendering = new FakeVisualRenderingPort();
            const visualExports = new VisualExportService(sessions, rendering);
            const transaction = new ImportTransaction({
                sessions,
                promotion: new PromoteCandidate(sessions),
                pendingExports: visualExports,
                hostSubscriptions,
                replay,
                errors,
            });
            const png = visualExports.exportPNG();

            sessions.failNext("materialize", new Error("injected"));
            expect(() => transaction.run(story("rejected"))).toThrow();
            expect(rendering.pendingRasters).toBe(1);

            transaction.run(story("imported"));

            await expect(png).rejects.toMatchObject({ name: "AbortError" });
            expect(rendering.rendered[0]!.title).toBe("original");
            expect(sessions.active()).not.toBe(original);
        });
    });

    describe("reentrancy", () => {
        it("rejects an import started while one runs, and reports it when a host observer started it", () => {
            const { sessions, original, replay, pendingExports, errors } =
                setup();
            const nested = story("nested");
            const hostSubscriptions = new (class extends FakeSessionFollower {
                override sessionChanged(session: FakeSession): void {
                    super.sessionChanged(session);
                    transaction.run(nested);
                }
            })(original);
            const transaction: ImportTransaction<
                FakeSession,
                PreparedStoryDocument
            > = new ImportTransaction({
                sessions,
                promotion: new PromoteCandidate(sessions),
                pendingExports,
                hostSubscriptions,
                replay,
                errors,
            });

            transaction.run(story("outer"));

            expect(sessions.active().story?.domainStory.title).toBe("outer");
            expect(sessions.sessions).toHaveLength(2);
            expect(
                sessions.sessions.map((session) => session.story?.domainStory),
            ).not.toContainEqual(expect.objectContaining({ title: "nested" }));
            expect(errors.reported).toEqual([
                new Error("Cannot start a reentrant import"),
            ]);
        });
    });
});
