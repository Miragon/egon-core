import type Diagram from "diagram-js";
import type EventBus from "diagram-js/lib/core/EventBus";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type { ElementLike } from "diagram-js/lib/model/Types";

import type { StoryGraphPort } from "../../../story/domain/ports/StoryGraphPort";
import {
    createReplayStory,
    replayStepAt,
    type ReplayStartOptions,
    type ReplayState,
    type ReplayStory,
} from "../../../story/domain/replay";
import { ColorPickerCoordinator } from "../color-picker/ColorPickerCoordinator";
import type { Unsubscribe } from "../../../shared/infrastructure/eventBusListeners";
import { onEditorEvent } from "../events/editorEvents";

const HIDDEN_MARKER = "egon-replay-hidden";
const CURRENT_MARKER = "egon-replay-current";

/** The services of one editor session that a replay reads and marks. */
export interface ReplaySessionServices {
    readonly eventBus: EventBus;
    readonly elementRegistry: ElementRegistry;
    readonly storyGraph: StoryGraphPort;
    /**
     * The transient UI a replay start closes. Each may be missing from a
     * session whose host replaced the module that provides it.
     */
    readonly directEditing?: { isActive?(): boolean; cancel(): void } | null;
    readonly contextPad?: { close?(): void } | null;
    readonly selection?: { select?(elements: ElementLike[]): void } | null;
    readonly colorPicker?: ColorPickerCoordinator | null;
    readonly activityPopup?: { close(): void } | null;
}

/** Resolves what a replay needs from one editor session's injector. */
export function replaySessionServices(diagram: Diagram): ReplaySessionServices {
    return {
        eventBus: diagram.get<EventBus>("eventBus"),
        elementRegistry: diagram.get<ElementRegistry>("elementRegistry"),
        storyGraph: diagram.get<StoryGraphPort>("domainStoryGraph"),
        directEditing: diagram.get("directEditing", false),
        contextPad: diagram.get("contextPad", false),
        selection: diagram.get("selection", false),
        colorPicker: diagram.get<ColorPickerCoordinator>(
            "domainStoryColorPickerCoordinator",
            false,
        ),
        activityPopup: diagram.get("domainStoryNumberingUi", false),
    };
}

function noReplayStory(): ReplayStory {
    return { steps: [], firstStepOf: new Map(), groupElementIds: [] };
}

/** Instance-scoped replay state and diagram-js presentation translation. */
export class ReplayController {
    private story = noReplayStory();
    private active = false;
    private stepIndex: number | null = null;
    private hasGroups = false;
    private showGroups = false;
    private destroyed = false;
    private stopCommandListening: Unsubscribe | undefined;
    private readonly eventBus: EventBus;
    private readonly registry: ElementRegistry;
    private readonly commandChanged = () => {
        if (this.active) this.stop();
    };

    constructor(
        private readonly services: ReplaySessionServices,
        private readonly changed: (state: ReplayState) => void,
        initialShowGroups = false,
    ) {
        this.showGroups = initialShowGroups;
        this.eventBus = services.eventBus;
        this.registry = services.elementRegistry;
    }

    getState(): ReplayState {
        return {
            active: this.active,
            stepIndex: this.active ? this.stepIndex : null,
            stepCount: this.story.steps.length,
            sequenceNumber:
                this.active && this.stepIndex !== null
                    ? (this.story.steps[this.stepIndex]?.sequenceNumber ?? null)
                    : null,
            hasGroups: this.hasGroups,
            showGroups: this.showGroups,
        };
    }

    start(options: ReplayStartOptions = {}): ReplayState {
        const previous = this.getState();
        if (options.showGroups !== undefined) {
            this.showGroups = options.showGroups;
        }

        this.story = createReplayStory(this.services.storyGraph.storyGraph());
        this.hasGroups = this.story.groupElementIds.length > 0;
        this.closeTransientUi();

        this.active = this.story.steps.length > 0;
        this.stepIndex = this.active ? 0 : null;
        if (this.active) {
            this.listenForCommands();
            this.present();
        } else {
            this.stopListeningForCommands();
            this.clearPresentation();
        }
        return this.publishIfChanged(previous);
    }

    stop(): ReplayState {
        const previous = this.getState();
        const wasActive = this.active;
        this.active = false;
        this.stepIndex = null;
        this.story = noReplayStory();
        this.stopListeningForCommands();
        if (wasActive) this.clearPresentation();
        return this.publishIfChanged(previous);
    }

    next(): ReplayState {
        return this.seek((this.stepIndex ?? 0) + 1);
    }

    previous(): ReplayState {
        return this.seek((this.stepIndex ?? 0) - 1);
    }

    seek(index: number): ReplayState {
        if (!Number.isFinite(index)) {
            throw new RangeError("Replay step index must be finite");
        }
        const previous = this.getState();
        if (this.active && this.story.steps.length > 0) {
            this.stepIndex = Math.min(
                this.story.steps.length - 1,
                Math.max(0, Math.trunc(index)),
            );
            this.present();
        }
        return this.publishIfChanged(previous);
    }

    setShowGroups(value: boolean): ReplayState {
        const previous = this.getState();
        this.showGroups = value;
        if (this.active) this.present();
        return this.publishIfChanged(previous);
    }

    destroy(): void {
        if (this.destroyed) return;
        this.destroyed = true;
        this.stopListeningForCommands();
        if (this.active) this.clearPresentation();
    }

    private present(): void {
        const step = replayStepAt(this.story, this.stepIndex ?? 0);
        const visible = new Set(step.visibleElementIds);
        const highlighted = new Set(step.highlightedElementIds);
        const replayGroups = new Set(this.story.groupElementIds);

        for (const element of this.elements()) {
            if (!element?.id || !element.businessObject) continue;
            const labelTarget = element["labelTarget"] as
                ElementLike | undefined;
            const targetId = labelTarget?.id ?? element.id;
            const group = replayGroups.has(element.id);
            const isVisible = group
                ? this.showGroups && replayGroups.has(element.id)
                : visible.has(targetId);
            this.mark(element, HIDDEN_MARKER, !isVisible);
            this.mark(
                element,
                CURRENT_MARKER,
                isVisible && highlighted.has(targetId),
            );
        }
    }

    private clearPresentation(): void {
        for (const element of this.elements()) {
            if (!element?.id || !element.businessObject) continue;
            this.mark(element, HIDDEN_MARKER, false);
            this.mark(element, CURRENT_MARKER, false);
        }
    }

    /**
     * Writes the class onto the element's own graphics, not through
     * diagram-js's markers: diagram-js answers every marker change on a
     * connection by looking through the bendpoints of all connections, so a
     * replay that marked every element took time quadratic in the
     * connections (ADR ARC-11). A class already in place stays untouched, so
     * a replay step changes only the elements whose presentation changes.
     */
    private mark(element: ElementLike, marker: string, enabled: boolean) {
        this.registry.getGraphics(element)?.classList.toggle(marker, enabled);
    }

    private closeTransientUi(): void {
        const {
            directEditing,
            contextPad,
            selection,
            colorPicker,
            activityPopup,
        } = this.services;
        if (directEditing?.isActive?.()) directEditing.cancel();
        contextPad?.close?.();
        selection?.select?.([]);
        colorPicker?.cancelActive();
        // Its next outside click would commit it, and that command would
        // end the replay just started.
        activityPopup?.close();
    }

    private elements(): ElementLike[] {
        return typeof this.registry.getAll === "function"
            ? this.registry.getAll()
            : [];
    }

    private listenForCommands(): void {
        this.stopCommandListening ??= onEditorEvent(
            this.eventBus,
            "commandStack.changed",
            this.commandChanged,
        );
    }

    private stopListeningForCommands(): void {
        this.stopCommandListening?.();
        this.stopCommandListening = undefined;
    }

    private publishIfChanged(previous: ReplayState): ReplayState {
        const current = this.getState();
        if (JSON.stringify(previous) !== JSON.stringify(current)) {
            this.changed(current);
        }
        return current;
    }
}
