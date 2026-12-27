import type { ModuleDeclaration } from "didi";
import type EventBus from "diagram-js/lib/core/EventBus";

import type {
    CollaborativeEnginePort,
    CollaborativeExtensionPorts,
    CollaborativeImportData,
} from "../../domain/ports/CollaborativeEnginePort";
import type { DomainStoryDocument, ViewportData } from "../../domain";
import type {
    ContentBoundsData,
    FreeAreaInsets,
    HostFreeArea,
} from "../../domain/model/FreeArea";
import type { CanvasItemSnapshot } from "../../../story/domain/listedElement";
import { ImportReports } from "../../service/ImportReports";
import { createDefaultColorPickerProvider } from "../color-picker/DefaultColorPickerProvider";
import { hostOwnedHistoryKeysModule } from "../keyboard/HostOwnedHistoryKeys";
import { hostFreeAreaModule } from "../palette/hostFreeArea";
import {
    onEditorEvent,
    type EditorEventListener,
} from "../events/editorEvents";
import { EditorEngine } from "../EditorEngine";
import type { EditorSession } from "../EditorSessionOwner";
import type { DiagramJsElementSnapshots } from "../elements/DiagramJsElementSnapshots";
import type { GestureTracker } from "../gesture/GestureTracker";

/** Below diagram-js's default listener priority of 1000. */
const AFTER_THE_EDITOR = 500;

export interface CollaborativeEngineOptions {
    /** Extra diagram-js modules for every editor session. */
    readonly additionalModules?: ModuleDeclaration[];
    /**
     * `false` leaves the keys the canvas binds to undo and redo
     * (Cmd/Ctrl+Z, Cmd/Ctrl+Shift+Z, Cmd/Ctrl+Y and Cmd/Ctrl+Shift+Y) to the
     * host in every editor session.
     */
    readonly undoRedoKeys: boolean;
    /**
     * Where the host's chrome leaves the canvas free, read each time an
     * element is placed without a pointer, in every editor session; absent,
     * the whole canvas counts as free.
     */
    readonly readFreeArea?: () => HostFreeArea;
    /** Whether the story is read-only from the start; not by default. */
    readonly readOnly?: boolean;
}

/**
 * The collaborative client's port on `EditorEngine`, the engine `EgonClient`
 * runs on too, with a story change delivered synchronously from the command
 * stack and from icon-set edits (ADR ICO-6) instead of through
 * `story.changed`'s debounce. Its elements, selection and gestures
 * are those of the active editor session, and move with the announcement of
 * a promoted session (ADR ARC-6), which ADR ARC-8 keeps for its last
 * fallback and for an import inside a running command.
 */
export class DiagramJsCollaborativeEngine implements CollaborativeEnginePort {
    readonly extensionPorts: CollaborativeExtensionPorts;
    private readonly editor: EditorEngine;
    private readonly reports = new ImportReports();
    private readonly stopFollowingAnnouncements: () => void;
    private stopFollowingSession: () => void;
    private stopFollowingStoryChanges: () => void;

    constructor(container: HTMLElement, options: CollaborativeEngineOptions) {
        this.editor = new EditorEngine(container, {
            additionalModules: [
                ...(options.additionalModules ?? []),
                ...(options.undoRedoKeys ? [] : [hostOwnedHistoryKeysModule]),
                ...(options.readFreeArea
                    ? [hostFreeAreaModule(options.readFreeArea)]
                    : []),
            ],
            colorPicker: createDefaultColorPickerProvider(container),
            readOnly: options.readOnly,
        });
        const { icons, modeler } = this.editor;
        this.extensionPorts = Object.freeze({
            icons,
            labels: modeler,
            replay: modeler,
            visualExport: modeler,
        });
        try {
            const live = this.editor.liveSession();
            this.stopFollowingStoryChanges = this.followStoryChanges(
                live.eventBus,
            );
            this.stopFollowingSession = this.followSession(live);
            this.stopFollowingAnnouncements = this.followAnnouncements();
        } catch (error) {
            // An extension module may replace a service made only here, and
            // no one gets an engine to destroy. The cleanup's errors add
            // nothing to the failure.
            this.editor.destroy(() => {});
            throw error;
        }
    }

    runImport<Result extends { readonly warnings: readonly string[] }>(
        importStory: () => Result,
    ): Result {
        return this.editor.modeler.runImport(importStory);
    }

    import(document: unknown): CollaborativeImportData {
        // The parser reads every historical EGN shape, not only the v4
        // document the port's type names (ADR DOC-1).
        const { importedVersion, removedConnectionIds } = this.reports.during(
            () =>
                this.editor.modeler.replaceStory(
                    document as DomainStoryDocument,
                ),
        );
        return {
            importedVersion,
            removedConnectionIds: [...removedConnectionIds],
        };
    }

    export(): DomainStoryDocument {
        return this.editor.modeler.export();
    }

    onStoryChanged(listener: () => void): () => void {
        return this.reports.onStoryChanged(listener);
    }

    getViewport(): ViewportData {
        return this.editor.modeler.getViewport();
    }

    setViewport(viewport: ViewportData): void {
        this.editor.modeler.setViewport(viewport);
    }

    /**
     * A hidden host fits once it is shown, unless the host sets a view first,
     * and the insets are read then.
     */
    fitViewport(readInsets?: () => FreeAreaInsets | undefined): void {
        this.editor.modeler.fitViewport(readInsets);
    }

    canvasItemSnapshots(): CanvasItemSnapshot[] {
        return this.activeElements().canvasItemSnapshots();
    }

    canvasItemSnapshot(id: string): CanvasItemSnapshot | undefined {
        return this.activeElements().canvasItemSnapshot(id);
    }

    selectedCanvasItemSnapshots(): CanvasItemSnapshot[] {
        return this.activeElements().selectedCanvasItemSnapshots();
    }

    onSelectionChanged(listener: () => void): () => void {
        return this.reports.onSelectionChanged(listener);
    }

    reveal(id: string): void {
        this.activeElements().reveal(id);
    }

    drawnContentBox(): ContentBoundsData | undefined {
        return this.activeElements().drawnContentBox();
    }

    isGestureRunning(): boolean {
        return gestureTrackerOf(this.editor.liveSession()).isGestureRunning();
    }

    onGestureChanged(listener: (running: boolean) => void): () => void {
        return this.reports.onGestureChanged(listener);
    }

    setReadOnly(readOnly: boolean): void {
        this.editor.setReadOnly(readOnly);
    }

    destroy(reportCleanupError?: (error: unknown) => void): void {
        this.stopFollowingAnnouncements();
        this.stopFollowingSession();
        this.stopFollowingStoryChanges();
        this.reports.close();
        this.editor.destroy(reportCleanupError);
    }

    private activeElements(): DiagramJsElementSnapshots {
        return elementSnapshotsOf(this.editor.liveSession());
    }

    /**
     * An import that takes the swap or the last fallback replaces the
     * session, and with it the command stack, the selection and the gesture
     * tracker (ADR ARC-8). A redraw in place keeps all three, and its clear
     * reported the selection already, so a selection that was empty is not
     * reported again. Returns the unfollow.
     */
    private followAnnouncements(): () => void {
        return this.editor.onSessionChanged(({ previous, current }) => {
            if (previous === current) return;
            this.stopFollowingStoryChanges();
            this.stopFollowingStoryChanges = this.followStoryChanges(
                current.eventBus,
            );
            const gestureWasRunning =
                gestureTrackerOf(previous).isGestureRunning();
            this.stopFollowingSession();
            this.stopFollowingSession = this.followSession(current);
            this.reports.sessionReplaced({ gestureWasRunning });
        });
    }

    /** Returns the unfollow. */
    private followSession(session: EditorSession): () => void {
        const stopFollowingSelection = elementSnapshotsOf(
            session,
        ).onSelectionChanged(() => this.reports.selectionChanged());
        const stopFollowingGestures = gestureTrackerOf(
            session,
        ).onGestureChanged((running) => this.reports.gestureChanged(running));
        return () => {
            stopFollowingSelection();
            stopFollowingGestures();
        };
    }

    /**
     * After every listener of the default priority, so the editor has
     * reacted to the command before the host hears of it: a replay the
     * command ends has stopped (ADR EDT-4).
     */
    private followStoryChanges(eventBus: EventBus): () => void {
        const stops = [
            onEditorEvent(
                eventBus,
                "commandStack.changed",
                this.onCommandStackChanged,
                AFTER_THE_EDITOR,
            ),
            onEditorEvent(eventBus, "dst.iconSet.edited", () =>
                this.reports.storyChanged(),
            ),
        ];
        return () => stops.forEach((stop) => stop());
    }

    private readonly onCommandStackChanged: EditorEventListener<"commandStack.changed"> =
        (event) => {
            // Clearing the history is housekeeping, not a change of the story.
            if (event.trigger === "clear") {
                return;
            }
            this.reports.storyChanged();
        };
}

function elementSnapshotsOf(session: EditorSession): DiagramJsElementSnapshots {
    return session.diagram.get<DiagramJsElementSnapshots>(
        "domainStoryElementSnapshots",
    );
}

function gestureTrackerOf(session: EditorSession): GestureTracker {
    return session.diagram.get<GestureTracker>("gestureTracker");
}
