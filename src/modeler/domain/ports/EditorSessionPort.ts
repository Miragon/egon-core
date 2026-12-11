import type { DomainStoryDocument } from "../../../story/domain/DomainStoryDocument";
import type { HostIconRegistrations } from "../../../iconSet/domain/HostIconRegistrations";
import type { ViewportData } from "../model/Viewport";
import type {
    ActivityPopupInput,
    LabelEditorInput,
} from "../model/InteractionInput";

/** A story document that an import checked and repaired, not yet drawn. */
export interface PreparedStory {
    /** The EGN version the parser read the story document as (ADR DOC-1). */
    readonly metadata: { readonly version: string };
    /** The activities the import repair dropped (ADR DOC-2). */
    readonly removedConnections: readonly { readonly id: string }[];
}

/** Draws story documents in one editor session. */
export interface SessionImporter<Prepared extends PreparedStory> {
    /**
     * Parses, validates and repairs a document. Changes nothing in the
     * session, so the result can be drawn in another one.
     */
    prepare(document: DomainStoryDocument): Prepared;

    /**
     * Draws a prepared story into a session that shows nothing yet, or
     * nothing since `clear`, and adds
     * the document's artwork to that session's icon catalog (ADR ICO-7). A
     * story document without an icon set is drawn with the icon set the host
     * chose last, as restored into the session. It draws a copy, so one
     * prepared story can be drawn into any number of sessions, and stays as
     * it was.
     */
    materialize(prepared: Prepared): void;
}

/** Reads the story document one editor session shows. */
export interface SessionExporter {
    /** A plain copy that shares nothing with the session (ADR DOC-3). */
    createDocument(): DomainStoryDocument;
}

/**
 * The icon catalog of one editor session. A session hands on only what the
 * host registered, never the artwork its story document brought
 * (ADR ICO-7).
 */
export interface SessionIconCatalog {
    readHostRegistrations(): HostIconRegistrations;

    /**
     * Gives a session that shows nothing yet, or nothing since `clear`, the
     * host's registrations, sanitized: its catalog and the icon set a story
     * document without one gets.
     */
    restoreHostRegistrations(registrations: HostIconRegistrations): void;
}

/**
 * The part of the story one editor session's canvas shows. A canvas without
 * a size, because its container is hidden or not in the document, shows
 * nothing: it keeps the last good view and shows it once it has a size again.
 */
export interface SessionViewport {
    /**
     * `undefined` while the canvas has no size and keeps no view, because
     * none was set and the user never navigated: there is nothing to hand on.
     */
    get(): ViewportData | undefined;
}

/**
 * The caret, or the selected text, as offsets into a field's text: the
 * anchor is where the user started the selection, the focus where it ends.
 */
export interface TextSelection {
    readonly anchor: number;
    readonly focus: number;
}

/**
 * A label editor the user had open, with the text typed into it and the
 * label it opened with, which tells typed text from text never touched.
 * The selection is `undefined` when the editor did not have the focus yet,
 * just after it opened.
 */
export interface SuspendedLabelEditor extends LabelEditorInput {
    readonly interaction: "labelEditor";
    readonly elementId: string;
    readonly openedWith: LabelEditorInput;
    readonly selection: TextSelection | undefined;
}

/**
 * The activity popup field the user's next key goes to. A field without
 * selectable text, such as the sequence number field, has no selection.
 */
export interface ActivityPopupFocus {
    readonly field: keyof ActivityPopupInput;
    readonly selection: TextSelection | undefined;
}

/**
 * An activity popup the user had open, with what its fields hold and the
 * activity values it opened with, which tell changed fields from untouched
 * ones.
 */
export interface SuspendedActivityPopup extends ActivityPopupInput {
    readonly interaction: "activityPopup";
    readonly elementId: string;
    readonly openedWith: ActivityPopupInput;
    /** `undefined` when no field of the popup had the focus. */
    readonly focus: ActivityPopupFocus | undefined;
}

/**
 * An interaction the user had open and had not committed, closed without
 * committing it so that it can be reopened (ADR EDT-7).
 */
export type SuspendedInteraction =
    SuspendedLabelEditor | SuspendedActivityPopup;

/** The label editor or activity popup open in one editor session (ADR EDT-7). */
export interface SessionInteraction {
    /**
     * Reopens a suspended interaction on the element with the same id, with
     * the input the user changed and the element's current values for the
     * rest (`reopenInput`), focused, with the caret or selection where the
     * user left it. Does nothing when that element is gone or no longer
     * takes it.
     */
    resume(interaction: SuspendedInteraction): void;
}

/**
 * The internal notifications an import publishes on one editor session, which
 * the host events and the session's own services listen to.
 */
export interface SessionNotifications {
    iconSetChanged(): void;
    importCommitted(): void;
    importRepaired(
        removedConnections: readonly { readonly id: string }[],
    ): void;
}

/**
 * What drawing a story again from its export would change but must not
 * (ADR ARC-8).
 */
export interface StoryState {
    /** The version the story document was imported with. */
    readonly importedVersion: string;
}

/** The imported version of one session's story. */
export interface SessionStoryState {
    read(): StoryState;

    /**
     * States again what the story had before it was drawn again from its
     * export: an export writes the current version.
     */
    restore(state: StoryState): void;
}

/** The color-picker request open in one editor session (ADR EDT-2). */
export interface SessionColorPicker {
    /** Retires the open request, if any; its provider is dismissed. */
    cancelActive(): void;
}

/** Only `holdStill` hands out a `StillSession`. */
export declare const heldStill: unique symbol;

/**
 * A session whose held gesture was cancelled and whose open interaction was
 * suspended, and in which no command runs, so that it may be cleared
 * (ADR ARC-8).
 */
export interface StillSession<Session> {
    readonly session: Session;
    readonly [heldStill]: true;
}

/** What holding a session still did. */
export interface Stillness<Session> {
    /**
     * The interaction the user had open, closed without committing it;
     * `undefined` when none was open or it could not be suspended.
     */
    readonly suspended: SuspendedInteraction | undefined;
    /**
     * `undefined` when a step failed or a command runs: the session must
     * not be cleared, and an import takes the swap (ADR ARC-8).
     */
    readonly still: StillSession<Session> | undefined;
    /** What the steps threw, in order, for the caller to report. */
    readonly failures: readonly unknown[];
}

/** What a new editor session is drawn from. */
export interface SessionDrawing<Prepared extends PreparedStory> {
    /** Drawn as a copy, so one prepared story draws any number of times. */
    readonly story: Prepared;
    /**
     * Restored before the story is drawn, so the story's own artwork wins
     * over the host's of the same name, and a story document without an
     * icon set gets the icon set the host chose last (ADR ICO-7).
     */
    readonly hostRegistrations: HostIconRegistrations;
    /**
     * Shown once the story is drawn, or kept until the canvas has a size;
     * `undefined`: the session keeps the view a new session starts with.
     */
    readonly viewport?: ViewportData | undefined;
}

/**
 * The editor sessions of one client (ADR ARC-6): the active one, and
 * candidates built beside it that are promoted whole or disposed. Every
 * session is a separate editor with its own story, undo history and icon
 * catalog; the accessors reach one session's parts.
 */
export interface EditorSessionPort<
    Session,
    Prepared extends PreparedStory = PreparedStory,
> {
    /** The session the user sees and edits. */
    active(): Session;

    /**
     * A new session, hidden beside the active one, that shows the drawing.
     * Throws a `TypeError` for a viewport without a finite position and a
     * positive, finite size. A failure leaves no session behind.
     */
    drawInNewSession(drawing: SessionDrawing<Prepared>): Session;

    /**
     * Makes a candidate the active session in one synchronous step and
     * returns the session that was active. A promotion that throws leaves
     * the active session as it was.
     */
    promote(candidate: Session): Session;

    /** Destroys a session that is no longer active. */
    dispose(session: Session): void;

    /**
     * Stops what the user does in a session before it may be cleared
     * (ADR ARC-8): cancels the held gesture, also a press that has not
     * reached the drag threshold yet, without restoring the selection from
     * before it, while a pan and an armed tool go on; then suspends the open
     * interaction without committing it (ADR EDT-7); then, when both
     * succeeded, checks that no command, undo or redo runs. A gesture
     * that cannot be cancelled does not keep the interaction open. Never
     * throws.
     */
    holdStill(session: Session): Stillness<Session>;

    /**
     * Empties a session so that it shows nothing and can draw a story again
     * (ADR ARC-8). Its canvas element, its services and its view stay, and
     * its undo history is emptied without announcing a change of it. It also
     * retires the open color-picker request, and the host hears that request
     * close before `clear` returns.
     */
    clear(session: Session): void;

    /**
     * Announces to what follows the active session that it was cleared and
     * drawn again in place, whether an import was applied or the previous
     * document redrawn: deliveries scheduled before no longer apply. The
     * session stays the same, so nothing moves, unlike after `promote`.
     * Throws for any other session.
     */
    renew(session: Session): void;

    importer(session: Session): SessionImporter<Prepared>;
    exporter(session: Session): SessionExporter;
    iconCatalog(session: Session): SessionIconCatalog;
    viewport(session: Session): SessionViewport;
    notifications(session: Session): SessionNotifications;
    colorPicker(session: Session): SessionColorPicker;
    interaction(session: Session): SessionInteraction;
    storyState(session: Session): SessionStoryState;
}

/**
 * Something bound to the live editor session, such as the host's
 * subscriptions or the replay, that must move when another session becomes
 * the live one.
 */
export interface SessionFollower<Session> {
    sessionChanged(session: Session): void;
}
