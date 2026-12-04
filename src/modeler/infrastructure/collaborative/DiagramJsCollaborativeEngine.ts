import type { ModuleDeclaration } from "didi";
import type EventBus from "diagram-js/lib/core/EventBus";

import type {
    CollaborativeEnginePort,
    CollaborativeImportData,
} from "../../domain/ports/CollaborativeEnginePort";
import type { ImportRepairData } from "../../domain/ports";
import type { DomainStoryDocument, ViewportData } from "../../domain";
import {
    canFitInto,
    fitIntoFreeArea,
    type FreeAreaInsets,
} from "../../domain/model/FreeArea";
import type { DomainStoryPropertiesService } from "../../service/DomainStoryPropertiesService";
import { DiagramJsModelerAdapter } from "../DiagramJsModelerAdapter";
import { ColorPickerController } from "../../service/ColorPickerController";
import { postCommitErrorReporter } from "../postCommitErrorReporter";
import { createDefaultColorPickerProvider } from "../color-picker/DefaultColorPickerProvider";
import { hostOwnedHistoryKeysModule } from "../keyboard/HostOwnedHistoryKeys";
import {
    offEditorEvent,
    onEditorEvent,
    type EditorEventListener,
} from "../events/editorEvents";

export interface CollaborativeEngineOptions {
    /** Extra diagram-js modules for every editor session. */
    readonly additionalModules?: ModuleDeclaration[];
    /**
     * `false` leaves the keys the canvas binds to undo and redo
     * (Cmd/Ctrl+Z, Cmd/Ctrl+Shift+Z, Cmd/Ctrl+Y and Cmd/Ctrl+Shift+Y) to the
     * host in every editor session.
     */
    readonly undoRedoKeys: boolean;
}

/**
 * `EgonClient`'s engine for the collaborative client: the same adapter and
 * the same default color picker, plus a story change delivered synchronously
 * from the command stack instead of through `story.changed`'s debounce.
 */
export class DiagramJsCollaborativeEngine implements CollaborativeEnginePort {
    private readonly modelerAdapter: DiagramJsModelerAdapter;
    private readonly colorPickerController: ColorPickerController;
    private readonly storyListeners = new Set<() => void>();
    private readonly stopFollowingPromotions: () => void;

    constructor(container: HTMLElement, options: CollaborativeEngineOptions) {
        this.modelerAdapter = new DiagramJsModelerAdapter(
            container,
            "100%",
            "100%",
            [
                ...(options.additionalModules ?? []),
                ...(options.undoRedoKeys ? [] : [hostOwnedHistoryKeysModule]),
            ],
        );
        // Only listener registrations follow, so no rollback of the adapter
        // is needed: none of them can throw.
        const sessionOwner = this.modelerAdapter.getSessionOwner();
        this.colorPickerController = new ColorPickerController(
            this.modelerAdapter,
            createDefaultColorPickerProvider(container),
            postCommitErrorReporter,
        );
        this.followStoryChanges(sessionOwner.getActiveSession().eventBus);
        // An import replaces the session, and with it the command stack.
        this.stopFollowingPromotions = sessionOwner.onPromotion(
            (previous, current) => {
                offEditorEvent(
                    previous.eventBus,
                    "commandStack.changed",
                    this.onCommandStackChanged,
                );
                this.followStoryChanges(current.eventBus);
            },
        );
    }

    import(document: unknown): CollaborativeImportData {
        let removedConnectionIds: string[] = [];
        const captureRepair = (repair: ImportRepairData): void => {
            removedConnectionIds = repair.removedConnectionIds;
        };
        this.modelerAdapter.onImportRepaired(captureRepair);
        try {
            // The parser reads every historical EGN shape, not only the v4
            // document the port's type names (ADR DOC-1).
            this.modelerAdapter.import(document as DomainStoryDocument);
        } finally {
            this.modelerAdapter.offImportRepaired(captureRepair);
        }
        return {
            removedConnectionIds,
            importedVersion: this.importedVersion(),
        };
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

    /** Unlike `fitToScreen()`, aligns nothing, so the story stays unchanged. */
    fitViewport(insets?: FreeAreaInsets): void {
        const { canvas } = this.modelerAdapter
            .getSessionOwner()
            .getActiveSession();
        const container = canvas.getSize();
        // diagram-js's own fit throws for a container without a size, and
        // the import has committed by now, so it must not reject (contract
        // law L7): the view stays as it is.
        if (!canFitInto(container)) {
            return;
        }
        const fitted =
            insets &&
            fitIntoFreeArea(container, insets, canvas.viewbox().inner);
        if (fitted) {
            canvas.viewbox(fitted);
            return;
        }
        // Any center object makes diagram-js centre the story.
        canvas.zoom("fit-viewport", { x: 0, y: 0 });
    }

    destroy(): void {
        this.stopFollowingPromotions();
        offEditorEvent(
            this.modelerAdapter.getSessionOwner().getActiveSession().eventBus,
            "commandStack.changed",
            this.onCommandStackChanged,
        );
        this.storyListeners.clear();
        this.colorPickerController.destroy();
        this.modelerAdapter.destroy();
    }

    /** The version the parser read, which the import stored for the export. */
    private importedVersion(): string {
        return this.modelerAdapter
            .getSessionOwner()
            .getActiveSession()
            .diagram.get<DomainStoryPropertiesService>(
                "domainStoryPropertiesService",
            )
            .getVersion();
    }

    private followStoryChanges(eventBus: EventBus): void {
        onEditorEvent(
            eventBus,
            "commandStack.changed",
            this.onCommandStackChanged,
        );
    }

    private readonly onCommandStackChanged: EditorEventListener<"commandStack.changed"> =
        (event) => {
            // Clearing the history is housekeeping, not a change of the story.
            if (event.trigger === "clear") {
                return;
            }
            [...this.storyListeners].forEach((listener) => listener());
        };
}
