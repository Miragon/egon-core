import { afterEach, describe, expect, it } from "vitest";

import type {
    EditorSessionPort,
    PreparedStory,
    SuspendedInteraction,
} from "../../modeler/domain/ports/EditorSessionPort";
import { HostIconRegistrations } from "../../iconSet/domain/HostIconRegistrations";
import { Dictionary } from "../../story/domain/dictionary";
import type { DomainStoryDocument } from "../../story/domain/DomainStoryDocument";
import { PointInTime } from "../../story/domain/scope";
import { aStory } from "../builders/aStory";

export interface EditorSessionPortUnderTest<
    Session,
    Prepared extends PreparedStory,
> {
    readonly port: EditorSessionPort<Session, Prepared>;
    /**
     * Every session whose renewal reached what follows the live session,
     * in order: the way a case observes `renew` from outside the port.
     */
    readonly renewalsHeard: () => readonly Session[];
    /**
     * Opens a color-picker request for the actor `actor_alice` of a session
     * that shows the contract's story, as the user does from the context pad.
     */
    readonly openColorPickerRequest: (session: Session) => void;
    /** Whether a color-picker request is open in the session. */
    readonly hasOpenColorPickerRequest: (session: Session) => boolean;
    readonly cleanup: () => void;
}

function artwork(fill: string): string {
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">' +
        `<circle cx="12" cy="12" r="10" fill="${fill}"/>` +
        "</svg>"
    );
}

const OLD_FILL = "#aa0000";
const NEW_FILL = "#00aa00";

function story(personArtwork = artwork(NEW_FILL)): DomainStoryDocument {
    return aStory()
        .titled("contract")
        .actor("actor_alice", { icon: "Person", label: "Alice" })
        .workObject("work_invoice", {
            icon: "Document",
            label: "Invoice",
            at: { x: 250, y: 0 },
        })
        .activity("actor_alice", "work_invoice", {
            id: "activity_writes",
            label: "writes",
            number: 1,
        })
        .toDocument({
            name: "contract",
            actors: { Person: personArtwork },
            workObjects: { Document: artwork("#0000aa") },
        });
}

function storyOfVersion(version: string): DomainStoryDocument {
    const document = story();
    return {
        ...document,
        domainStory: { ...document.domainStory, version },
    };
}

function withDanglingActivity(document: DomainStoryDocument) {
    return {
        ...document,
        domainStory: {
            ...document.domainStory,
            businessObjects: [
                ...document.domainStory.businessObjects,
                {
                    id: "activity_dangling",
                    type: "domainStory:activity",
                    source: "actor_alice",
                    target: "work_missing",
                },
            ],
        },
    };
}

function registrationsOf(names: Record<string, string>): HostIconRegistrations {
    return Object.entries(names).reduce(
        (registrations, [name, svg]) => registrations.withArtwork(name, svg),
        HostIconRegistrations.none(),
    );
}

/**
 * The rules of ADR ARC-6 that `ImportTransaction` and `VisualExportService`
 * rely on, run against the in-memory fake and against the diagram-js
 * sessions, so the fake cannot drift from the real port (ADR TST-5). Each
 * case observes sessions only through the port.
 */
export function describeEditorSessionPortContract<
    Session,
    Prepared extends PreparedStory,
>(
    name: string,
    start: () => EditorSessionPortUnderTest<Session, Prepared>,
): void {
    describe(`${name} as an EditorSessionPort`, () => {
        let underTest: EditorSessionPortUnderTest<Session, Prepared>;
        const begin = () => {
            underTest = start();
            return underTest.port;
        };
        const idsShownBy = (port: typeof underTest.port, session: Session) =>
            port
                .exporter(session)
                .createDocument()
                .domainStory.businessObjects.map(
                    (record) => (record as { id: string }).id,
                )
                .sort();

        afterEach(() => underTest?.cleanup());

        it("prepares without changing the session and drops a dangling activity as a lossy repair", () => {
            const port = begin();
            const live = port.active();

            const prepared = port
                .importer(live)
                .prepare(withDanglingActivity(story()));

            expect(
                prepared.removedConnections.map((removed) => removed.id),
            ).toEqual(["activity_dangling"]);
            expect(idsShownBy(port, live)).toEqual([]);
        });

        it("rejects a story document whose element has no position, naming the field, without changing the session", () => {
            const port = begin();
            const live = port.active();
            const document = story();
            const [alice, ...rest] = document.domainStory.businessObjects;
            const aliceWithoutX: Record<string, unknown> = {
                ...(alice as object),
            };
            delete aliceWithoutX["x"];

            expect(() =>
                port.importer(live).prepare({
                    ...document,
                    domainStory: {
                        ...document.domainStory,
                        businessObjects: [aliceWithoutX, ...rest],
                    },
                }),
            ).toThrow(
                'domainStory.businessObjects[0] (element "actor_alice").x: expected a finite number',
            );
            expect(idsShownBy(port, live)).toEqual([]);
        });

        it("repairs an icon name written with a space to the hyphenated icon name the host registered (ADR ICO-7)", () => {
            const port = begin();
            const candidate = port.createCandidate();
            port.iconCatalog(candidate).restoreHostRegistrations(
                registrationsOf({ "Credit-Card": artwork(NEW_FILL) }),
            );
            const importer = port.importer(candidate);

            importer.materialize(
                importer.prepare(
                    aStory()
                        .actor("actor_payer", { icon: "Credit Card" })
                        .toDocument({}),
                ),
            );

            const [payer] = port.exporter(candidate).createDocument()
                .domainStory.businessObjects as { type: string }[];
            expect(payer!.type).toBe("domainStory:actorCredit-Card");
            port.dispose(candidate);
        });

        it("draws a prepared story into a candidate, which then exports it", () => {
            const port = begin();
            const candidate = port.createCandidate();
            const importer = port.importer(candidate);

            importer.materialize(importer.prepare(story()));

            expect(idsShownBy(port, candidate)).toEqual([
                "activity_writes",
                "actor_alice",
                "work_invoice",
            ]);
            expect(
                port.exporter(candidate).createDocument().domainStory.title,
            ).toBe("contract");
            expect(idsShownBy(port, port.active())).toEqual([]);
            port.dispose(candidate);
        });

        it("exports the scope and the unknown fields of the story it drew, with the elements in id order (ADR DOC-4)", () => {
            const port = begin();
            const candidate = port.createCandidate();
            const importer = port.importer(candidate);
            const document = story();

            importer.materialize(
                importer.prepare({
                    ...document,
                    "x-vendor-envelope": "kept",
                    domainStory: {
                        ...document.domainStory,
                        scope: { pointInTime: PointInTime.TO_BE },
                        "x-vendor-story": ["kept", 1],
                    },
                } as DomainStoryDocument),
            );

            const exported = port
                .exporter(candidate)
                .createDocument() as unknown as Record<string, unknown> &
                DomainStoryDocument;
            expect(exported["x-vendor-envelope"]).toBe("kept");
            expect(exported.domainStory).toMatchObject({
                scope: { pointInTime: PointInTime.TO_BE },
                "x-vendor-story": ["kept", 1],
            });
            expect(
                exported.domainStory.businessObjects.map(
                    (record) => (record as { id: string }).id,
                ),
            ).toEqual(["activity_writes", "actor_alice", "work_invoice"]);
            port.dispose(candidate);
        });

        it("shows a viewport set on a candidate, and still shows it once the candidate is promoted", () => {
            const port = begin();
            const candidate = port.createCandidate();
            const importer = port.importer(candidate);
            importer.materialize(importer.prepare(story()));
            const view = { x: 50, y: 40, width: 400, height: 300 };

            port.viewport(candidate).set(view);
            expect(port.viewport(candidate).get()).toEqual(view);
            port.dispose(port.promote(candidate));

            expect(port.viewport(port.active()).get()).toEqual(view);
        });

        it.each([
            ["a zero width", { x: 0, y: 0, width: 0, height: 300 }],
            ["a negative height", { x: 0, y: 0, width: 400, height: -300 }],
            ["a non-finite x", { x: NaN, y: 0, width: 400, height: 300 }],
            [
                "a non-finite width",
                { x: 0, y: 0, width: Infinity, height: 300 },
            ],
        ])(
            "rejects a viewport with %s with a TypeError and keeps the view it showed",
            (_case, degenerate) => {
                const port = begin();
                const candidate = port.createCandidate();
                const importer = port.importer(candidate);
                importer.materialize(importer.prepare(story()));
                const view = { x: 50, y: 40, width: 400, height: 300 };
                port.viewport(candidate).set(view);

                expect(() => port.viewport(candidate).set(degenerate)).toThrow(
                    TypeError,
                );

                expect(port.viewport(candidate).get()).toEqual(view);
                port.dispose(candidate);
            },
        );

        it("draws the document's artwork over the host's artwork of the same name, but hands on only the host's (ADR ICO-7)", () => {
            const port = begin();
            const candidate = port.createCandidate();
            port.iconCatalog(candidate).restoreHostRegistrations(
                registrationsOf({ Person: artwork(OLD_FILL) }),
            );
            const importer = port.importer(candidate);

            importer.materialize(importer.prepare(story(artwork(NEW_FILL))));

            const exported = port.exporter(candidate).createDocument();
            expect(exported.iconSet.actors["Person"]).toContain(NEW_FILL);
            const handedOn = port
                .iconCatalog(candidate)
                .readHostRegistrations();
            expect(handedOn.artworkFor("Person")).toContain(OLD_FILL);
            expect(handedOn.artworkFor("Document")).toBeUndefined();
            port.dispose(candidate);
        });

        it("exports every used icon that is not in the icon set, with the artwork the host registered, after the icon set's own icons (ADR ICO-4)", () => {
            const port = begin();
            const candidate = port.createCandidate();
            port.iconCatalog(candidate).restoreHostRegistrations(
                registrationsOf({
                    Robot: artwork("#00aaaa"),
                    Coin: artwork("#aaaa00"),
                    Unused: artwork("#aa00aa"),
                }),
            );
            const importer = port.importer(candidate);

            importer.materialize(
                importer.prepare(
                    aStory()
                        .actor("actor_alice", { icon: "Person" })
                        .actor("actor_bot", { icon: "Robot" })
                        .workObject("work_coin", { icon: "Coin" })
                        .toDocument({
                            name: "contract",
                            actors: { Person: artwork(NEW_FILL) },
                            workObjects: { Document: artwork("#0000aa") },
                        }),
                ),
            );

            const { iconSet } = port.exporter(candidate).createDocument();
            expect(iconSet.name).toBe("contract");
            expect(Object.keys(iconSet.actors)).toEqual(["Person", "Robot"]);
            expect(iconSet.actors["Robot"]).toContain("#00aaaa");
            expect(Object.keys(iconSet.workObjects)).toEqual([
                "Document",
                "Coin",
            ]);
            expect(iconSet.workObjects["Coin"]).toContain("#aaaa00");
            port.dispose(candidate);
        });

        it("draws a story document without an icon set with the icon set the host chose last (ADR ICO-7)", () => {
            const port = begin();
            const candidate = port.createCandidate();
            port.iconCatalog(candidate).restoreHostRegistrations(
                HostIconRegistrations.none().withChosenIconSet({
                    name: "host icons",
                    actors: Dictionary.fromRecord({
                        Person: artwork(OLD_FILL),
                    }),
                    workObjects: Dictionary.fromRecord({
                        Document: artwork("#0000aa"),
                    }),
                }),
            );
            const importer = port.importer(candidate);
            const withoutIconSet = {
                domainStory: story().domainStory,
            } as DomainStoryDocument;

            importer.materialize(importer.prepare(withoutIconSet));

            const exported = port.exporter(candidate).createDocument();
            expect(exported.iconSet.name).toBe("host icons");
            expect(Object.keys(exported.iconSet.actors)).toEqual(["Person"]);
            expect(exported.iconSet.actors["Person"]).toContain(OLD_FILL);
            expect(Object.keys(exported.iconSet.workObjects)).toEqual([
                "Document",
            ]);
            port.dispose(candidate);
        });

        it("restores the host's registrations into a session, which hands them on", () => {
            const port = begin();
            const candidate = port.createCandidate();
            const catalog = port.iconCatalog(candidate);

            catalog.restoreHostRegistrations(
                registrationsOf({
                    Kept: artwork("#123456"),
                    Person: artwork(NEW_FILL),
                }),
            );

            const handedOn = catalog.readHostRegistrations();
            expect(handedOn.artwork().keysArray()).toEqual(["Kept", "Person"]);
            expect(handedOn.artworkFor("Kept")).toContain("#123456");
            expect(handedOn.artworkFor("Person")).toContain(NEW_FILL);
            port.dispose(candidate);
        });

        it("promotes a candidate in one step and returns the session that was active", () => {
            const port = begin();
            const previous = port.active();
            const candidate = port.createCandidate();
            const importer = port.importer(candidate);
            importer.materialize(importer.prepare(story()));

            expect(port.promote(candidate)).toBe(previous);
            expect(port.active()).toBe(candidate);
            expect(idsShownBy(port, port.active())).toHaveLength(3);
            port.dispose(previous);
        });

        const showStory = (port: typeof underTest.port) => {
            const previous = port.active();
            const candidate = port.createCandidate();
            const importer = port.importer(candidate);
            importer.materialize(importer.prepare(story()));
            port.promote(candidate);
            port.dispose(previous);
            return candidate;
        };

        describe("a story applied in place (ADR ARC-8)", () => {
            it("clears the live session, which then shows nothing and draws a story prepared again", () => {
                const port = begin();
                const live = showStory(port);

                port.clear(live);

                expect(idsShownBy(port, live)).toEqual([]);
                const importer = port.importer(live);
                importer.materialize(importer.prepare(story()));
                expect(port.active()).toBe(live);
                expect(idsShownBy(port, live)).toEqual([
                    "activity_writes",
                    "actor_alice",
                    "work_invoice",
                ]);
            });

            it("keeps the view of the session it clears", () => {
                const port = begin();
                const live = showStory(port);
                const view = { x: 50, y: 40, width: 400, height: 300 };
                port.viewport(live).set(view);

                port.clear(live);

                expect(port.viewport(live).get()).toEqual(view);
            });

            it("retires the open color-picker request of the session it clears, which drawing again does not bring back", () => {
                const port = begin();
                const live = showStory(port);
                underTest.openColorPickerRequest(live);
                expect(underTest.hasOpenColorPickerRequest(live)).toBe(true);

                port.clear(live);
                const importer = port.importer(live);
                importer.materialize(importer.prepare(story()));

                expect(underTest.hasOpenColorPickerRequest(live)).toBe(false);
            });

            it("cancels nothing in a session where no gesture is held", () => {
                const port = begin();
                const live = showStory(port);

                port.gesture(live).cancelHeld();

                expect(idsShownBy(port, live)).toHaveLength(3);
            });

            it("announces the renewal of the live session to what follows it, which keeps the same session", () => {
                const port = begin();
                const live = showStory(port);
                port.clear(live);
                const importer = port.importer(live);
                importer.materialize(importer.prepare(story()));

                port.renew(live);

                expect(underTest.renewalsHeard()).toEqual([live]);
                expect(port.active()).toBe(live);
            });

            it("draws one prepared story into two sessions and leaves it, and the document it was prepared from, as they were", () => {
                const port = begin();
                const document = withDanglingActivity(story());
                const untouchedDocument = structuredClone(document);
                const prepared = port.importer(port.active()).prepare(document);
                const untouchedStory = structuredClone(prepared);
                const candidate = port.createCandidate();

                port.importer(candidate).materialize(prepared);
                port.importer(port.active()).materialize(prepared);

                expect(document).toEqual(untouchedDocument);
                expect(prepared).toEqual(untouchedStory);
                expect(idsShownBy(port, port.active())).toEqual([
                    "activity_writes",
                    "actor_alice",
                    "work_invoice",
                ]);
                expect(idsShownBy(port, candidate)).toEqual(
                    idsShownBy(port, port.active()),
                );
                expect(
                    prepared.removedConnections.map((removed) => removed.id),
                ).toEqual(["activity_dangling"]);
                port.dispose(candidate);
            });

            it("reads the version a story was imported with, while its export writes the current one", () => {
                const port = begin();
                const live = port.active();
                const importer = port.importer(live);

                importer.materialize(importer.prepare(storyOfVersion("3.0.0")));

                expect(port.storyState(live).read()).toEqual({
                    importedVersion: "3.0.0",
                });
                expect(
                    port.exporter(live).createDocument().domainStory.version,
                ).toBe("4.0.0");
            });

            it("restores the imported version of a story drawn again from its export", () => {
                const port = begin();
                const live = showStory(port);
                const snapshot = port.exporter(live).createDocument();
                port.clear(live);
                const importer = port.importer(live);
                importer.materialize(importer.prepare(snapshot));

                port.storyState(live).restore({ importedVersion: "3.0.0" });

                expect(port.storyState(live).read()).toEqual({
                    importedVersion: "3.0.0",
                });
            });

            it("runs no command in a session at rest", () => {
                const port = begin();
                const live = showStory(port);

                expect(port.commandStack(live).isRunning()).toBe(false);
            });

            it("renews only the active session", () => {
                const port = begin();
                const candidate = port.createCandidate();

                expect(() => port.renew(candidate)).toThrow();

                expect(underTest.renewalsHeard()).toEqual([]);
                port.dispose(candidate);
            });
        });

        describe("the interaction open in a session (ADR EDT-7)", () => {
            it("is none in a session where nothing was opened", () => {
                const port = begin();
                const live = showStory(port);

                expect(port.interaction(live).suspend()).toBeUndefined();
            });

            it.each<SuspendedInteraction>([
                {
                    interaction: "labelEditor",
                    elementId: "actor_alice",
                    text: "Alice at noon",
                    openedWith: { text: "Alice" },
                    selection: { anchor: 5, focus: 5 },
                },
                {
                    interaction: "activityPopup",
                    elementId: "activity_writes",
                    label: "signs",
                    sequenceNumber: 3,
                    allowsParallelActivities: true,
                    openedWith: {
                        label: "writes",
                        sequenceNumber: 1,
                        allowsParallelActivities: false,
                    },
                    focus: {
                        field: "label",
                        selection: { anchor: 5, focus: 2 },
                    },
                },
            ])(
                "reopens a suspended $interaction on the element with the same id, and suspends it again with its input, once",
                (suspended) => {
                    const port = begin();
                    const live = showStory(port);
                    const interaction = port.interaction(live);

                    interaction.resume(suspended);

                    expect(interaction.suspend()).toEqual(suspended);
                    expect(interaction.suspend()).toBeUndefined();
                },
            );

            it.each<{
                suspended: SuspendedInteraction;
                reopened: SuspendedInteraction;
            }>([
                {
                    suspended: {
                        interaction: "labelEditor",
                        elementId: "actor_alice",
                        text: "Al",
                        openedWith: { text: "Al" },
                        selection: { anchor: 1, focus: 2 },
                    },
                    reopened: {
                        interaction: "labelEditor",
                        elementId: "actor_alice",
                        text: "Alice",
                        openedWith: { text: "Alice" },
                        selection: { anchor: 1, focus: 2 },
                    },
                },
                {
                    suspended: {
                        interaction: "activityPopup",
                        elementId: "activity_writes",
                        label: "signs",
                        sequenceNumber: 2,
                        allowsParallelActivities: false,
                        openedWith: {
                            label: "draws",
                            sequenceNumber: 2,
                            allowsParallelActivities: false,
                        },
                        focus: {
                            field: "sequenceNumber",
                            selection: undefined,
                        },
                    },
                    reopened: {
                        interaction: "activityPopup",
                        elementId: "activity_writes",
                        label: "signs",
                        sequenceNumber: 1,
                        allowsParallelActivities: false,
                        openedWith: {
                            label: "draws",
                            sequenceNumber: 1,
                            allowsParallelActivities: false,
                        },
                        focus: {
                            field: "sequenceNumber",
                            selection: undefined,
                        },
                    },
                },
            ])(
                "reopens a $suspended.interaction with the element's current values where the user changed nothing",
                ({ suspended, reopened }) => {
                    const port = begin();
                    const live = showStory(port);
                    const interaction = port.interaction(live);

                    interaction.resume(suspended);

                    expect(interaction.suspend()).toEqual(reopened);
                },
            );

            it.each<SuspendedInteraction>([
                {
                    interaction: "labelEditor",
                    elementId: "actor_bob",
                    text: "Bob",
                    openedWith: { text: "" },
                    selection: undefined,
                },
                {
                    interaction: "labelEditor",
                    elementId: "activity_writes",
                    text: "signs",
                    openedWith: { text: "writes" },
                    selection: undefined,
                },
                {
                    interaction: "activityPopup",
                    elementId: "actor_alice",
                    label: "signs",
                    sequenceNumber: 1,
                    allowsParallelActivities: false,
                    openedWith: {
                        label: "",
                        sequenceNumber: 1,
                        allowsParallelActivities: false,
                    },
                    focus: undefined,
                },
            ])(
                "reopens nothing on $elementId, which does not take a $interaction",
                (suspended) => {
                    const port = begin();
                    const live = showStory(port);
                    const interaction = port.interaction(live);

                    interaction.resume(suspended);

                    expect(interaction.suspend()).toBeUndefined();
                },
            );
        });
    });
}
