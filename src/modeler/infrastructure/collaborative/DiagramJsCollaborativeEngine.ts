import type { ModuleDeclaration } from "didi";
import type EventBus from "diagram-js/lib/core/EventBus";

import type { CollaborativeEnginePort } from "../../domain/ports/CollaborativeEnginePort";
import type { ImportRepairData } from "../../domain/ports";
import type { DomainStoryDocument, ViewportData } from "../../domain";
import { DiagramJsModelerAdapter } from "../DiagramJsModelerAdapter";
import { ColorPickerController } from "../color-picker/ColorPickerController";
import { createDefaultColorPickerProvider } from "../color-picker/DefaultColorPickerProvider";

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

    constructor(
        container: HTMLElement,
        additionalModules: ModuleDeclaration[] = [],
    ) {
        this.modelerAdapter = new DiagramJsModelerAdapter(
            container,
            "100%",
            "100%",
            additionalModules,
        );
        try {
            const sessionOwner = this.modelerAdapter.getSessionOwner();
            this.colorPickerController = new ColorPickerController(
                this.modelerAdapter,
                createDefaultColorPickerProvider(container),
            );
            this.followStoryChanges(sessionOwner.getActiveSession().eventBus);
            // An import replaces the session, and with it the command stack.
            this.stopFollowingPromotions = sessionOwner.onPromotion(
                (previous, current) => {
                    previous.eventBus.off(
                        "commandStack.changed",
                        this.onCommandStackChanged,
                    );
                    this.followStoryChanges(current.eventBus);
                },
            );
        } catch (error) {
            this.modelerAdapter.destroy();
            throw error;
        }
    }

    import(document: unknown): ImportRepairData {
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
        return { removedConnectionIds };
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
    fitViewport(): void {
        // Any center object makes diagram-js centre the story.
        this.modelerAdapter
            .getSessionOwner()
            .getActiveSession()
            .canvas.zoom("fit-viewport", { x: 0, y: 0 });
    }

    destroy(): void {
        this.stopFollowingPromotions();
        this.modelerAdapter
            .getSessionOwner()
            .getActiveSession()
            .eventBus.off("commandStack.changed", this.onCommandStackChanged);
        this.storyListeners.clear();
        this.colorPickerController.destroy();
        this.modelerAdapter.destroy();
    }

    private followStoryChanges(eventBus: EventBus): void {
        eventBus.on("commandStack.changed", this.onCommandStackChanged);
    }

    private readonly onCommandStackChanged = (event: unknown): void => {
        // Clearing the history is housekeeping, not a change of the story.
        if ((event as { trigger?: string }).trigger === "clear") {
            return;
        }
        [...this.storyListeners].forEach((listener) => listener());
    };
}
