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
    type ImportTransactionPorts,
} from "../ImportTransaction";
import { InPlacePromotion } from "../InPlacePromotion";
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

type PortOverrides = Partial<
    Pick<
        ImportTransactionPorts<FakeSession, PreparedStoryDocument>,
        "hostSubscriptions" | "pendingExports"
    >
>;

/**
 * The transaction as `DiagramJsModelerAdapter` wires it, with ADR ARC-8's
 * promotion. The live session shows a story, keeps a view and the host's
 * icon, and has a color-picker request, an interaction and a gesture open,
 * with no command running: the import is applied in place.
 */
function setup() {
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
    const wire = (overrides: PortOverrides = {}) =>
        new ImportTransaction({
            sessions,
            promotion: new InPlacePromotion(sessions, errors),
            pendingExports,
            hostSubscriptions,
            replay,
            errors,
            ...overrides,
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
        transaction: wire(),
        wire,
        titleOf,
    };
}

type Path = "applied in place" | "that takes the swap";

/**
 * On the swap path a command runs in the live session, so the import takes
 * ADR ARC-6's swap. The fake refuses to clear a session while a command
 * runs, so a clear on this path fails loudly.
 */
function setupFor(path: Path) {
    const fixture = setup();
    if (path === "that takes the swap") fixture.original.commandRunning = true;
    return fixture;
}

/**
 * Arms each failure once the rehearsal succeeded: cancelling the held
 * gesture is the first step after it (ADR ARC-8), so the rehearsal's own
 * calls do not consume the failures.
 */
function afterRehearsal(
    sessions: FakeEditorSessionPort,
    ...failures: readonly (readonly [FakeSessionStep, unknown])[]
): void {
    sessions.beforeNext("cancelGesture", () =>
        failures.forEach(([step, error]) => sessions.failNext(step, error)),
    );
}

const COMMIT_JOURNAL: Record<Path, readonly string[]> = {
    "applied in place": [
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
    ],
    "that takes the swap": [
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
    ],
};

const DISPOSED_AFTER_COMMIT: Record<Path, readonly [string, boolean][]> = {
    "applied in place": [
        ["session_1", false],
        ["session_2", true],
    ],
    "that takes the swap": [
        ["session_1", true],
        ["session_2", false],
    ],
};

describe("ImportTransaction", () => {
    describe.each<Path>(["applied in place", "that takes the swap"])(
        "a committed import %s",
        (path) => {
            it("cancels the held gesture and suspends the interaction after the rehearsal and before the promotion, then invalidates, moves, publishes, reopens and disposes, in this order", () => {
                const { journal, transaction } = setupFor(path);

                transaction.run(story("imported"));

                expect(journal).toEqual(COMMIT_JOURNAL[path]);
            });

            it("ends the gesture the user held in the previous session", () => {
                const { original, transaction } = setupFor(path);

                transaction.run(story("imported"));

                expect(original.heldGesture).toBe(false);
            });

            it("shows the imported story with the viewport and the host's icons of the previous session", () => {
                const { sessions, transaction, titleOf } = setupFor(path);

                transaction.run(story("imported"));

                const live = sessions.active();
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

            it("leaves the artwork the previous story document brought behind (ADR ICO-7)", () => {
                const { sessions, original, transaction } = setupFor(path);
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
                const { sessions, original, transaction } = setupFor(path);
                original.iconCatalog.registerByHost(
                    "Person",
                    "<previous person/>",
                );
                const imported = story("imported");

                transaction.run({
                    ...imported,
                    iconSet: {
                        ...imported.iconSet,
                        actors: { Person: "<new/>" },
                    },
                });

                expect(
                    sessions.active().iconCatalog.toDictionary().toRecord(),
                ).toEqual({ Kept: ICON, Person: "<new/>" });
            });

            it("disposes every session but the live one", () => {
                const { sessions, transaction } = setupFor(path);

                transaction.run(story("imported"));

                expect(
                    sessions.sessions.map((session) => [
                        session.name,
                        session.disposed,
                    ]),
                ).toEqual(DISPOSED_AFTER_COMMIT[path]);
            });

            it("moves the host subscriptions and the replay to the live session", () => {
                const { sessions, hostSubscriptions, replay, transaction } =
                    setupFor(path);

                transaction.run(story("imported"));

                expect(hostSubscriptions.moves).toEqual([sessions.active()]);
                expect(replay.moves).toEqual([sessions.active()]);
            });

            it("invalidates pending visual exports and the open color-picker request", () => {
                const { original, pendingExports, transaction } =
                    setupFor(path);

                transaction.run(story("imported"));

                expect(pendingExports.aborted).toBe(1);
                expect(original.openColorRequest).toBeUndefined();
            });

            it("reopens the interaction open before, uncommitted, on the element with the same id (ADR EDT-7)", () => {
                const { sessions, transaction, errors } = setupFor(path);

                transaction.run(story("imported"));

                expect(sessions.active().openInteraction).toEqual(
                    OPEN_LABEL_EDITOR,
                );
                expect(errors.reported).toEqual([]);
            });

            it("closes the interaction of an element the imported story lacks (ADR EDT-7)", () => {
                const { sessions, original, transaction } = setupFor(path);
                original.openInteraction = {
                    ...OPEN_LABEL_EDITOR,
                    elementId: "shape_bob",
                };

                transaction.run(story("imported"));

                expect(
                    sessions.sessions.map((session) => session.openInteraction),
                ).toEqual([undefined, undefined]);
            });

            it("publishes the icon set and the commit on the live session only", () => {
                const { sessions, transaction, errors } = setupFor(path);

                transaction.run(story("imported"));

                const live = sessions.active();
                expect(live.notifications).toEqual([
                    { name: "iconSetChanged" },
                    { name: "importCommitted" },
                ]);
                expect(
                    sessions.sessions
                        .filter((session) => session !== live)
                        .flatMap((session) => session.notifications),
                ).toEqual([]);
                expect(errors.reported).toEqual([]);
            });

            it("publishes a lossy repair after the commit, with the ids it dropped", () => {
                const { sessions, transaction } = setupFor(path);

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
                const { original, wire } = setupFor(path);
                const seen: Record<string, unknown> = {};
                const hostSubscriptions =
                    new (class extends FakeSessionFollower {
                        override sessionChanged(session: FakeSession): void {
                            seen["colorRequest"] = original.openColorRequest;
                            seen["published"] = session.notifications.length;
                            seen["previousDisposed"] = original.disposed;
                            super.sessionChanged(session);
                        }
                    })(original);

                wire({ hostSubscriptions }).run(story("imported"));

                expect(seen).toEqual({
                    colorRequest: undefined,
                    published: 0,
                    previousDisposed: false,
                });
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
                type Fixture = ReturnType<typeof setup>;

                it.each<[string, (fixture: Fixture, failure: Error) => void]>([
                    [
                        "cancelColorPicker",
                        ({ sessions }, failure) =>
                            sessions.failNext("cancelColorPicker", failure),
                    ],
                    [
                        "iconSetChanged",
                        ({ sessions }, failure) =>
                            sessions.failNext("iconSetChanged", failure),
                    ],
                    [
                        "importCommitted",
                        ({ sessions }, failure) =>
                            sessions.failNext("importCommitted", failure),
                    ],
                    [
                        "importRepaired",
                        ({ sessions }, failure) =>
                            sessions.failNext("importRepaired", failure),
                    ],
                    [
                        "resumeInteraction",
                        ({ sessions }, failure) =>
                            sessions.failNext("resumeInteraction", failure),
                    ],
                    [
                        "hostSubscriptions",
                        ({ hostSubscriptions }, failure) =>
                            hostSubscriptions.failNext(failure),
                    ],
                    [
                        "dispose",
                        ({ sessions }, failure) =>
                            sessions.failNext("dispose", failure),
                    ],
                    [
                        "pendingExports",
                        ({ pendingExports }, failure) => {
                            pendingExports.failure = failure;
                        },
                    ],
                    [
                        "replay",
                        ({ replay }, failure) => replay.failNext(failure),
                    ],
                ])(
                    "at %s is reported, keeps the import and runs every other step",
                    (step, arm) => {
                        const fixture = setupFor(path);
                        const {
                            sessions,
                            hostSubscriptions,
                            replay,
                            pendingExports,
                            errors,
                            transaction,
                            titleOf,
                        } = fixture;
                        const failure = new Error(
                            `injected failure at ${step}`,
                        );
                        arm(fixture, failure);

                        expect(() =>
                            transaction.run(damagedStory("imported")),
                        ).not.toThrow();

                        const live = sessions.active();
                        expect(titleOf(live)).toBe("imported");
                        expect(errors.reported).toEqual([failure]);
                        expect(live.notifications).toEqual(
                            allNotifications.filter(
                                (notification) => notification.name !== step,
                            ),
                        );
                        expect(hostSubscriptions.moves).toEqual(
                            step === "hostSubscriptions" ? [] : [live],
                        );
                        expect(replay.moves).toEqual(
                            step === "replay" ? [] : [live],
                        );
                        expect(pendingExports.aborted).toBe(
                            step === "pendingExports" ? 0 : 1,
                        );
                        expect(live.openInteraction).toEqual(
                            step === "resumeInteraction"
                                ? undefined
                                : OPEN_LABEL_EDITOR,
                        );
                        expect(
                            sessions.sessions
                                .filter((session) => session !== live)
                                .every((session) => session.disposed),
                        ).toBe(step !== "dispose");
                    },
                );
            });
        },
    );

    describe("a committed import that takes the swap", () => {
        it("gives the live session no viewport when the previous one keeps none", () => {
            const { sessions, original, transaction } = setupFor(
                "that takes the swap",
            );
            original.viewport = undefined;

            transaction.run(story("imported"));

            expect(sessions.active()).not.toBe(original);
            expect(sessions.active().viewport).toEqual(
                INITIAL_SESSION_VIEWPORT,
            );
        });

        it("that fails at the promotion rejects the import, keeps the live session and reopens its interaction on it, but the gesture stays cancelled", () => {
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
            } = setupFor("that takes the swap");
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
    });

    describe("a failure in the rehearsal", () => {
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
        it("draws the previous document again in place when applying fails, rejects with the apply failure, publishes nothing, stops the replay and reopens the interaction, but keeps the pending visual exports", () => {
            const applyFailure = new Error("injected failure while applying");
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
            afterRehearsal(sessions, ["materialize", applyFailure]);

            expect(() => transaction.run(story("rejected"))).toThrow(
                applyFailure,
            );

            expect(journal).toEqual([
                "draw in session_2",
                "cancel gesture in session_1",
                "suspend interaction in session_1",
                "clear session_1",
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

        it("promotes a session built from the previous document when the redraw fails too, invalidates the work, moves the followers there, reopens the interaction there and lets both other sessions go", () => {
            const applyFailure = new Error("injected failure while applying");
            const redrawFailure = new Error(
                "injected failure while drawing again",
            );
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
            afterRehearsal(
                sessions,
                ["materialize", applyFailure],
                ["materialize", redrawFailure],
            );

            expect(() => transaction.run(story("rejected"))).toThrow(
                applyFailure,
            );

            const [, candidate, rebuilt] = sessions.sessions;
            expect(journal).toEqual([
                "draw in session_2",
                "cancel gesture in session_1",
                "suspend interaction in session_1",
                "clear session_1",
                "clear session_1",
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
            expect(sessions.active()).toBe(rebuilt);
            expect(titleOf(rebuilt!)).toBe("original");
            expect(
                sessions.sessions.flatMap((session) => session.notifications),
            ).toEqual([]);
            expect(hostSubscriptions.following).toBe(rebuilt);
            expect(replay.following).toBe(rebuilt);
            expect(pendingExports.aborted).toBe(1);
            expect(original.openColorRequest).toBeUndefined();
            expect(rebuilt!.openInteraction).toEqual(OPEN_LABEL_EDITOR);
            expect([original.disposed, candidate!.disposed]).toEqual([
                true,
                true,
            ]);
            expect(errors.reported).toEqual([redrawFailure]);
        });

        it("reports a step that fails while it completes the rejection, runs every other step and still rejects with the apply failure", () => {
            const applyFailure = new Error("injected failure while applying");
            const redrawFailure = new Error(
                "injected failure while drawing again",
            );
            const subscriptionFailure = new Error(
                "injected subscription failure",
            );
            const disposeFailure = new Error("injected dispose failure");
            const {
                sessions,
                hostSubscriptions,
                replay,
                pendingExports,
                errors,
                transaction,
            } = setup();
            afterRehearsal(
                sessions,
                ["materialize", applyFailure],
                ["materialize", redrawFailure],
                ["dispose", disposeFailure],
            );
            hostSubscriptions.failNext(subscriptionFailure);

            expect(() => transaction.run(story("rejected"))).toThrow(
                applyFailure,
            );

            const [original, candidate, rebuilt] = sessions.sessions;
            expect(errors.reported).toEqual([
                redrawFailure,
                subscriptionFailure,
                disposeFailure,
            ]);
            expect(pendingExports.aborted).toBe(1);
            expect(replay.moves).toEqual([rebuilt]);
            expect(rebuilt!.openInteraction).toEqual(OPEN_LABEL_EDITOR);
            expect(sessions.active()).toBe(rebuilt);
            expect([original!.disposed, candidate!.disposed]).toEqual([
                false,
                true,
            ]);
        });
    });

    describe("a failure while the live session is held still for the promotion", () => {
        it.each<[FakeSessionStep, string]>([
            ["cancelGesture", "cancelling the held gesture"],
            ["suspendInteraction", "suspending the open interaction"],
        ])(
            "at %s (%s) is reported and the import still commits, by the swap",
            (step) => {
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
            },
        );

        it.each<[string, string, FakeSessionStep | undefined]>([
            ["both steps succeed", "the previous session", undefined],
            ["cancelling the gesture fails", "a new session", "cancelGesture"],
            [
                "suspending the interaction fails",
                "a new session",
                "suspendInteraction",
            ],
        ])(
            "applies the import in place only to a live session held still: when %s, %s is live afterwards (ADR ARC-8)",
            (_case, live, failingStep) => {
                const { sessions, original, transaction } = setup();
                if (failingStep) {
                    sessions.failNext(failingStep, new Error("injected"));
                }

                transaction.run(story("imported"));

                expect(sessions.active() === original).toBe(
                    live === "the previous session",
                );
            },
        );
    });

    describe("with the visual exports", () => {
        it("keeps a pending PNG export through a rejected import and cancels it with a committed one", async () => {
            const { sessions, original, wire } = setup();
            const rendering = new FakeVisualRenderingPort();
            const visualExports = new VisualExportService(sessions, rendering);
            const transaction = wire({ pendingExports: visualExports });
            const png = visualExports.exportPNG();

            sessions.failNext("materialize", new Error("injected"));
            expect(() => transaction.run(story("rejected"))).toThrow();
            expect(rendering.pendingRasters).toBe(1);

            transaction.run(story("imported"));

            await expect(png).rejects.toMatchObject({ name: "AbortError" });
            expect(rendering.rendered[0]!.title).toBe("original");
            // Applied in place: the session that was live stays live.
            expect(sessions.active()).toBe(original);
            expect(sessions.renewals).toEqual([original]);
        });
    });

    describe("reentrancy", () => {
        it("rejects an import started while one runs, and reports it when a host observer started it", () => {
            const { sessions, original, wire, errors } = setup();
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
            > = wire({ hostSubscriptions });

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
