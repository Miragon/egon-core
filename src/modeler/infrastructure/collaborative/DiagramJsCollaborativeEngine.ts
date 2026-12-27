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
import { DiagramJsModelerAdapter } from "../DiagramJsModelerAdapter";
import { DiagramJsIconAdapter } from "../DiagramJsIconAdapter";
import { ColorPickerController } from "../../service/ColorPickerController";
import { postCommitErrorReporter } from "../postCommitErrorReporter";
import { createDefaultColorPickerProvider } from "../color-picker/DefaultColorPickerProvider";
import { hostOwnedHistoryKeysModule } from "../keyboard/HostOwnedHistoryKeys";
import { hostFreeAreaModule } from "../palette/hostFreeArea";
import {
    onEditorEvent,
    type EditorEventListener,
} from "../events/editorEvents";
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
}

/**
 * `EgonClient`'s engine for the collaborative client: the same adapters and
 * the same default color picker, plus a story change delivered synchronously
 * from the command stack and from icon-set edits (ADR ICO-6) instead of
 * through `story.changed`'s debounce. Its elements, selection and gestures
 * are those of the active editor session, and move with the announcement of
 * a promoted session (ADR ARC-6), which ADR ARC-8 keeps for its last
 * fallback and for an import inside a running command.
 */
export class DiagramJsCollaborativeEngine implements CollaborativeEnginePort {
    readonly extensionPorts: CollaborativeExtensionPorts;
    private readonly modelerAdapter: DiagramJsModelerAdapter;
    private readonly iconAdapter: DiagramJsIconAdapter;
    private readonly colorPickerController: ColorPickerController;
    private readonly storyListeners = new Set<() => void>();
    private readonly selectionListeners = new Set<() => void>();
    private readonly gestureListeners = new Set<(running: boolean) => void>();
    private readonly stopFollowingAnnouncements: () => void;
    private stopFollowingSession: () => void;
    private stopFollowingStoryChanges: () => void;
    private importing = false;
    private selectionReportWaits = false;
    private readonly afterImport: (() => void)[] = [];

    constructor(container: HTMLElement, options: CollaborativeEngineOptions) {
        this.modelerAdapter = new DiagramJsModelerAdapter(
            container,
            "100%",
            "100%",
            [
                ...(options.additionalModules ?? []),
                ...(options.undoRedoKeys ? [] : [hostOwnedHistoryKeysModule]),
                ...(options.readFreeArea
                    ? [hostFreeAreaModule(options.readFreeArea)]
                    : []),
            ],
        );
        // Only listener registrations follow, the icon adapter's included,
        // so no rollback of the adapter is needed: none of them can throw.
        const sessionOwner = this.modelerAdapter.getSessionOwner();
        this.iconAdapter = new DiagramJsIconAdapter(sessionOwner);
        this.extensionPorts = Object.freeze({
            icons: this.iconAdapter,
            labels: this.modelerAdapter,
            replay: this.modelerAdapter,
            visualExport: this.modelerAdapter,
        });
        this.colorPickerController = new ColorPickerController(
            this.modelerAdapter,
            createDefaultColorPickerProvider(container),
            postCommitErrorReporter,
        );
        this.stopFollowingStoryChanges = this.followStoryChanges(
            sessionOwner.getActiveSession().eventBus,
        );
        this.stopFollowingSession = this.followSession(
            sessionOwner.getActiveSession(),
        );
        // An import that takes the swap or the last fallback replaces the
        // session, and with it the command stack, the selection and the
        // gesture tracker (ADR ARC-8). A redraw in place keeps all three,
        // and its clear reported the selection already, so a selection
        // that was empty is not reported again.
        this.stopFollowingAnnouncements = sessionOwner.onSessionChanged(
            ({ previous, current }) => {
                if (previous === current) return;
                this.stopFollowingStoryChanges();
                this.stopFollowingStoryChanges = this.followStoryChanges(
                    current.eventBus,
                );
                this.moveToSession(previous, current);
            },
        );
    }

    runImport<Result extends { readonly warnings: readonly string[] }>(
        importStory: () => Result,
    ): Result {
        return this.modelerAdapter.runImport(importStory);
    }

    import(document: unknown): CollaborativeImportData {
        this.importing = true;
        let imported: CollaborativeImportData;
        try {
            // The parser reads every historical EGN shape, not only the v4
            // document the port's type names (ADR DOC-1).
            const read = this.modelerAdapter.replaceStory(
                document as DomainStoryDocument,
            );
            imported = {
                importedVersion: read.importedVersion,
                removedConnectionIds: [...read.removedConnectionIds],
            };
        } finally {
            this.importing = false;
            // Last, since a listener may destroy the engine.
            this.afterImport.splice(0).forEach((run) => run());
        }
        return imported;
    }

    export(): DomainStoryDocument {
        return this.modelerAdapter.export();
    }

    onStoryChanged(listener: () => void): () => void {
        this.storyListeners.add(listener);
        return () => {
            this.storyListeners.delete(listener);
        };
    }

    getViewport(): ViewportData {
        return this.modelerAdapter.getViewport();
    }

    setViewport(viewport: ViewportData): void {
        this.modelerAdapter.setViewport(viewport);
    }

    /**
     * A hidden host fits once it is shown, unless the host sets a view first,
     * and the insets are read then.
     */
    fitViewport(readInsets?: () => FreeAreaInsets | undefined): void {
        this.modelerAdapter.fitViewport(readInsets);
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
        this.selectionListeners.add(listener);
        return () => {
            this.selectionListeners.delete(listener);
        };
    }

    reveal(id: string): void {
        this.activeElements().reveal(id);
    }

    drawnContentBox(): ContentBoundsData | undefined {
        return this.activeElements().drawnContentBox();
    }

    isGestureRunning(): boolean {
        return gestureTrackerOf(this.activeSession()).isGestureRunning();
    }

    onGestureChanged(listener: (running: boolean) => void): () => void {
        this.gestureListeners.add(listener);
        return () => {
            this.gestureListeners.delete(listener);
        };
    }

    destroy(reportCleanupError?: (error: unknown) => void): void {
        this.stopFollowingAnnouncements();
        this.stopFollowingSession();
        this.selectionListeners.clear();
        this.gestureListeners.clear();
        this.afterImport.length = 0;
        this.selectionReportWaits = false;
        this.stopFollowingStoryChanges();
        this.storyListeners.clear();
        this.colorPickerController.destroy();
        // First, since the modeler adapter tears down the sessions it reads.
        this.iconAdapter.destroy();
        this.modelerAdapter.destroy(reportCleanupError);
    }

    private activeSession(): EditorSession {
        return this.modelerAdapter.getSessionOwner().getActiveSession();
    }

    private activeElements(): DiagramJsElementSnapshots {
        return elementSnapshotsOf(this.activeSession());
    }

    /** Returns the unfollow. */
    private followSession(session: EditorSession): () => void {
        const stopFollowingSelection = elementSnapshotsOf(
            session,
        ).onSelectionChanged(this.reportSelectionChanged);
        const stopFollowingGestures = gestureTrackerOf(
            session,
        ).onGestureChanged(this.deliverGestureChanged);
        return () => {
            stopFollowingSelection();
            stopFollowingGestures();
        };
    }

    /**
     * The new session starts with nothing selected and no gesture, and the
     * previous one ends its gesture when it is disposed, after this, by when
     * it reports to no one. So the change is reported here, once the import
     * has finished: a listener that reads the canvas then reads the new one,
     * one that imports again is not refused as a reentrant import, and one
     * that destroys the client does not tear it down in the middle of the
     * import.
     */
    private moveToSession(
        previous: EditorSession,
        current: EditorSession,
    ): void {
        const gestureEnded = gestureTrackerOf(previous).isGestureRunning();
        this.stopFollowingSession();
        this.stopFollowingSession = this.followSession(current);
        // The gesture ends first, as ADR ARC-8 cancels it before the clear
        // that empties the selection.
        if (gestureEnded) {
            this.whenImportHasDrawn(() => this.deliverGestureChanged(false));
        }
        this.reportSelectionChanged();
    }

    private whenImportHasDrawn(run: () => void): void {
        if (this.importing) {
            this.afterImport.push(run);
        } else {
            run();
        }
    }

    /**
     * An import applied in place empties the selection while it clears the
     * canvas (ADR ARC-8). The change is reported once the import has drawn
     * the story, for the reasons a promoted session reports it then.
     */
    private readonly reportSelectionChanged = (): void => {
        if (!this.importing) {
            this.deliverSelectionChanged();
        } else if (!this.selectionReportWaits) {
            this.selectionReportWaits = true;
            this.afterImport.push(this.deliverSelectionChanged);
        }
    };

    private readonly deliverSelectionChanged = (): void => {
        this.selectionReportWaits = false;
        [...this.selectionListeners].forEach((listener) => listener());
    };

    private readonly deliverGestureChanged = (running: boolean): void => {
        [...this.gestureListeners].forEach((listener) => listener(running));
    };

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
            onEditorEvent(
                eventBus,
                "dst.iconSet.edited",
                this.deliverStoryChanged,
            ),
        ];
        return () => stops.forEach((stop) => stop());
    }

    private readonly deliverStoryChanged = (): void => {
        [...this.storyListeners].forEach((listener) => listener());
    };

    private readonly onCommandStackChanged: EditorEventListener<"commandStack.changed"> =
        (event) => {
            // Clearing the history is housekeeping, not a change of the story.
            if (event.trigger === "clear") {
                return;
            }
            this.deliverStoryChanged();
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
