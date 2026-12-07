import {
    Viewport,
    type ViewportData,
} from "../../modeler/domain/model/Viewport";
import type {
    EditorSessionPort,
    PreparedStory,
    SessionColorPicker,
    SessionCommandStack,
    SessionExporter,
    SessionFollower,
    SessionGesture,
    SessionIconCatalog,
    SessionImporter,
    SessionInteraction,
    SessionNotifications,
    SessionStoryState,
    SessionViewport,
    SuspendedInteraction,
} from "../../modeler/domain/ports/EditorSessionPort";
import { IconCatalog } from "../../iconSet/domain/IconCatalog";
import { reopenInput } from "../../modeler/domain/model/InteractionInput";
import { Dictionary } from "../../story/domain/dictionary";
import type { IconSet } from "../../story/domain/iconSet";
import type { DomainStoryDocument } from "../../story/domain/DomainStoryDocument";
import { WRITTEN_EGN_VERSION } from "../../story/domain/storyDocument";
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
    | "createCandidate"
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
    | "setViewport"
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

export interface FakePreparedStory extends PreparedStory {
    readonly document: DomainStoryDocument;
}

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
    dirty = false;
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
 * - preparing parses and repairs without touching a session: a document
 *   without a `domainStory.businessObjects` list is rejected, and every
 *   connection whose source or target is not an element of the document is
 *   dropped and reported (ADR DOC-2);
 * - drawing a story adds the document's actor and work-object artwork to the
 *   session's icon catalog, over artwork of the same name; an actor wins
 *   over a work object of the same name;
 * - a story document without an icon set is drawn with, and exports, the
 *   icon set the host chose last (ADR ICO-7);
 * - a session hands on only what the host registered, never the artwork its
 *   story document brought (ADR ICO-7);
 * - promoting returns the session that was active;
 * - clearing a session empties its story, leaves it without unsaved
 *   changes, retires its open color-picker request and keeps its view, so
 *   it draws a story again; only the active session can be renewed, and it
 *   stays active (ADR ARC-8);
 * - drawing a story records the version its document states, while an
 *   export writes the current version (ADR DOC-1);
 * - a suspended interaction reopens only on the element with the same id:
 *   a label editor on an element that is no connection, an activity popup
 *   on an activity (ADR EDT-7).
 * It is stricter than the real port on purpose, so a service that misuses
 * sessions fails its unit spec instead of leaking a canvas:
 * - a story is drawn only into a session that shows nothing yet, or
 *   nothing since it was cleared, and a
 *   prepared story is drawn only once, because the real port hands its
 *   element records to the elements it draws;
 * - only a candidate that is neither disposed nor active can be promoted,
 *   and only a session that is not active can be disposed, once;
 * - a disposed session refuses every change;
 * - a session is cleared only once its interaction is suspended and its
 *   held gesture cancelled, as ADR ARC-8 orders, because the real port
 *   would go on dragging elements the clear removed, and only while no
 *   command runs in it, whose rest would act on the emptied session.
 * Preparing ignores the host's registrations, which the real port reads to
 * repair icon names with whitespace, and the fake exports only the icon set
 * it drew with, without the used icons the real export adds (ADR ICO-4).
 * A step armed with `failNext` throws before it changes anything; armed
 * again, it throws once more.
 */
export class FakeEditorSessionPort implements EditorSessionPort<
    FakeSession,
    FakePreparedStory
> {
    private readonly failures = new InjectedFailures<FakeSessionStep>();
    private readonly created: FakeSession[] = [];
    private readonly drawn = new WeakSet<FakePreparedStory>();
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

    createCandidate(): FakeSession {
        this.failures.throwIfArmed("createCandidate");
        return this.newSession(true);
    }

    promote(candidate: FakeSession): FakeSession {
        this.failures.throwIfArmed("promote");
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
        this.failures.throwIfArmed("dispose");
        if (session === this.live) {
            throw new Error(`${session.name} is active and cannot be disposed`);
        }
        if (session.disposed) {
            throw new Error(`${session.name} is already disposed`);
        }
        session.disposed = true;
    }

    clear(session: FakeSession): void {
        this.failures.throwIfArmed("clear");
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
        session.dirty = false;
        session.openColorRequest = undefined;
    }

    renew(session: FakeSession): void {
        this.failures.throwIfArmed("renew");
        if (session !== this.live) {
            throw new Error(
                `${session.name} is not active and cannot be renewed`,
            );
        }
        this.renewed.push(session);
    }

    // --- Per-session access ---

    importer(session: FakeSession): SessionImporter<FakePreparedStory> {
        return {
            prepare: (document) => {
                this.failures.throwIfArmed("prepare");
                return prepareStory(document);
            },
            materialize: (prepared) => {
                this.failures.throwIfArmed("materialize");
                this.requireUsable(session);
                if (session.story) {
                    throw new Error(`${session.name} already shows a story`);
                }
                if (this.drawn.has(prepared)) {
                    throw new Error("A prepared story is drawn only once");
                }
                this.drawn.add(prepared);
                const iconSet = session.iconCatalog
                    .hostRegistrations()
                    .iconSetFor(documentIconSet(prepared.document));
                session.iconCatalog.receiveDocumentIconSet(iconSet);
                session.importedVersion = prepared.document.domainStory.version;
                session.story = {
                    ...structuredClone(prepared.document),
                    iconSet: {
                        name: iconSet.name,
                        actors: iconSet.actors.toRecord(),
                        workObjects: iconSet.workObjects.toRecord(),
                    },
                };
            },
        };
    }

    exporter(session: FakeSession): SessionExporter {
        return {
            createDocument: () => {
                this.failures.throwIfArmed("createDocument");
                const document = structuredClone(session.story ?? emptyStory());
                return {
                    ...document,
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
                this.failures.throwIfArmed("readIconCatalog");
                return session.iconCatalog.hostRegistrations();
            },
            restoreHostRegistrations: (registrations) => {
                this.failures.throwIfArmed("restoreIconCatalog");
                this.requireUsable(session);
                session.iconCatalog = new IconCatalog(registrations);
            },
        };
    }

    viewport(session: FakeSession): SessionViewport {
        return {
            get: () => {
                this.failures.throwIfArmed("readViewport");
                return session.viewport && { ...session.viewport };
            },
            set: (viewport) => {
                this.failures.throwIfArmed("setViewport");
                this.requireUsable(session);
                if (!Viewport.isShowable(viewport)) {
                    throw new TypeError(
                        "A viewport is { x, y, width, height } with finite numbers and a positive width and height",
                    );
                }
                session.viewport = { ...viewport };
            },
        };
    }

    notifications(session: FakeSession): SessionNotifications {
        return {
            iconSetChanged: () => {
                this.failures.throwIfArmed("iconSetChanged");
                session.publish({ name: "iconSetChanged" });
            },
            importCommitted: () => {
                this.failures.throwIfArmed("importCommitted");
                session.publish({ name: "importCommitted" });
            },
            importRepaired: (removedConnections) => {
                this.failures.throwIfArmed("importRepaired");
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
                this.failures.throwIfArmed("cancelColorPicker");
                session.openColorRequest = undefined;
            },
        };
    }

    interaction(session: FakeSession): SessionInteraction {
        return {
            suspend: () => {
                this.failures.throwIfArmed("suspendInteraction");
                const suspended = session.openInteraction;
                session.openInteraction = undefined;
                return suspended;
            },
            resume: (interaction) => {
                this.failures.throwIfArmed("resumeInteraction");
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

    gesture(session: FakeSession): SessionGesture {
        return {
            cancelHeld: () => {
                this.failures.throwIfArmed("cancelGesture");
                session.heldGesture = false;
            },
        };
    }

    storyState(session: FakeSession): SessionStoryState {
        return {
            read: () => {
                this.failures.throwIfArmed("readStoryState");
                return {
                    importedVersion: session.importedVersion,
                    dirty: session.dirty,
                };
            },
            restore: ({ importedVersion, dirty }) => {
                this.failures.throwIfArmed("restoreStoryState");
                this.requireUsable(session);
                session.importedVersion = importedVersion;
                session.dirty = dirty;
            },
        };
    }

    commandStack(session: FakeSession): SessionCommandStack {
        return {
            isRunning: () => {
                this.failures.throwIfArmed("readCommandStack");
                return session.commandRunning;
            },
        };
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

function documentIconSet(document: DomainStoryDocument): IconSet | undefined {
    if (!document.iconSet) {
        return undefined;
    }
    const { name = "", actors = {}, workObjects = {} } = document.iconSet;
    return {
        name,
        actors: Dictionary.fromRecord(actors),
        workObjects: Dictionary.fromRecord(workObjects),
    };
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

function prepareStory(document: DomainStoryDocument): FakePreparedStory {
    const records = (
        document as { domainStory?: { businessObjects?: unknown } }
    )?.domainStory?.businessObjects;
    if (!Array.isArray(records)) {
        throw new TypeError("The document is not a story document");
    }
    const ids = new Set((records as StoryRecord[]).map((record) => record.id));
    const isDangling = (record: StoryRecord) =>
        ("source" in record || "target" in record) &&
        !(ids.has(record.source) && ids.has(record.target));
    const removed = (records as StoryRecord[]).filter(isDangling);
    const repaired = structuredClone(document);
    return {
        document: {
            ...repaired,
            domainStory: {
                ...repaired.domainStory,
                businessObjects: (
                    repaired.domainStory.businessObjects as StoryRecord[]
                ).filter((record) => !isDangling(record)),
            },
        },
        removedConnections: removed.map((record) => ({
            id: String(record.id),
        })),
    };
}
