import {
    Viewport,
    type ViewportData,
} from "../../modeler/domain/model/Viewport";
import type {
    EditorSessionPort,
    HandedOn,
    ImportOutcome,
    NewSessionDrawing,
    SessionColorPicker,
    SessionDrawing,
    SessionExporter,
    SessionImporter,
    SessionInteraction,
    SessionNotifications,
    SessionPurpose,
    SessionSnapshot,
    SessionStoryState,
    StillSession,
    Stillness,
    SuspendedInteraction,
} from "../../modeler/domain/ports/EditorSessionPort";
import { IconCatalog } from "../../iconSet/domain/IconCatalog";
import {
    EMPTY_STORY_ICON_SET,
    storyIconSetForExport,
} from "../../iconSet/domain/storyIconSet";
import { reopenInput } from "../../modeler/domain/model/InteractionInput";
import { Dictionary } from "../../story/domain/dictionary";
import { compareElementIds } from "../../story/domain/elementId";
import { ElementType, iconNameOf } from "../../story/domain/elementTypes";
import type {
    IconSet,
    IconSetExportConfiguration,
} from "../../story/domain/iconSet";
import type { DomainStoryDocument } from "../../story/domain/DomainStoryDocument";
import type { UsedIconList } from "../../story/domain/UsedIconList";
import {
    createStoryDocument,
    WRITTEN_EGN_VERSION,
} from "../../story/domain/storyDocument";
import {
    prepareStoryDocument,
    type PreparedStoryDocument,
} from "../../story/domain/storyDocumentPreparation";
import type {
    HoldStillStep,
    SessionChangeHeard,
} from "./editorSessionPortContract";
import { InjectedFailures } from "./Subscriptions";

/** The view a session starts with, before it shows a story. */
export const INITIAL_SESSION_VIEWPORT: ViewportData = {
    x: 0,
    y: 0,
    width: 1000,
    height: 800,
};

/** What a session published, in order, as the port's notifications name it. */
export type FakeSessionNotification =
    | { readonly name: "importStarted" }
    | { readonly name: "importDone"; readonly outcome: ImportOutcome }
    | { readonly name: "iconSetChanged" }
    | { readonly name: "importCommitted" }
    | {
          readonly name: "importRepaired";
          readonly removedConnectionIds: readonly string[];
      };

/**
 * Every operation of the port a spec can make fail, once, and the steps of
 * holding a session still, whose failures it hands back (ADR ARC-8).
 */
export type FakeSessionStep =
    | "drawInNewSession"
    | "drawInPlace"
    | "promote"
    | "dispose"
    | "announce"
    | "handOn"
    | "snapshot"
    | "prepare"
    | "createDocument"
    | "importStarted"
    | "importDone"
    | "iconSetChanged"
    | "importCommitted"
    | "importRepaired"
    | "cancelColorPicker"
    | "resumeInteraction"
    | "restoreStoryState"
    | HoldStillStep;

interface StoryRecord {
    readonly id?: unknown;
    readonly type?: unknown;
    readonly source?: unknown;
    readonly target?: unknown;
    readonly name?: string;
    readonly number?: number | null;
    readonly multipleNumberAllowed?: boolean;
}

/** One editor session of the fake: a story, a catalog, a view, nothing drawn. */
export class FakeSession {
    story: DomainStoryDocument | undefined;
    iconCatalog = new IconCatalog();
    /** `undefined`: a canvas without a size that keeps no view. */
    viewport: ViewportData | undefined = { ...INITIAL_SESSION_VIEWPORT };
    openColorRequest: string | undefined;
    openInteraction: SuspendedInteraction | undefined;
    /**
     * Whether the user holds a gesture, or a press that has not reached the
     * drag threshold yet.
     */
    heldGesture = false;
    /** Whether a diagram-js command, an undo or a redo runs right now. */
    commandRunning = false;
    importedVersion = "";
    disposed = false;
    /** How often the session heard that it is live since its promotion. */
    toldItIsLive = 0;
    private readonly published: FakeSessionNotification[] = [];

    constructor(
        readonly name: string,
        public candidate: boolean,
        public purpose: SessionPurpose,
    ) {}

    get notifications(): readonly FakeSessionNotification[] {
        return [...this.published];
    }

    publish(notification: FakeSessionNotification): void {
        this.published.push(notification);
    }
}

/**
 * An in-memory `EditorSessionPort` for service specs (ADR TST-5). It has no
 * rule of its own: `editorSessionPortContract` holds it and
 * `DiagramJsEditorSessions` to the same rules (ADR ARC-6):
 * - preparing is `prepareStoryDocument`, without touching a session: it
 *   rejects what the import rejects, repairs in the import's order and
 *   reports only the connections it dropped (ADR DOC-2); an icon name
 *   resolves to the host's registrations and the icon set the document
 *   gets (ADR ICO-7);
 * - drawing a story adds the document's actor and work object artwork to the
 *   session's icon catalog, over artwork of the same name; an actor wins
 *   over a work object of the same name;
 * - drawing a story leaves the prepared story as it was, so it can be drawn
 *   into another session too;
 * - a new session takes the host's registrations before its story is drawn,
 *   then shows the view it is given; a drawing that fails leaves it
 *   disposed (ADR ICO-7);
 * - a story document without an icon set is drawn with, and exports, the
 *   icon set the host chose last (ADR ICO-7);
 * - a session hands on only what the host registered, never the artwork its
 *   story document brought (ADR ICO-7);
 * - exporting is `storyIconSetForExport`: the icon set it drew with, then
 *   every used icon not in it, with its artwork from the session's icon
 *   catalog (ADR ICO-4);
 * - only a session drawn beside the active one, neither promoted nor
 *   disposed, can be promoted, and promoting returns the session that was
 *   active;
 * - only a session beside the active one can be disposed, once; a disposed
 *   session refuses to be drawn in place, to resume an interaction and to
 *   restore its story state, so a service that misuses sessions fails its
 *   unit spec instead of leaking a canvas;
 * - drawing into a session in place clears it first: it empties its story
 *   and retires its open color-picker request, then takes the host's
 *   registrations, draws the story and shows the view it is given, or
 *   keeps its own; a drawing that fails leaves the session as it was,
 *   cleared or partly drawn, and it draws in place again (ADR ARC-8);
 * - only the active session can be announced, together with the session
 *   announced before, or the first active one; it stays active
 *   (ADR ARC-6);
 * - a new session has the purpose it was drawn for, a promoted one is live,
 *   and it hears so at the announcement after its promotion, once
 *   (ADR ARC-6);
 * - a session hears an import's start and end, but not once it is disposed
 *   (ADR ARC-10);
 * - drawing a story records the version its document states, while an
 *   export writes the current version (ADR DOC-1);
 * - a suspended interaction reopens only on the element with the same id:
 *   a label editor on an element that is no connection, an activity popup
 *   on an activity (ADR EDT-7);
 * - holding a session still cancels its held gesture, then suspends its
 *   interaction, then, when both succeeded, checks for a running command;
 *   a step that throws does not throw out of it but is handed back, and
 *   only a session whose every step succeeded with no command running is
 *   handed out as still (ADR ARC-8).
 * An operation armed with `failNext` throws before it changes anything;
 * armed again, it throws once more. A hook set with `beforeNext` runs
 * before that throw. `drawInPlace` throws partway instead, once it cleared
 * the session and took the host's registrations, because that is what a
 * drawing that fails leaves to the import to repair. A step of holding a
 * session still that is armed hands its throw back among the failures.
 */
export class FakeEditorSessionPort implements EditorSessionPort<
    FakeSession,
    PreparedStoryDocument
> {
    private readonly failures = new InjectedFailures<FakeSessionStep>();
    private readonly hooks = new Map<FakeSessionStep, (() => void)[]>();
    private readonly created: FakeSession[] = [];
    private readonly announced: SessionChangeHeard<FakeSession>[] = [];
    private live: FakeSession;
    /** The session announced last, or the first active one. */
    private followed: FakeSession;

    constructor() {
        this.live = this.newSession(false, "live");
        this.followed = this.live;
    }

    // --- Spec controls ---

    /** The next call of `step` throws `error`, once. */
    failNext(step: FakeSessionStep, error: unknown): void {
        this.failures.failNext(step, error);
    }

    /** Runs `run` once, right before the next call of `step`, before a failure armed on that step. */
    beforeNext(step: FakeSessionStep, run: () => void): void {
        this.hooks.set(step, [...(this.hooks.get(step) ?? []), run]);
    }

    /** Every session this port made, the first active one included. */
    get sessions(): readonly FakeSession[] {
        return [...this.created];
    }

    /** Every announcement, in order. */
    get announcements(): readonly SessionChangeHeard<FakeSession>[] {
        return [...this.announced];
    }

    // --- Sessions ---

    active(): FakeSession {
        return this.live;
    }

    drawInNewSession({
        purpose,
        story,
        hostRegistrations,
        viewport,
    }: NewSessionDrawing<PreparedStoryDocument>): FakeSession {
        this.enter("drawInNewSession");
        const session = this.newSession(true, purpose);
        try {
            session.iconCatalog = new IconCatalog(hostRegistrations);
            draw(session, story);
            if (viewport) show(session, viewport);
        } catch (failure) {
            session.disposed = true;
            throw failure;
        }
        return session;
    }

    promote(candidate: FakeSession): FakeSession {
        this.enter("promote");
        if (!candidate.candidate || candidate.disposed) {
            throw new Error(
                `${candidate.name} is not a candidate that can be promoted`,
            );
        }
        const previous = this.live;
        candidate.candidate = false;
        candidate.purpose = "live";
        this.live = candidate;
        return previous;
    }

    dispose(session: FakeSession): void {
        this.enter("dispose");
        if (session === this.live) {
            throw new Error(`${session.name} is active and cannot be disposed`);
        }
        if (session.disposed) {
            throw new Error(`${session.name} is already disposed`);
        }
        session.disposed = true;
    }

    holdStill(session: FakeSession): Stillness<FakeSession> {
        const failures: unknown[] = [];
        const attempt = (step: () => void): boolean => {
            try {
                step();
                return true;
            } catch (failure) {
                failures.push(failure);
                return false;
            }
        };
        const cancelled = attempt(() => {
            this.enter("cancelGesture");
            session.heldGesture = false;
        });
        let suspended: SuspendedInteraction | undefined;
        const suspendedAll = attempt(() => {
            this.enter("suspendInteraction");
            suspended = session.openInteraction;
            session.openInteraction = undefined;
        });
        const checked =
            cancelled &&
            suspendedAll &&
            attempt(() => this.enter("readCommandStack"));
        return {
            suspended,
            still:
                checked && !session.commandRunning
                    ? ({ session } as StillSession<FakeSession>)
                    : undefined,
            failures,
        };
    }

    drawInPlace(
        { session }: StillSession<FakeSession>,
        {
            story,
            hostRegistrations,
            viewport,
        }: SessionDrawing<PreparedStoryDocument>,
    ): void {
        this.requireUsable(session);
        session.story = undefined;
        session.openColorRequest = undefined;
        session.iconCatalog = new IconCatalog(hostRegistrations);
        this.enter("drawInPlace");
        draw(session, story);
        if (viewport) show(session, viewport);
    }

    announce(live: FakeSession): void {
        this.enter("announce");
        if (live !== this.live) {
            throw new Error(
                `${live.name} is not active and cannot be announced`,
            );
        }
        this.announced.push({ previous: this.followed, current: live });
        if (this.followed !== live) live.toldItIsLive += 1;
        this.followed = live;
    }

    // --- Per-session access ---

    handOn(session: FakeSession): HandedOn {
        this.enter("handOn");
        return handedOnBy(session);
    }

    snapshot(session: FakeSession): SessionSnapshot {
        this.enter("snapshot");
        return {
            document: exportOf(session),
            ...handedOnBy(session),
            state: { importedVersion: session.importedVersion },
        };
    }

    importer(session: FakeSession): SessionImporter<PreparedStoryDocument> {
        return {
            prepare: (document) => {
                this.enter("prepare");
                const host = session.iconCatalog.hostRegistrations();
                return prepareStoryDocument(document, (documentIconSet) =>
                    host.resolvableIconNames(toIconSet(documentIconSet)),
                );
            },
        };
    }

    exporter(session: FakeSession): SessionExporter {
        return {
            createDocument: () => {
                this.enter("createDocument");
                return exportOf(session);
            },
        };
    }

    notifications(session: FakeSession): SessionNotifications {
        return {
            importStarted: () => {
                this.enter("importStarted");
                if (session.disposed) return;
                session.publish({ name: "importStarted" });
            },
            importDone: (outcome) => {
                this.enter("importDone");
                if (session.disposed) return;
                session.publish({ name: "importDone", outcome });
            },
            iconSetChanged: () => {
                this.enter("iconSetChanged");
                session.publish({ name: "iconSetChanged" });
            },
            importCommitted: () => {
                this.enter("importCommitted");
                session.publish({ name: "importCommitted" });
            },
            importRepaired: (removedConnections) => {
                this.enter("importRepaired");
                session.publish({
                    name: "importRepaired",
                    removedConnectionIds: removedConnections.map(
                        (connection) => connection.id,
                    ),
                });
            },
        };
    }

    colorPicker(session: FakeSession): SessionColorPicker {
        return {
            cancelActive: () => {
                this.enter("cancelColorPicker");
                session.openColorRequest = undefined;
            },
        };
    }

    interaction(session: FakeSession): SessionInteraction {
        return {
            resume: (interaction) => {
                this.enter("resumeInteraction");
                this.requireUsable(session);
                const element = (
                    (session.story?.domainStory.businessObjects ??
                        []) as StoryRecord[]
                ).find((record) => record.id === interaction.elementId);
                if (element && takes(element, interaction)) {
                    session.openInteraction = reopenedOn(element, interaction);
                }
            },
        };
    }

    storyState(session: FakeSession): SessionStoryState {
        return {
            restore: ({ importedVersion }) => {
                this.enter("restoreStoryState");
                this.requireUsable(session);
                session.importedVersion = importedVersion;
            },
        };
    }

    /**
     * `failNext` counts calls from the moment it is armed, so a hook lets a
     * spec arm a failure after calls it does not want to count.
     */
    private enter(step: FakeSessionStep): void {
        const hooks = this.hooks.get(step) ?? [];
        this.hooks.delete(step);
        hooks.forEach((run) => run());
        this.failures.throwIfArmed(step);
    }

    private newSession(
        candidate: boolean,
        purpose: SessionPurpose,
    ): FakeSession {
        const session = new FakeSession(
            `session_${this.created.length + 1}`,
            candidate,
            purpose,
        );
        this.created.push(session);
        return session;
    }

    private requireUsable(session: FakeSession): void {
        if (session.disposed) {
            throw new Error(`${session.name} is disposed`);
        }
    }
}

/**
 * Draws a copy of the prepared story into a session that shows nothing, and
 * adds the document's artwork to its icon catalog.
 */
function draw(session: FakeSession, prepared: PreparedStoryDocument): void {
    const iconSet = session.iconCatalog
        .hostRegistrations()
        .iconSetFor(toIconSet(prepared.iconSet));
    session.iconCatalog.receiveDocumentIconSet(iconSet);
    const { title, description, version, scope, unknownFields } =
        prepared.metadata;
    session.importedVersion = version;
    session.story = structuredClone(
        createStoryDocument(
            {
                iconSet: {
                    name: iconSet.name,
                    actors: iconSet.actors.toRecord(),
                    workObjects: iconSet.workObjects.toRecord(),
                },
                businessObjects: [...prepared.elements, ...prepared.connections]
                    .map(({ record }) => record)
                    .sort((left, right) =>
                        compareElementIds(left.id, right.id),
                    ),
                title,
                description,
                scope,
            },
            unknownFields,
        ),
    );
}

/**
 * The story document a session shows, as an export writes it: with the
 * current version and every used icon (ADR ICO-4).
 */
function exportOf(session: FakeSession): DomainStoryDocument {
    const document = structuredClone(session.story ?? emptyStory());
    return {
        ...document,
        iconSet:
            storyIconSetForExport(
                document.iconSet,
                usedIconsOf(
                    document.domainStory.businessObjects as StoryRecord[],
                ),
                (iconName) => session.iconCatalog.artworkFor(iconName),
            ) ?? EMPTY_STORY_ICON_SET,
        domainStory: {
            ...document.domainStory,
            version: WRITTEN_EGN_VERSION,
        },
    };
}

/** Only what the host registered, and a copy of the view (ADR ICO-7). */
function handedOnBy(session: FakeSession): HandedOn {
    return {
        hostRegistrations: session.iconCatalog.hostRegistrations(),
        viewport: session.viewport && { ...session.viewport },
    };
}

function show(session: FakeSession, viewport: ViewportData): void {
    if (!Viewport.isShowable(viewport)) {
        throw new TypeError(
            "A viewport is { x, y, width, height } with finite numbers and a positive width and height",
        );
    }
    session.viewport = { ...viewport };
}

function takes(
    element: StoryRecord,
    interaction: SuspendedInteraction,
): boolean {
    if (interaction.interaction === "activityPopup") {
        return element.type === "domainStory:activity";
    }
    return !("source" in element || "target" in element);
}

/**
 * The record's values as the real popup reads them, simplified: a record
 * with a sequence number counts as a numbered activity.
 */
function reopenedOn(
    element: StoryRecord,
    interaction: SuspendedInteraction,
): SuspendedInteraction {
    if (interaction.interaction === "labelEditor") {
        const { input, openedWith } = reopenInput(
            { text: interaction.text },
            interaction.openedWith,
            { text: element.name ?? "" },
        );
        return { ...interaction, ...input, openedWith };
    }
    const { label, sequenceNumber, allowsParallelActivities } = interaction;
    const { input, openedWith } = reopenInput(
        { label, sequenceNumber, allowsParallelActivities },
        interaction.openedWith,
        {
            label: element.name ?? "",
            sequenceNumber:
                typeof element.number === "number" ? element.number : undefined,
            allowsParallelActivities: !!element.multipleNumberAllowed,
        },
    );
    return { ...interaction, ...input, openedWith };
}

function usedIconsOf(records: readonly StoryRecord[]): UsedIconList {
    const iconNamesOf = (elementType: ElementType) =>
        records
            .map(({ type }) => String(type))
            .filter((type) => type.startsWith(elementType))
            .map(iconNameOf);
    return {
        actors: iconNamesOf(ElementType.ACTOR),
        workObjects: iconNamesOf(ElementType.WORK_OBJECT),
    };
}

function toIconSet(
    iconSet: IconSetExportConfiguration | undefined,
): IconSet | undefined {
    return (
        iconSet && {
            name: iconSet.name,
            actors: Dictionary.fromRecord(iconSet.actors),
            workObjects: Dictionary.fromRecord(iconSet.workObjects),
        }
    );
}

function emptyStory(): DomainStoryDocument {
    return {
        iconSet: { name: "", actors: {}, workObjects: {} },
        domainStory: {
            businessObjects: [],
            title: "",
            description: "",
            version: "4.0.0",
        },
    };
}
