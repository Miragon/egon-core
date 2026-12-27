import { afterEach, describe, expect, it } from "vitest";

import type {
    EditorSessionPort,
    ImportOutcome,
    PreparedStory,
    SessionPurpose,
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
     * Every announcement that reached what follows the live session, in
     * order: the way a case observes `announce` from outside the port.
     */
    readonly changesHeard: () => readonly SessionChangeHeard<Session>[];
    /**
     * What an extension module of the session heard of imports, in order:
     * `"started"`, or how the import ended.
     */
    readonly importsHeard: (session: Session) => readonly ImportHeard[];
    /** What an extension module of the session reads as its purpose. */
    readonly purposeOf: (session: Session) => SessionPurpose;
    /**
     * How often an extension module of the session heard that its session is
     * live since the session's promotion.
     */
    readonly toldItIsLive: (session: Session) => number;
    /**
     * Opens a color-picker request for the actor `actor_alice` of a session
     * that shows the contract's story, as the user does from the context pad.
     */
    readonly openColorPickerRequest: (session: Session) => void;
    /** Whether a color-picker request is open in the session. */
    readonly hasOpenColorPickerRequest: (session: Session) => boolean;
    /**
     * How many sessions beside the active one are not destroyed: the way a
     * case sees that a failed drawing left no session behind.
     */
    readonly sessionsBesideActive: () => number;
    /**
     * Lets the user drag the actor `actor_alice` of a session that shows the
     * contract's story past the drag threshold, and hold it there.
     */
    readonly holdGesture: (session: Session) => void;
    /** Whether the user holds a gesture in the session. */
    readonly holdsGesture: (session: Session) => boolean;
    /** Runs `during` inside a command of the session, as its listeners do. */
    readonly whileCommandRuns: (session: Session, during: () => void) => void;
    /** Makes the next run of one step of holding the session still throw. */
    readonly failNextHoldStep: (
        session: Session,
        step: HoldStillStep,
        failure: Error,
    ) => void;
    readonly cleanup: () => void;
}

/**
 * What an announcement told what follows the live session: the session it
 * followed until then, and the one it follows now.
 */
export interface SessionChangeHeard<Session> {
    readonly previous: Session;
    readonly current: Session;
}

/** The start of an import, or what its end told. */
export type ImportHeard = "started" | ImportOutcome;

/** The steps of holding a session still, each of which can throw (ADR ARC-8). */
export type HoldStillStep =
    "cancelGesture" | "suspendInteraction" | "readCommandStack";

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

        /** A new session that shows the document, drawn with the host's registrations. */
        const drawNew = (
            port: typeof underTest.port,
            document: DomainStoryDocument,
            hostRegistrations = HostIconRegistrations.none(),
        ) =>
            port.drawInNewSession({
                purpose: "rehearsal",
                story: port.importer(port.active()).prepare(document),
                hostRegistrations,
            });

        /** Holds the session still and draws the document into it in place. */
        const drawHere = (
            port: typeof underTest.port,
            session: Session,
            document: DomainStoryDocument,
            hostRegistrations = HostIconRegistrations.none(),
        ) => {
            const { still } = port.holdStill(session);
            expect(still).toBeDefined();
            port.drawInPlace(still!, {
                story: port.importer(session).prepare(document),
                hostRegistrations,
            });
        };

        it("repairs an icon name written with a space to the hyphenated icon name the host registered (ADR ICO-7)", () => {
            const port = begin();
            const registrations = registrationsOf({
                "Credit-Card": artwork(NEW_FILL),
            });
            drawHere(
                port,
                port.active(),
                aStory().toDocument({}),
                registrations,
            );

            const session = drawNew(
                port,
                aStory()
                    .actor("actor_payer", { icon: "Credit Card" })
                    .toDocument({}),
                registrations,
            );

            const [payer] = port.exporter(session).createDocument().domainStory
                .businessObjects as { type: string }[];
            expect(payer!.type).toBe("domainStory:actorCredit-Card");
            port.dispose(session);
        });

        it("draws a prepared story into a new session beside the active one, which then exports it", () => {
            const port = begin();
            const active = port.active();

            const session = drawNew(port, story());

            expect(session).not.toBe(active);
            expect(port.active()).toBe(active);
            expect(idsShownBy(port, session)).toEqual([
                "activity_writes",
                "actor_alice",
                "work_invoice",
            ]);
            expect(
                port.exporter(session).createDocument().domainStory.title,
            ).toBe("contract");
            expect(idsShownBy(port, active)).toEqual([]);
            port.dispose(session);
        });

        it("exports the scope and the unknown fields of the story it drew, with the elements in id order (ADR DOC-4)", () => {
            const port = begin();
            const document = story();

            const candidate = drawNew(port, {
                ...document,
                "x-vendor-envelope": "kept",
                domainStory: {
                    ...document.domainStory,
                    scope: { pointInTime: PointInTime.TO_BE },
                    "x-vendor-story": ["kept", 1],
                },
            } as DomainStoryDocument);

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

        it("shows the view it is given, and still shows it once the session is promoted", () => {
            const port = begin();
            const view = { x: 50, y: 40, width: 400, height: 300 };

            const session = port.drawInNewSession({
                purpose: "rehearsal",
                story: port.importer(port.active()).prepare(story()),
                hostRegistrations: HostIconRegistrations.none(),
                viewport: view,
            });

            expect(port.handOn(session).viewport).toEqual(view);
            port.dispose(port.promote(session));
            expect(port.handOn(port.active()).viewport).toEqual(view);
        });

        it("leaves a session given no view the view a new session starts with", () => {
            const port = begin();
            const prepared = port.importer(port.active()).prepare(story());
            const hostRegistrations = HostIconRegistrations.none();
            const first = port.drawInNewSession({
                purpose: "rehearsal",
                story: prepared,
                hostRegistrations,
            });
            const own = port.handOn(first).viewport;
            const shown = port.drawInNewSession({
                purpose: "rehearsal",
                story: prepared,
                hostRegistrations,
                viewport: { x: 50, y: 40, width: 400, height: 300 },
            });

            const second = port.drawInNewSession({
                purpose: "rehearsal",
                story: prepared,
                hostRegistrations,
            });

            expect(own).toBeDefined();
            expect(port.handOn(second).viewport).toEqual(own);
            [first, shown, second].forEach((session) => port.dispose(session));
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
            "rejects a viewport with %s with a TypeError, leaves no session behind and keeps the active one as it was",
            (_case, degenerate) => {
                const port = begin();
                const active = port.active();
                const prepared = port.importer(active).prepare(story());
                const before = underTest.sessionsBesideActive();

                expect(() =>
                    port.drawInNewSession({
                        purpose: "rehearsal",
                        story: prepared,
                        hostRegistrations: HostIconRegistrations.none(),
                        viewport: degenerate,
                    }),
                ).toThrow(
                    new TypeError(
                        "A viewport is { x, y, width, height } with finite numbers and a positive width and height",
                    ),
                );

                expect(underTest.sessionsBesideActive()).toBe(before);
                expect(port.active()).toBe(active);
                expect(idsShownBy(port, active)).toEqual([]);
            },
        );

        it("draws the document's artwork over the host's artwork of the same name, but hands on only the host's (ADR ICO-7)", () => {
            const port = begin();

            const session = drawNew(
                port,
                story(artwork(NEW_FILL)),
                registrationsOf({ Person: artwork(OLD_FILL) }),
            );

            const exported = port.exporter(session).createDocument();
            expect(exported.iconSet.actors["Person"]).toContain(NEW_FILL);
            const handedOn = port.handOn(session).hostRegistrations;
            expect(handedOn.artworkFor("Person")).toContain(OLD_FILL);
            expect(handedOn.artworkFor("Document")).toBeUndefined();
            port.dispose(session);
        });

        it("exports every used icon that is not in the icon set, with the artwork the host registered, after the icon set's own icons (ADR ICO-4)", () => {
            const port = begin();

            const session = drawNew(
                port,
                aStory()
                    .actor("actor_alice", { icon: "Person" })
                    .actor("actor_bot", { icon: "Robot" })
                    .workObject("work_coin", { icon: "Coin" })
                    .toDocument({
                        name: "contract",
                        actors: { Person: artwork(NEW_FILL) },
                        workObjects: { Document: artwork("#0000aa") },
                    }),
                registrationsOf({
                    Robot: artwork("#00aaaa"),
                    Coin: artwork("#aaaa00"),
                    Unused: artwork("#aa00aa"),
                }),
            );

            const { iconSet } = port.exporter(session).createDocument();
            expect(iconSet.name).toBe("contract");
            expect(Object.keys(iconSet.actors)).toEqual(["Person", "Robot"]);
            expect(iconSet.actors["Robot"]).toContain("#00aaaa");
            expect(Object.keys(iconSet.workObjects)).toEqual([
                "Document",
                "Coin",
            ]);
            expect(iconSet.workObjects["Coin"]).toContain("#aaaa00");
            port.dispose(session);
        });

        it("restores the host's registrations before it draws, so a story document without an icon set gets the icon set the host chose last (ADR ICO-7)", () => {
            const port = begin();
            const withoutIconSet = {
                domainStory: story().domainStory,
            } as DomainStoryDocument;

            const session = drawNew(
                port,
                withoutIconSet,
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

            const exported = port.exporter(session).createDocument();
            expect(exported.iconSet.name).toBe("host icons");
            expect(Object.keys(exported.iconSet.actors)).toEqual(["Person"]);
            expect(exported.iconSet.actors["Person"]).toContain(OLD_FILL);
            expect(Object.keys(exported.iconSet.workObjects)).toEqual([
                "Document",
            ]);
            port.dispose(session);
        });

        it("draws in place with the host's registrations, which the session hands on", () => {
            const port = begin();
            const live = port.active();

            drawHere(
                port,
                live,
                story(),
                registrationsOf({
                    Kept: artwork("#123456"),
                    Person: artwork(OLD_FILL),
                }),
            );

            const handedOn = port.handOn(live).hostRegistrations;
            expect(handedOn.artwork().keysArray()).toEqual(["Kept", "Person"]);
            expect(handedOn.artworkFor("Kept")).toContain("#123456");
            expect(handedOn.artworkFor("Person")).toContain(OLD_FILL);
        });

        it("hands on only the host's registrations and the view it shows, from which a new session is drawn alike (ADR ICO-7)", () => {
            const port = begin();
            const view = { x: 50, y: 40, width: 400, height: 300 };
            const prepared = port
                .importer(port.active())
                .prepare(story(artwork(NEW_FILL)));
            const session = port.drawInNewSession({
                purpose: "rehearsal",
                story: prepared,
                hostRegistrations: registrationsOf({
                    Person: artwork(OLD_FILL),
                }),
                viewport: view,
            });

            const handedOn = port.handOn(session);

            expect(handedOn.viewport).toEqual(view);
            expect(handedOn.hostRegistrations.artwork().keysArray()).toEqual([
                "Person",
            ]);
            expect(handedOn.hostRegistrations.artworkFor("Person")).toContain(
                OLD_FILL,
            );
            const next = port.drawInNewSession({
                purpose: "rehearsal",
                story: prepared,
                ...handedOn,
            });
            expect(port.handOn(next).viewport).toEqual(view);
            expect(
                port.handOn(next).hostRegistrations.artworkFor("Person"),
            ).toContain(OLD_FILL);
            [session, next].forEach((drawn) => port.dispose(drawn));
        });

        it("takes what drawing its story again needs: its export, only the host's registrations, its view and the version it was imported with (ADR ARC-8)", () => {
            const port = begin();
            const view = { x: 50, y: 40, width: 400, height: 300 };
            const live = showStory(port, view);
            drawHere(
                port,
                live,
                storyOfVersion("3.0.0"),
                registrationsOf({
                    Kept: artwork("#123456"),
                    Person: artwork(OLD_FILL),
                }),
            );

            const snapshot = port.snapshot(live);

            expect(snapshot.document).toEqual(
                port.exporter(live).createDocument(),
            );
            expect(snapshot.document.iconSet.actors["Person"]).toContain(
                NEW_FILL,
            );
            expect(snapshot.hostRegistrations.artwork().keysArray()).toEqual([
                "Kept",
                "Person",
            ]);
            expect(snapshot.hostRegistrations.artworkFor("Person")).toContain(
                OLD_FILL,
            );
            expect(snapshot.viewport).toEqual(view);
            expect(snapshot.state).toEqual({ importedVersion: "3.0.0" });
        });

        it("promotes a new session in one step and returns the session that was active", () => {
            const port = begin();
            const previous = port.active();
            const session = drawNew(port, story());

            expect(port.promote(session)).toBe(previous);
            expect(port.active()).toBe(session);
            expect(idsShownBy(port, port.active())).toHaveLength(3);
            port.dispose(previous);
        });

        const showStory = (
            port: typeof underTest.port,
            viewport?: { x: number; y: number; width: number; height: number },
        ) => {
            const previous = port.active();
            const session = port.drawInNewSession({
                purpose: "rehearsal",
                story: port.importer(previous).prepare(story()),
                hostRegistrations: HostIconRegistrations.none(),
                ...(viewport ? { viewport } : {}),
            });
            port.promote(session);
            port.dispose(previous);
            return session;
        };

        describe("a story applied in place (ADR ARC-8)", () => {
            /** The live session holds still, as only the import holds it. */
            const stillOf = (port: typeof underTest.port, session: Session) => {
                const { still } = port.holdStill(session);
                expect(still).toBeDefined();
                return still!;
            };

            it("draws a story into the live session in place, which then shows only that story", () => {
                const port = begin();
                const live = showStory(port);

                port.drawInPlace(stillOf(port, live), {
                    story: port
                        .importer(live)
                        .prepare(aStory().actor("actor_bob").toDocument({})),
                    hostRegistrations: HostIconRegistrations.none(),
                });

                expect(port.active()).toBe(live);
                expect(idsShownBy(port, live)).toEqual(["actor_bob"]);
            });

            it("keeps the view of the session it draws into when given none", () => {
                const port = begin();
                const view = { x: 50, y: 40, width: 400, height: 300 };
                const live = showStory(port, view);

                drawHere(port, live, story());

                expect(port.handOn(live).viewport).toEqual(view);
            });

            it("shows the view it is given", () => {
                const port = begin();
                const live = showStory(port);
                const view = { x: 50, y: 40, width: 400, height: 300 };

                port.drawInPlace(stillOf(port, live), {
                    story: port.importer(live).prepare(story()),
                    hostRegistrations: HostIconRegistrations.none(),
                    viewport: view,
                });

                expect(port.handOn(live).viewport).toEqual(view);
            });

            it("retires the open color-picker request of the session it draws into, and does not bring it back", () => {
                const port = begin();
                const live = showStory(port);
                underTest.openColorPickerRequest(live);
                expect(underTest.hasOpenColorPickerRequest(live)).toBe(true);

                drawHere(port, live, story());

                expect(underTest.hasOpenColorPickerRequest(live)).toBe(false);
            });

            it("restores the host's registrations before it draws, so the artwork the story shown before brought is gone and a story document without an icon set gets the icon set the host chose last (ADR ICO-7)", () => {
                const port = begin();
                const live = showStory(port);
                const withoutIconSet = {
                    domainStory: story().domainStory,
                } as DomainStoryDocument;

                drawHere(
                    port,
                    live,
                    withoutIconSet,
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

                const exported = port.exporter(live).createDocument();
                expect(exported.iconSet.name).toBe("host icons");
                expect(exported.iconSet.actors["Person"]).toContain(OLD_FILL);
                expect(exported.iconSet.actors["Person"]).not.toContain(
                    NEW_FILL,
                );
            });

            it("draws a story prepared once into the same session again", () => {
                const port = begin();
                const live = showStory(port);
                const still = stillOf(port, live);
                const drawing = {
                    story: port.importer(live).prepare(story()),
                    hostRegistrations: HostIconRegistrations.none(),
                };

                port.drawInPlace(still, drawing);
                port.drawInPlace(still, drawing);

                expect(idsShownBy(port, live)).toEqual([
                    "activity_writes",
                    "actor_alice",
                    "work_invoice",
                ]);
            });

            it("draws again in place after a drawing that failed, which it rejects with a TypeError for a degenerate viewport", () => {
                const port = begin();
                const live = showStory(port);
                const still = stillOf(port, live);
                const prepared = port.importer(live).prepare(story());

                expect(() =>
                    port.drawInPlace(still, {
                        story: port
                            .importer(live)
                            .prepare(
                                aStory().actor("actor_bob").toDocument({}),
                            ),
                        hostRegistrations: HostIconRegistrations.none(),
                        viewport: { x: 0, y: 0, width: 0, height: 300 },
                    }),
                ).toThrow(TypeError);
                port.drawInPlace(still, {
                    story: prepared,
                    hostRegistrations: HostIconRegistrations.none(),
                });

                expect(port.active()).toBe(live);
                expect(idsShownBy(port, live)).toEqual([
                    "activity_writes",
                    "actor_alice",
                    "work_invoice",
                ]);
            });

            it("announces a session drawn again in place as both the session followed before and the current one, which stays active", () => {
                const port = begin();
                const live = port.active();
                drawHere(port, live, story());

                port.announce(live);

                expect(underTest.changesHeard()).toEqual([
                    { previous: live, current: live },
                ]);
                expect(port.active()).toBe(live);
            });

            it("draws one prepared story into a new session and in place, and leaves it, and the document it was prepared from, as they were", () => {
                const port = begin();
                const document = withDanglingActivity(story());
                const untouchedDocument = structuredClone(document);
                const prepared = port.importer(port.active()).prepare(document);
                const untouchedStory = structuredClone(prepared);

                const candidate = port.drawInNewSession({
                    purpose: "rehearsal",
                    story: prepared,
                    hostRegistrations: HostIconRegistrations.none(),
                });
                port.drawInPlace(stillOf(port, port.active()), {
                    story: prepared,
                    hostRegistrations: HostIconRegistrations.none(),
                });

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

                drawHere(port, live, storyOfVersion("3.0.0"));

                expect(port.snapshot(live).state).toEqual({
                    importedVersion: "3.0.0",
                });
                expect(
                    port.exporter(live).createDocument().domainStory.version,
                ).toBe("4.0.0");
            });

            it("restores the imported version of a story drawn again from its export", () => {
                const port = begin();
                const live = showStory(port);
                drawHere(port, live, port.exporter(live).createDocument());

                port.storyState(live).restore({ importedVersion: "3.0.0" });

                expect(port.snapshot(live).state).toEqual({
                    importedVersion: "3.0.0",
                });
            });
        });

        describe("the lifecycle of a session (ADR ARC-6)", () => {
            it("promotes neither the active session nor one promoted before, live or not", () => {
                const port = begin();
                const first = port.active();
                expect(() => port.promote(first)).toThrow(/can be promoted/);
                const promoted = drawNew(port, story());
                port.promote(promoted);
                expect(() => port.promote(promoted)).toThrow(/can be promoted/);
                const live = drawNew(port, story());
                port.promote(live);

                expect(() => port.promote(promoted)).toThrow(/can be promoted/);

                expect(port.active()).toBe(live);
                expect(idsShownBy(port, live)).toHaveLength(3);
                port.dispose(first);
                port.dispose(promoted);
            });

            it("promotes no disposed session, and keeps the active one", () => {
                const port = begin();
                const live = port.active();
                const candidate = drawNew(port, story());
                port.dispose(candidate);

                expect(() => port.promote(candidate)).toThrow(
                    /can be promoted/,
                );

                expect(port.active()).toBe(live);
                expect(underTest.sessionsBesideActive()).toBe(0);
            });

            it("disposes no active session, which keeps showing its story", () => {
                const port = begin();
                const live = showStory(port);

                expect(() => port.dispose(live)).toThrow(/cannot be disposed/);

                expect(port.active()).toBe(live);
                expect(idsShownBy(port, live)).toHaveLength(3);
            });

            it("disposes a session only once", () => {
                const port = begin();
                const candidate = drawNew(port, story());
                port.dispose(candidate);

                expect(() => port.dispose(candidate)).toThrow(
                    /already disposed/,
                );
            });

            it("refuses to draw into a disposed session in place, to resume an interaction in it or to restore its story state", () => {
                const port = begin();
                const candidate = drawNew(port, story());
                const { still } = port.holdStill(candidate);
                expect(still).toBeDefined();
                port.dispose(candidate);

                expect(() =>
                    port.drawInPlace(still!, {
                        story: port.importer(port.active()).prepare(story()),
                        hostRegistrations: HostIconRegistrations.none(),
                    }),
                ).toThrow(/is disposed/);
                expect(() =>
                    port.interaction(candidate).resume({
                        interaction: "labelEditor",
                        elementId: "actor_alice",
                        text: "Alice at noon",
                        openedWith: { text: "Alice" },
                        selection: { anchor: 5, focus: 5 },
                    }),
                ).toThrow(/is disposed/);
                expect(() =>
                    port.storyState(candidate).restore({
                        importedVersion: "3.0.0",
                    }),
                ).toThrow(/is disposed/);
            });

            it("announces a promoted session together with the session it replaced", () => {
                const port = begin();
                const first = port.active();
                const candidate = drawNew(port, story());
                port.promote(candidate);

                port.announce(candidate);
                port.dispose(first);

                expect(underTest.changesHeard()).toEqual([
                    { previous: first, current: candidate },
                ]);
            });

            it("gives a new session the purpose it is drawn for, and the session a promotion makes active the purpose live", () => {
                const port = begin();
                const prepared = port.importer(port.active()).prepare(story());
                const hostRegistrations = HostIconRegistrations.none();
                const rehearsal = port.drawInNewSession({
                    purpose: "rehearsal",
                    story: prepared,
                    hostRegistrations,
                });
                const visualExport = port.drawInNewSession({
                    purpose: "visualExport",
                    story: prepared,
                    hostRegistrations,
                });

                expect(underTest.purposeOf(port.active())).toBe("live");
                expect(underTest.purposeOf(rehearsal)).toBe("rehearsal");
                expect(underTest.purposeOf(visualExport)).toBe("visualExport");

                port.dispose(visualExport);
                port.dispose(port.promote(rehearsal));
                expect(underTest.purposeOf(rehearsal)).toBe("live");
            });

            it("tells a promoted session once that it is live, at the first announcement after its promotion, and never a session drawn again in place", () => {
                const port = begin();
                const first = port.active();
                port.announce(first);
                const candidate = drawNew(port, story());
                port.promote(candidate);
                const toldAtThePromotion = underTest.toldItIsLive(candidate);

                port.announce(candidate);
                port.announce(candidate);

                expect(toldAtThePromotion).toBe(0);
                expect(underTest.toldItIsLive(candidate)).toBe(1);
                expect(underTest.toldItIsLive(first)).toBe(0);
                port.dispose(first);
            });

            it("announces only the active session, never one beside it or one disposed", () => {
                const port = begin();
                const candidate = drawNew(port, story());

                expect(() => port.announce(candidate)).toThrow();
                port.dispose(candidate);
                expect(() => port.announce(candidate)).toThrow();

                expect(underTest.changesHeard()).toEqual([]);
            });
        });

        describe("the start and the end of an import (ADR ARC-10)", () => {
            it("reach the extension modules of the session they are told to, with the warnings or the error", () => {
                const port = begin();
                const live = port.active();
                const beside = drawNew(port, story());
                const failure = new Error("rejected");
                const told = port.notifications(live);

                told.importStarted();
                told.importDone({ warnings: ["Migrated"] });
                told.importStarted();
                told.importDone({ error: failure, warnings: [] });

                expect(underTest.importsHeard(live)).toEqual([
                    "started",
                    { warnings: ["Migrated"] },
                    "started",
                    { error: failure, warnings: [] },
                ]);
                expect(underTest.importsHeard(beside)).toEqual([]);
                port.dispose(beside);
            });

            it("reach no disposed session, and do not fail there", () => {
                const port = begin();
                const session = drawNew(port, story());
                port.dispose(session);

                port.notifications(session).importStarted();
                port.notifications(session).importDone({ warnings: [] });

                expect(underTest.importsHeard(session)).toEqual([]);
            });
        });

        describe("the interaction open in a session (ADR EDT-7)", () => {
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
                "reopens a suspended $interaction on the element with the same id, which holding the session still suspends again with its input, once",
                (suspended) => {
                    const port = begin();
                    const live = showStory(port);

                    port.interaction(live).resume(suspended);

                    expect(port.holdStill(live).suspended).toEqual(suspended);
                    expect(port.holdStill(live).suspended).toBeUndefined();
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

                    port.interaction(live).resume(suspended);

                    expect(port.holdStill(live).suspended).toEqual(reopened);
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

                    port.interaction(live).resume(suspended);

                    expect(port.holdStill(live).suspended).toBeUndefined();
                },
            );
        });

        describe("holding a session still (ADR ARC-8, ADR EDT-7)", () => {
            const LABEL_EDITOR: SuspendedInteraction = {
                interaction: "labelEditor",
                elementId: "actor_alice",
                text: "Alice at noon",
                openedWith: { text: "Alice" },
                selection: { anchor: 5, focus: 5 },
            };

            /**
             * The live session shows the story, the user holds a gesture and
             * has the label editor open on the actor they drag.
             */
            const busySession = (port: typeof underTest.port) => {
                const live = showStory(port);
                underTest.holdGesture(live);
                port.interaction(live).resume(LABEL_EDITOR);
                return live;
            };

            const labelOfAlice = (
                port: typeof underTest.port,
                session: Session,
            ) =>
                (
                    port
                        .exporter(session)
                        .createDocument()
                        .domainStory.businessObjects.find(
                            (record) =>
                                (record as { id: string }).id === "actor_alice",
                        ) as { name?: string }
                ).name;

            it("hands out a session at rest as still, with nothing suspended and no failure", () => {
                const port = begin();
                const live = showStory(port);

                const { still, suspended, failures } = port.holdStill(live);

                expect(still?.session).toBe(live);
                expect(suspended).toBeUndefined();
                expect(failures).toEqual([]);
            });

            it("cancels the held gesture and suspends the open interaction without committing it, and hands out the session as still", () => {
                const port = begin();
                const live = busySession(port);
                expect(underTest.holdsGesture(live)).toBe(true);

                const { still, suspended, failures } = port.holdStill(live);

                expect(underTest.holdsGesture(live)).toBe(false);
                expect(suspended).toEqual(LABEL_EDITOR);
                expect(labelOfAlice(port, live)).toBe("Alice");
                expect(still?.session).toBe(live);
                expect(failures).toEqual([]);
            });

            it("cancels the gesture and suspends the interaction while a command runs, but hands out no still session and reports nothing", () => {
                const port = begin();
                const live = busySession(port);
                let stillness: ReturnType<typeof port.holdStill> | undefined;

                underTest.whileCommandRuns(live, () => {
                    stillness = port.holdStill(live);
                });

                expect(stillness?.still).toBeUndefined();
                expect(stillness?.suspended).toEqual(LABEL_EDITOR);
                expect(stillness?.failures).toEqual([]);
                expect(underTest.holdsGesture(live)).toBe(false);
            });

            it.each<{
                step: HoldStillStep;
                suspends: boolean;
                cancels: boolean;
            }>([
                { step: "cancelGesture", suspends: true, cancels: false },
                { step: "suspendInteraction", suspends: false, cancels: true },
                { step: "readCommandStack", suspends: true, cancels: true },
            ])(
                "hands back a failure at $step instead of throwing it, still takes the other steps, and hands out no still session",
                ({ step, suspends, cancels }) => {
                    const port = begin();
                    const live = busySession(port);
                    const failure = new Error(`injected failure at ${step}`);
                    underTest.failNextHoldStep(live, step, failure);

                    const { still, suspended, failures } = port.holdStill(live);

                    expect(failures).toEqual([failure]);
                    expect(still).toBeUndefined();
                    expect(suspended).toEqual(
                        suspends ? LABEL_EDITOR : undefined,
                    );
                    expect(underTest.holdsGesture(live)).toBe(!cancels);
                },
            );
        });
    });
}
