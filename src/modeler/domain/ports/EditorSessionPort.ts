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

/** Prepares story documents against one editor session's icons. */
export interface SessionImporter<Prepared extends PreparedStory> {
    /**
     * Parses, validates and repairs a document. Changes nothing in the
     * session, so the result can be drawn in another one.
     */
    prepare(document: DomainStoryDocument): Prepared;
}

/** Reads the story document one editor session shows. */
export interface SessionExporter {
    /** A plain copy that shares nothing with the session (ADR DOC-3). */
    createDocument(): DomainStoryDocument;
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

/** How an import ended, as an extension module hears it. */
export interface ImportOutcome {
    /** Empty for a rejected import. */
    readonly warnings: readonly string[];
    /** Present only when the import was rejected. */
    readonly error?: unknown;
}

/**
 * The internal notifications an import publishes on one editor session, which
 * the host events, the session's own services and extension modules listen to.
 */
export interface SessionNotifications {
    /** Before the import changes anything. Tells a disposed session nothing. */
    importStarted(): void;
    /**
     * Once the import is over, committed or rejected. A disposed session is
     * told nothing: a listener may have destroyed the client in between.
     */
    importDone(outcome: ImportOutcome): void;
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

/**
 * What an editor session is for: `"live"` is the one the user sees,
 * `"rehearsal"` one an import draws beside it and may promote, and
 * `"visualExport"` one drawn for an SVG or PNG export (ADR ARC-6).
 */
export type SessionPurpose = "live" | CandidatePurpose;

/** What a session drawn beside the active one is for. */
export type CandidatePurpose = "rehearsal" | "visualExport";

/** Only `holdStill` hands out a `StillSession`. */
export declare const heldStill: unique symbol;

/**
 * A session whose held gesture was cancelled and whose open interaction was
 * suspended, and in which no command runs, so that it may be drawn into in
 * place (ADR ARC-8).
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
     * not be drawn into in place, and an import takes the swap (ADR ARC-8).
     */
    readonly still: StillSession<Session> | undefined;
    /** What the steps threw, in order, for the caller to report. */
    readonly failures: readonly unknown[];
}

/** What an editor session is drawn from, new or in place. */
export interface SessionDrawing<Prepared extends PreparedStory> {
    /** Drawn as a copy, so one prepared story draws any number of times. */
    readonly story: Prepared;
    /**
     * Restored before the story is drawn, sanitized, so the story's own
     * artwork wins over the host's of the same name, a story document
     * without an icon set gets the icon set the host chose last, and the
     * artwork the story shown before brought is gone (ADR ICO-7).
     */
    readonly hostRegistrations: HostIconRegistrations;
    /**
     * Shown once the story is drawn, or kept until the canvas has a size;
     * `undefined`: the session keeps its own view, a new one the view a new
     * session starts with.
     */
    readonly viewport?: ViewportData | undefined;
}

/** What a new session is drawn from, and for. */
export interface NewSessionDrawing<
    Prepared extends PreparedStory,
> extends SessionDrawing<Prepared> {
    /** What an extension module of the session reads as its purpose. */
    readonly purpose: CandidatePurpose;
}

/**
 * What drawing a session's story again needs, taken before anything changes
 * (ADR ARC-8).
 */
export interface SessionSnapshot {
    /** A plain copy that shares nothing with the session (ADR DOC-3). */
    readonly document: DomainStoryDocument;
    /**
     * Only what the host registered, never the artwork the session's story
     * document brought (ADR ICO-7).
     */
    readonly hostRegistrations: HostIconRegistrations;
    /**
     * The part of the story the session's canvas shows. A canvas without a
     * size, because its container is hidden or not in the document, keeps
     * the last good view; `undefined` while it has no size and keeps no
     * view, because none was set and the user never navigated: there is
     * nothing to hand on.
     */
    readonly viewport: ViewportData | undefined;
    readonly state: StoryState;
}

/** What a session hands on to a new session drawn beside it (ADR ARC-6). */
export type HandedOn = Pick<SessionSnapshot, "hostRegistrations" | "viewport">;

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
    drawInNewSession(drawing: NewSessionDrawing<Prepared>): Session;

    /**
     * Makes a candidate the active session in one synchronous step, whose
     * purpose is `"live"` from then on, and returns the session that was
     * active. A promotion that throws leaves
     * the active session as it was. Throws for a session that is active,
     * was promoted before or is disposed.
     */
    promote(candidate: Session): Session;

    /**
     * Destroys a session that is no longer active. Throws for the active
     * session and for one disposed before. A disposed session is not drawn
     * into in place, reopens no interaction and restores no story state: each
     * throws.
     */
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
     * Clears a session held still and draws into it (ADR ARC-8). The clear
     * keeps its canvas element, its services and its view, empties its undo
     * history without announcing a change of it, and retires the open
     * color-picker request, which the host hears close before this returns.
     * Throws a `TypeError` for a viewport without a finite position and a
     * positive, finite size. A failure leaves the session as it was,
     * cleared or partly drawn: what it shows can no longer be told, so the
     * caller draws it in place again or replaces it. It can always be drawn
     * in place again.
     */
    drawInPlace(
        still: StillSession<Session>,
        drawing: SessionDrawing<Prepared>,
    ): void;

    /**
     * Tells what follows the live session that it was replaced or drawn
     * again in place: it moves there and drops what it scheduled before.
     * The import calls it once per run that changed the live session, after
     * the previous session's work expired and before anything is published
     * (ADR ARC-6, step 1). A session promoted since the last announcement
     * then hears that it is live, once, in its own extension modules.
     * Throws for a session that is not active.
     */
    announce(live: Session): void;

    /**
     * The host's registrations and the view a new session drawn from this
     * one takes, as a rehearsal and a visual export draw it.
     */
    handOn(session: Session): HandedOn;

    /** Changes nothing in the session. */
    snapshot(session: Session): SessionSnapshot;

    importer(session: Session): SessionImporter<Prepared>;
    exporter(session: Session): SessionExporter;
    notifications(session: Session): SessionNotifications;
    colorPicker(session: Session): SessionColorPicker;
    interaction(session: Session): SessionInteraction;
    storyState(session: Session): SessionStoryState;
}
