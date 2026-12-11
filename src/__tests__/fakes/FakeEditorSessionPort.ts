import {
    Viewport,
    type ViewportData,
} from "../../modeler/domain/model/Viewport";
import type {
    EditorSessionPort,
    SessionColorPicker,
    SessionDrawing,
    SessionExporter,
    SessionFollower,
    SessionIconCatalog,
    SessionImporter,
    SessionInteraction,
    SessionNotifications,
    SessionStoryState,
    SessionViewport,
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
import { ElementTypes, getIconId } from "../../story/domain/elementTypes";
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
    | { readonly name: "iconSetChanged" }
    | { readonly name: "importCommitted" }
    | {
          readonly name: "importRepaired";
          readonly removedConnectionIds: readonly string[];
      };

/** Every step of the port a spec can make fail, once. */
export type FakeSessionStep =
    | "drawInNewSession"
    | "promote"
    | "dispose"
    | "clear"
    | "renew"
    | "prepare"
    | "materialize"
    | "createDocument"
    | "readIconCatalog"
    | "restoreIconCatalog"
    | "readViewport"
    | "iconSetChanged"
    | "importCommitted"
    | "importRepaired"
    | "cancelColorPicker"
    | "suspendInteraction"
    | "resumeInteraction"
    | "cancelGesture"
    | "readStoryState"
    | "restoreStoryState"
    | "readCommandStack";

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
    private readonly published: FakeSessionNotification[] = [];

    constructor(
        readonly name: string,
        public candidate: boolean,
    ) {}

    get notifications(): readonly FakeSessionNotification[] {
        return [...this.published];
    }

    publish(notification: FakeSessionNotification): void {
        this.published.push(notification);
    }
}

/**
 * An in-memory `EditorSessionPort` for service specs (ADR TST-5). It shares
 * these rules with `DiagramJsEditorSessions` (ADR ARC-6):
 * - preparing is `prepareStoryDocument`, without touching a session: it
 *   rejects what the import rejects, repairs in the import's order and
 *   reports only the connections it dropped (ADR DOC-2); an icon name
 *   resolves to the host's registrations and the icon set the document
 *   gets (ADR ICO-7);
 * - drawing a story adds the document's actor and work-object artwork to the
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
 * - promoting returns the session that was active;
 * - clearing a session empties its story, retires its open color-picker
 *   request and keeps its view, so it draws a story again; only the active session can be renewed, and it
 *   stays active (ADR ARC-8);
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
 * It is stricter than the real port on purpose, so a service that misuses
 * sessions fails its unit spec instead of leaking a canvas:
 * - a story is drawn only into a session that shows nothing yet, or
 *   nothing since it was cleared, because the real port would draw it
 *   over the story the session shows;
 * - the host's registrations are restored only into such a session too,
 *   because the real port would strip the artwork of the story it still
 *   shows from that session's catalog and stylesheet;
 * - only a candidate that is neither disposed nor active can be promoted,
 *   and only a session that is not active can be disposed, once;
 * - a disposed session refuses every change;
 * - a session is cleared only once its interaction is suspended and its
 *   held gesture cancelled, as ADR ARC-8 orders, because the real port
 *   would go on dragging elements the clear removed, and only while no
 *   command runs in it, whose rest would act on the emptied session.
 * A step armed with `failNext` throws before it changes anything; armed
 * again, it throws once more. A hook set with `beforeNext` runs before that
 * throw. The steps of holding a session still are `cancelGesture`,
 * `suspendInteraction` and `readCommandStack`; their throw is handed back
 * among its failures.
 */
export class FakeEditorSessionPort implements EditorSessionPort<
    FakeSession,
    PreparedStoryDocument
> {
    private readonly failures = new InjectedFailures<FakeSessionStep>();
    private readonly hooks = new Map<FakeSessionStep, (() => void)[]>();
    private readonly created: FakeSession[] = [];
    private readonly renewed: FakeSession[] = [];
    private live: FakeSession;

    constructor() {
        this.live = this.newSession(false);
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

    /** Every session that was renewed, in order. */
    get renewals(): readonly FakeSession[] {
        return [...this.renewed];
    }

    // --- Sessions ---

    active(): FakeSession {
        return this.live;
    }

    drawInNewSession({
        story,
        hostRegistrations,
        viewport,
    }: SessionDrawing<PreparedStoryDocument>): FakeSession {
        this.enter("drawInNewSession");
        const session = this.newSession(true);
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

    clear(session: FakeSession): void {
        this.enter("clear");
        this.requireUsable(session);
        if (session.commandRunning) {
            throw new Error(
                `${session.name} runs a command and cannot be cleared`,
            );
        }
        if (session.heldGesture) {
            throw new Error(
                `${session.name} holds a gesture and cannot be cleared`,
            );
        }
        if (session.openInteraction) {
            throw new Error(
                `${session.name} has an open interaction and cannot be cleared`,
            );
        }
        session.story = undefined;
        session.openColorRequest = undefined;
    }

    renew(session: FakeSession): void {
        this.enter("renew");
        if (session !== this.live) {
            throw new Error(
                `${session.name} is not active and cannot be renewed`,
            );
        }
        this.renewed.push(session);
    }

    // --- Per-session access ---

    importer(session: FakeSession): SessionImporter<PreparedStoryDocument> {
        return {
            prepare: (document) => {
                this.enter("prepare");
                const host = session.iconCatalog.hostRegistrations();
                return prepareStoryDocument(document, (documentIconSet) =>
                    host.resolvableIconNames(toIconSet(documentIconSet)),
                );
            },
            materialize: (prepared) => {
                this.enter("materialize");
                this.requireUsable(session);
                if (session.story) {
                    throw new Error(`${session.name} already shows a story`);
                }
                draw(session, prepared);
            },
        };
    }

    exporter(session: FakeSession): SessionExporter {
        return {
            createDocument: () => {
                this.enter("createDocument");
                const document = structuredClone(session.story ?? emptyStory());
                return {
                    ...document,
                    iconSet:
                        storyIconSetForExport(
                            document.iconSet,
                            usedIconsOf(
                                document.domainStory
                                    .businessObjects as StoryRecord[],
                            ),
                            (iconName) =>
                                session.iconCatalog.artworkFor(iconName),
                        ) ?? EMPTY_STORY_ICON_SET,
                    domainStory: {
                        ...document.domainStory,
                        version: WRITTEN_EGN_VERSION,
                    },
                };
            },
        };
    }

    iconCatalog(session: FakeSession): SessionIconCatalog {
        return {
            readHostRegistrations: () => {
                this.enter("readIconCatalog");
                return session.iconCatalog.hostRegistrations();
            },
            restoreHostRegistrations: (registrations) => {
                this.enter("restoreIconCatalog");
                this.requireUsable(session);
                if (session.story) {
                    throw new Error(
                        `${session.name} shows a story and cannot take the host's registrations`,
                    );
                }
                session.iconCatalog = new IconCatalog(registrations);
            },
        };
    }

    viewport(session: FakeSession): SessionViewport {
        return {
            get: () => {
                this.enter("readViewport");
                return session.viewport && { ...session.viewport };
            },
        };
    }

    notifications(session: FakeSession): SessionNotifications {
        return {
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
            read: () => {
                this.enter("readStoryState");
                return { importedVersion: session.importedVersion };
            },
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

    private newSession(candidate: boolean): FakeSession {
        const session = new FakeSession(
            `session_${this.created.length + 1}`,
            candidate,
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
 * A `SessionFollower` that records which session it follows, as the host's
 * subscriptions and the replay do.
 */
export class FakeSessionFollower implements SessionFollower<FakeSession> {
    private readonly failures = new InjectedFailures<"sessionChanged">();
    private readonly changes: FakeSession[] = [];

    constructor(public following: FakeSession) {}

    /** The next move throws `error`, once, and the follower stays put. */
    failNext(error: unknown): void {
        this.failures.failNext("sessionChanged", error);
    }

    /** Every session it moved to, in order. */
    get moves(): readonly FakeSession[] {
        return [...this.changes];
    }

    sessionChanged(session: FakeSession): void {
        this.failures.throwIfArmed("sessionChanged");
        this.changes.push(session);
        this.following = session;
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
    const iconNamesOf = (elementType: ElementTypes) =>
        records
            .map(({ type }) => String(type))
            .filter((type) => type.startsWith(elementType))
            .map(getIconId);
    return {
        actors: iconNamesOf(ElementTypes.ACTOR),
        workObjects: iconNamesOf(ElementTypes.WORKOBJECT),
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
