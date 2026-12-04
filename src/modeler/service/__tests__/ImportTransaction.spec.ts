import { describe, expect, it } from "vitest";

import { aStory } from "../../../__tests__/builders/aStory";
import {
    FakeEditorSessionPort,
    FakeSession,
    FakeSessionFollower,
    INITIAL_SESSION_VIEWPORT,
    type FakePreparedStory,
    type FakeSessionStep,
} from "../../../__tests__/fakes/FakeEditorSessionPort";
import { FakeVisualRenderingPort } from "../../../__tests__/fakes/FakeVisualRenderingPort";
import { RecordingErrorReporter } from "../../../__tests__/fakes/RecordingErrorReporter";
import { Dictionary } from "../../../story/domain/dictionary";
import type { SuspendedInteraction } from "../../domain/ports/EditorSessionPort";
import type { DomainStoryDocument } from "../../../story/domain/DomainStoryDocument";
import { ImportTransaction } from "../ImportTransaction";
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

class CountingPendingExports {
    aborted = 0;
    failure?: unknown;

    abortPending(): void {
        if (this.failure !== undefined) {
            const failure = this.failure;
            this.failure = undefined;
            throw failure;
        }
        this.aborted++;
    }
}

function setup() {
    const sessions = new FakeEditorSessionPort();
    const original = sessions.active();
    const importer = sessions.importer(original);
    importer.materialize(importer.prepare(story("original")));
    original.iconCatalog.registerByHost("Kept", ICON);
    original.viewport = { x: 21, y: 34, width: 410, height: 310 };
    original.openColorRequest = "request_1";
    original.openInteraction = OPEN_LABEL_EDITOR;

    const hostSubscriptions = new FakeSessionFollower(original);
    const replay = new FakeSessionFollower(original);
    const pendingExports = new CountingPendingExports();
    const errors = new RecordingErrorReporter();
    const transaction = new ImportTransaction({
        sessions,
        promotion: new PromoteCandidate(sessions),
        pendingExports,
        hostSubscriptions,
        replay,
        errors,
    });
    const titleOf = (session: FakeSession) => session.story?.domainStory.title;
    return {
        sessions,
        original,
        hostSubscriptions,
        replay,
        pendingExports,
        errors,
        transaction,
        titleOf,
    };
}

describe("ImportTransaction", () => {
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
            "promote",
        ])(
            "at %s rejects the import and leaves the live session, its subscriptions and its pending work untouched",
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
                expect(errors.reported).toEqual([]);
            },
        );

        it("rejects a document that is no story document before it builds a candidate", () => {
            const { sessions, transaction } = setup();

            expect(() =>
                transaction.run({} as unknown as DomainStoryDocument),
            ).toThrow(TypeError);

            expect(sessions.sessions).toHaveLength(1);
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
            ["suspendInteraction", "suspending the open interaction"],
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
                FakePreparedStory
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
