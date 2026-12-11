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
    type ImportReading,
    type ImportTransactionPorts,
} from "../ImportTransaction";
import { VisualExportService } from "../VisualExportService";

const ICON = "<svg/>";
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
    actorIcons: Record<string, string> = { Person: ICON },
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
    private failingPreparation:
        { readonly title: string; readonly error: unknown } | undefined;

    /**
     * Fails every preparation of a story document with this title. A failure
     * armed by step would hit the rehearsed document, which is prepared
     * again first.
     */
    failPreparing(title: string, error: unknown): void {
        this.failingPreparation = { title, error };
    }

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
            prepare: (document) => {
                const failing = this.failingPreparation;
                if (failing && document.domainStory.title === failing.title) {
                    throw failing.error;
                }
                return importer.prepare(document);
            },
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

/** What the live session shows before the import. */
interface Shown {
    /** `undefined`: the live session has imported no story document. */
    readonly document: DomainStoryDocument | undefined;
    /** The host's artwork for the icon `Kept`. */
    readonly hostArtwork: string;
}

/**
 * The transaction as `DiagramJsModelerAdapter` wires it. The live session
 * shows a story, keeps a view and the host's icon, and has a color-picker
 * request, an interaction and a gesture open, with no command running: the
 * import is applied in place (ADR ARC-8).
 */
function setup(
    { document, hostArtwork }: Shown = {
        document: story("original"),
        hostArtwork: ICON,
    },
) {
    const sessions = new JournalingSessionPort();
    const original = sessions.active();
    if (document) {
        const importer = sessions.importer(original);
        importer.materialize(importer.prepare(document));
    }
    original.iconCatalog.registerByHost("Kept", hostArtwork);
    original.viewport = { ...LIVE_VIEW };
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

type Fixture = ReturnType<typeof setup>;

/** The live session shows the previous story, and the host's artwork. */
const setupOnPrevious = () =>
    setup({ document: previousStory(), hostArtwork: HOST_ARTWORK });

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

/** Arms one failure per step after the rehearsal, and returns them in order. */
function failAfterRehearsal(
    sessions: FakeEditorSessionPort,
    ...steps: readonly FakeSessionStep[]
): Error[] {
    const failures = steps.map(
        (step, index) => new Error(`injected failure ${index + 1} at ${step}`),
    );
    afterRehearsal(
        sessions,
        ...failures.map((failure, index) => [steps[index]!, failure] as const),
    );
    return failures;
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

            it.each<[string, () => DomainStoryDocument, ImportReading]>([
                [
                    "a story document stating version 3.0.0",
                    previousStory,
                    { importedVersion: "3.0.0", removedConnectionIds: [] },
                ],
                [
                    "the damaged story",
                    () => damagedStory("damaged"),
                    {
                        importedVersion: "4.0.0",
                        removedConnectionIds: ["connection_dangling"],
                    },
                ],
            ])(
                "returns the EGN version it read and the connections it dropped, for %s",
                (_case, document, reading) => {
                    const { transaction } = setupFor(path);

                    expect(transaction.run(document())).toEqual(reading);
                },
            );

            it("still returns the connections it dropped when publishing the repair fails", () => {
                const { sessions, errors, transaction } = setupFor(path);
                const failure = new Error("injected failure at importRepaired");
                sessions.failNext("importRepaired", failure);

                expect(transaction.run(damagedStory("damaged"))).toEqual({
                    importedVersion: "4.0.0",
                    removedConnectionIds: ["connection_dangling"],
                });
                expect(errors.reported).toEqual([failure]);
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

    describe("an import that takes the swap", () => {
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

        it("applies the next import in place once no command runs in the session it promoted", () => {
            const { sessions, original, transaction, titleOf } = setupFor(
                "that takes the swap",
            );
            transaction.run(story("swapped"));
            const promoted = sessions.active();

            transaction.run(story("imported"));

            expect(promoted).not.toBe(original);
            expect(sessions.active()).toBe(promoted);
            expect(titleOf(promoted)).toBe("imported");
            expect(sessions.renewals).toEqual([promoted]);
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

    describe("ADR ARC-8's promotion, on a story imported from an older file", () => {
        describe("an import applied in place", () => {
            it("shows the imported document in the live session and renews it", () => {
                const { sessions, original, transaction, titleOf } =
                    setupOnPrevious();

                transaction.run(importedStory());

                expect(sessions.active()).toBe(original);
                expect(titleOf(original)).toBe("imported");
                expect(sessions.renewals).toEqual([original]);
            });

            it("draws with the host's artwork and the imported document's, never the artwork the previous story document brought (ADR ICO-7)", () => {
                const { original, transaction } = setupOnPrevious();

                transaction.run(importedStory());

                expect(original.iconCatalog.artworkFor("Person")).toBe(
                    IMPORTED_ARTWORK,
                );
                expect(original.iconCatalog.artworkFor("Kept")).toBe(
                    HOST_ARTWORK,
                );
                expect(
                    original.iconCatalog.artworkFor("Former"),
                ).toBeUndefined();
            });

            it("keeps the view and leaves the imported version", () => {
                const { sessions, original, transaction } = setupOnPrevious();

                transaction.run(importedStory());

                expect(sessions.viewport(original).get()).toEqual(LIVE_VIEW);
                expect(sessions.storyState(original).read()).toEqual({
                    importedVersion: "4.0.0",
                });
            });

            it("reports a renewal that fails and still commits", () => {
                const { sessions, original, errors, transaction, titleOf } =
                    setupOnPrevious();
                const [failure] = failAfterRehearsal(sessions, "renew");

                expect(() => transaction.run(importedStory())).not.toThrow();

                expect(titleOf(original)).toBe("imported");
                expect(original.notifications).toEqual([
                    { name: "iconSetChanged" },
                    { name: "importCommitted" },
                ]);
                expect(errors.reported).toEqual([failure]);
            });
        });

        describe("an import that is not applied in place takes the swap of ADR ARC-6, before anything changes", () => {
            /**
             * A new session shows the imported story, and the previous one
             * was never cleared: it shows its story until it is disposed.
             */
            function runExpectingSwap(fixture: Fixture): void {
                const { sessions, journal, original, transaction, titleOf } =
                    fixture;
                const shown = structuredClone(original.story);

                transaction.run(importedStory());

                const live = sessions.active();
                expect(live).not.toBe(original);
                expect(titleOf(live)).toBe("imported");
                expect(
                    journal.filter((entry) => entry.startsWith("clear ")),
                ).toEqual([]);
                expect(original.story).toEqual(shown);
                expect(original.disposed).toBe(true);
                expect(sessions.renewals).toEqual([]);
            }

            it("when a diagram-js command runs in the live session", () => {
                const fixture = setupOnPrevious();
                fixture.original.commandRunning = true;

                runExpectingSwap(fixture);

                expect(fixture.errors.reported).toEqual([]);
            });

            it.each<FakeSessionStep>([
                "cancelGesture",
                "readCommandStack",
                "createDocument",
                "readIconCatalog",
                "readViewport",
                "readStoryState",
                "prepare",
            ])("when %s fails, which it reports", (step) => {
                const fixture = setupOnPrevious();
                const [failure] = failAfterRehearsal(fixture.sessions, step);

                runExpectingSwap(fixture);

                expect(fixture.errors.reported).toEqual([failure]);
            });

            it("when the previous document cannot be prepared again from its export, which it reports", () => {
                const fixture = setupOnPrevious();
                const failure = new Error(
                    "injected failure preparing the export",
                );
                fixture.sessions.failPreparing("previous", failure);

                runExpectingSwap(fixture);

                expect(fixture.errors.reported).toEqual([failure]);
            });
        });

        describe("an apply in place that throws draws the previous document again in place", () => {
            it.each<FakeSessionStep>([
                "clear",
                "restoreIconCatalog",
                "materialize",
            ])(
                "when %s fails, and rejects with that failure, publishes nothing, moves the followers and reopens the interaction there, but keeps the pending visual exports",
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
                    } = setupOnPrevious();
                    const [failure] = failAfterRehearsal(sessions, step);

                    expect(() => transaction.run(importedStory())).toThrow(
                        failure,
                    );

                    const [, candidate] = sessions.sessions;
                    expect(sessions.active()).toBe(original);
                    expect(titleOf(original)).toBe("previous");
                    expect(
                        sessions.sessions.flatMap(
                            (session) => session.notifications,
                        ),
                    ).toEqual([]);
                    expect(sessions.renewals).toEqual([original]);
                    expect(errors.reported).toEqual([]);
                    expect(pendingExports.aborted).toBe(0);
                    expect(hostSubscriptions.moves).toEqual([original]);
                    expect(replay.moves).toEqual([original]);
                    expect(original.openInteraction).toEqual(OPEN_LABEL_EDITOR);
                    expect(candidate!.disposed).toBe(true);
                },
            );

            it("restores the version the previous document was imported with, and keeps the view", () => {
                const { sessions, original, transaction } = setupOnPrevious();
                failAfterRehearsal(sessions, "materialize");

                expect(() => transaction.run(importedStory())).toThrow();

                expect(sessions.storyState(original).read()).toEqual({
                    importedVersion: "3.0.0",
                });
                expect(sessions.viewport(original).get()).toEqual(LIVE_VIEW);
            });

            it("leaves a session that had imported no story document without a version", () => {
                const { sessions, original, transaction } = setup({
                    document: undefined,
                    hostArtwork: HOST_ARTWORK,
                });
                failAfterRehearsal(sessions, "materialize");

                expect(() => transaction.run(importedStory())).toThrow();

                expect(sessions.active()).toBe(original);
                expect(sessions.storyState(original).read()).toEqual({
                    importedVersion: "",
                });
                expect(original.story?.domainStory.businessObjects).toEqual([]);
            });

            it("draws it with the artwork the previous document brought and the host's", () => {
                const { sessions, original, transaction } = setupOnPrevious();
                failAfterRehearsal(sessions, "materialize");

                expect(() => transaction.run(importedStory())).toThrow();

                expect(original.iconCatalog.artworkFor("Person")).toBe(
                    PREVIOUS_ARTWORK,
                );
                expect(original.iconCatalog.artworkFor("Kept")).toBe(
                    HOST_ARTWORK,
                );
            });

            it.each<FakeSessionStep>(["restoreStoryState", "renew"])(
                "reports a failure at %s after the redraw and still rejects with the apply failure",
                (step) => {
                    const { sessions, original, errors, transaction, titleOf } =
                        setupOnPrevious();
                    const [applyFailure, failure] = failAfterRehearsal(
                        sessions,
                        "materialize",
                        step,
                    );

                    expect(() => transaction.run(importedStory())).toThrow(
                        applyFailure,
                    );

                    expect(sessions.active()).toBe(original);
                    expect(titleOf(original)).toBe("previous");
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
                "when %s fails twice, and rejects with the apply failure, reports the redraw failure, invalidates the work and lets both other sessions go",
                (step) => {
                    const {
                        sessions,
                        original,
                        pendingExports,
                        errors,
                        transaction,
                        titleOf,
                    } = setupOnPrevious();
                    const [applyFailure, redrawFailure] = failAfterRehearsal(
                        sessions,
                        step,
                        step,
                    );

                    expect(() => transaction.run(importedStory())).toThrow(
                        applyFailure,
                    );

                    const [, candidate, rebuilt] = sessions.sessions;
                    expect(sessions.active()).toBe(rebuilt);
                    expect(titleOf(rebuilt!)).toBe("previous");
                    expect(rebuilt!.notifications).toEqual([]);
                    expect(errors.reported).toEqual([redrawFailure]);
                    expect(pendingExports.aborted).toBe(1);
                    expect(original.openColorRequest).toBeUndefined();
                    expect([original.disposed, candidate!.disposed]).toEqual([
                        true,
                        true,
                    ]);
                },
            );

            it("gives that session the view, the host's artwork and the imported version of the previous one", () => {
                const { sessions, transaction } = setupOnPrevious();
                failAfterRehearsal(sessions, "materialize", "materialize");

                expect(() => transaction.run(importedStory())).toThrow();

                const rebuilt = sessions.active();
                expect(sessions.viewport(rebuilt).get()).toEqual(LIVE_VIEW);
                expect(rebuilt.iconCatalog.artworkFor("Kept")).toBe(
                    HOST_ARTWORK,
                );
                expect(rebuilt.iconCatalog.artworkFor("Person")).toBe(
                    PREVIOUS_ARTWORK,
                );
                expect(sessions.storyState(rebuilt).read()).toEqual({
                    importedVersion: "3.0.0",
                });
            });

            it("leaves that session its own view when the previous one kept none", () => {
                const { sessions, original, transaction } = setupOnPrevious();
                original.viewport = undefined;
                failAfterRehearsal(sessions, "materialize", "materialize");

                expect(() => transaction.run(importedStory())).toThrow();

                expect(sessions.viewport(sessions.active()).get()).toEqual(
                    INITIAL_SESSION_VIEWPORT,
                );
            });
        });

        describe("when no session can be restored after the clear (ADR ARC-8)", () => {
            it.each<[string, FakeSessionStep]>([
                ["it cannot be created", "createCandidate"],
                ["the previous document cannot be drawn in it", "materialize"],
                ["it cannot show the view", "setViewport"],
                ["it cannot be promoted", "promote"],
            ])(
                "throws the last failure when %s, reports the earlier ones, leaves no session behind but the broken live one, reopens the interaction on it and changes nothing else",
                (_case, step) => {
                    const {
                        sessions,
                        journal,
                        original,
                        hostSubscriptions,
                        replay,
                        pendingExports,
                        errors,
                        transaction,
                    } = setupOnPrevious();
                    const [applyFailure, redrawFailure, lastFailure] =
                        failAfterRehearsal(
                            sessions,
                            "materialize",
                            "materialize",
                            step,
                        );

                    expect(() => transaction.run(importedStory())).toThrow(
                        lastFailure,
                    );

                    const [, candidate, ...built] = sessions.sessions;
                    expect(sessions.active()).toBe(original);
                    expect(errors.reported).toEqual([
                        applyFailure,
                        redrawFailure,
                    ]);
                    expect(built.every((session) => session.disposed)).toBe(
                        true,
                    );
                    expect(candidate!.disposed).toBe(true);
                    expect(journal).toContain(
                        "resume interaction in session_1",
                    );
                    expect(hostSubscriptions.moves).toEqual([]);
                    expect(replay.moves).toEqual([]);
                    expect(
                        sessions.sessions.flatMap(
                            (session) => session.notifications,
                        ),
                    ).toEqual([]);
                    expect(pendingExports.aborted).toBe(0);
                },
            );

            it("reports a session it built that cannot be disposed, and still throws the failure that stopped it", () => {
                const { sessions, errors, transaction } = setupOnPrevious();
                const [
                    applyFailure,
                    redrawFailure,
                    lastFailure,
                    disposeFailure,
                ] = failAfterRehearsal(
                    sessions,
                    "materialize",
                    "materialize",
                    "materialize",
                    "dispose",
                );

                expect(() => transaction.run(importedStory())).toThrow(
                    lastFailure,
                );

                expect(errors.reported).toEqual([
                    applyFailure,
                    redrawFailure,
                    disposeFailure,
                ]);
            });
        });
    });

    describe("a rejected import", () => {
        it.each<[string, (fixture: Fixture) => void]>([
            [
                "fails in the rehearsal",
                ({ sessions }) =>
                    sessions.failNext("materialize", new Error("injected")),
            ],
            [
                "draws the previous document again",
                ({ sessions }) =>
                    afterRehearsal(sessions, [
                        "materialize",
                        new Error("injected"),
                    ]),
            ],
            [
                "promotes a session rebuilt from the previous document",
                ({ sessions }) =>
                    failAfterRehearsal(sessions, "materialize", "materialize"),
            ],
            [
                "fails at the swap's promotion",
                ({ sessions, original }) => {
                    original.commandRunning = true;
                    sessions.failNext("promote", new Error("injected"));
                },
            ],
        ])("that %s throws and returns no reading", (_case, arm) => {
            const fixture = setup();
            arm(fixture);
            let reading: ImportReading | undefined;

            expect(() => {
                reading = fixture.transaction.run(damagedStory("rejected"));
            }).toThrow("injected");

            expect(reading).toBeUndefined();
        });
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

        it("lets the next import run after one that could restore no session threw", () => {
            const { sessions, transaction, titleOf } = setupOnPrevious();
            failAfterRehearsal(
                sessions,
                "materialize",
                "materialize",
                "promote",
            );
            expect(() => transaction.run(importedStory())).toThrow();

            expect(() => transaction.run(story("next"))).not.toThrow();

            expect(titleOf(sessions.active())).toBe("next");
        });
    });
});
