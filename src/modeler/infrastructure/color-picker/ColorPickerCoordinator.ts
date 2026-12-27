import type CommandStack from "diagram-js/lib/command/CommandStack";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type EventBus from "diagram-js/lib/core/EventBus";
import type Selection from "diagram-js/lib/features/selection/Selection";
import type { Element } from "diagram-js/lib/model/Types";
import { Ids } from "ids";

import {
    hexToRGBA,
    isHexWithAlpha,
} from "../../../shared/domain/colorConverter";
import {
    colorIncludesIncomingConnection,
    colorToStore,
    decideRecoloring,
    DEFAULT_COLOR,
    type RecolorTarget,
} from "../../../story/domain/color";
import { reportPostCommitError } from "../../../shared/infrastructure/reportError";
import type { EditorReadOnly } from "../read-only/EditorReadOnly";
import { ColorPickerPreviewState } from "./ColorPickerPreviewState";
import { fireEditorEvent } from "../events/editorEvents";
import {
    fireBusEvent,
    listen,
} from "../../../shared/infrastructure/eventBusListeners";

interface ActiveColorPickerRequest {
    readonly id: string;
    readonly elements: readonly Element[];
    readonly elementIds: readonly string[];
}

interface ViewportAnchor {
    readonly x: number;
    readonly y: number;
}

/** Owns the color-picker request active in one diagram-js editor session. */
export class ColorPickerCoordinator {
    static $inject: string[] = [
        "eventBus",
        "elementRegistry",
        "selection",
        "commandStack",
        "domainStoryColorPickerPreviewState",
        "editorReadOnly",
    ];

    private readonly ids = new Ids();
    private active?: ActiveColorPickerRequest;
    private destroyed = false;

    constructor(
        private readonly eventBus: EventBus,
        private readonly elementRegistry: ElementRegistry,
        private readonly selection: Selection,
        private readonly commandStack: CommandStack,
        private readonly previewState: ColorPickerPreviewState,
        private readonly readOnly: EditorReadOnly,
    ) {
        listen(eventBus, "selection.changed", () => this.cancelActive());
        listen(eventBus, "contextPad.close", () => this.cancelActive());
        listen(eventBus, ["commandStack.execute", "commandStack.revert"], () =>
            this.cancelActive(),
        );
        listen(eventBus, ["shape.remove", "connection.remove"], () =>
            this.cancelActive(),
        );
        listen(eventBus, "diagram.destroy", () => {
            this.destroyed = true;
            this.active = undefined;
            this.previewState.clear();
        });
    }

    request(
        target: Element | Element[],
        anchor: ViewportAnchor = { x: 0, y: 0 },
    ): boolean {
        if (this.destroyed || this.readOnly.current) return false;

        const elements = (Array.isArray(target) ? target : [target]).slice();
        const elementIds = elements.map(({ id }) => id);
        if (!elements.length || !this.isValidSnapshot({ elements, elementIds }))
            return false;

        this.cancelActive();
        const request: ActiveColorPickerRequest = {
            id: this.ids.next(),
            elements,
            elementIds,
        };
        this.active = request;

        let color = DEFAULT_COLOR;
        if (elements.length === 1) {
            color = elements[0].businessObject.pickedColor ?? color;
            if (isHexWithAlpha(color)) color = hexToRGBA(color);
        }

        fireEditorEvent(this.eventBus, "dst.colorPicker.requested", {
            requestId: request.id,
            elementIds: [...request.elementIds],
            color,
            anchor: { ...anchor },
        });
        return true;
    }

    preview(requestId: string, color: string): boolean {
        const request = this.accept(requestId);
        if (!request) return false;

        const entries: [Element, string][] = [];
        request.elements.forEach((element) => {
            const previewColor = this.convertForElement(element, color);
            entries.push([element, previewColor]);
            if (colorIncludesIncomingConnection(element.businessObject.type)) {
                for (const connection of element.incoming) {
                    entries.push([connection, previewColor]);
                }
            }
        });
        this.repaint(this.previewState.replace(entries));
        return true;
    }

    confirm(requestId: string, color: string): boolean {
        const request = this.accept(requestId);
        if (!request) return false;

        // Retire before executing: command-stack lifecycle events invalidate
        // open pickers, but these commands are the completion of this request.
        this.active = undefined;

        try {
            this.repaint(this.previewState.clear());
            this.recolor(request.elements, color);
        } finally {
            this.notifyClosed(request.id);
        }
        return true;
    }

    cancel(requestId: string): boolean {
        if (this.destroyed || this.active?.id !== requestId) return false;
        this.finishCancellation(this.active);
        return true;
    }

    cancelActive(): void {
        if (!this.active) return;
        this.finishCancellation(this.active);
    }

    private accept(requestId: string): ActiveColorPickerRequest | undefined {
        if (this.destroyed || this.active?.id !== requestId) return undefined;
        if (!this.isValidSnapshot(this.active)) {
            this.finishCancellation(this.active);
            return undefined;
        }
        return this.active;
    }

    private isValidSnapshot(
        request: Pick<ActiveColorPickerRequest, "elements" | "elementIds">,
    ): boolean {
        const selected = this.selection.get();
        return (
            selected.length === request.elements.length &&
            request.elements.every(
                (element, index) =>
                    element.id === request.elementIds[index] &&
                    this.elementRegistry.get(request.elementIds[index]) ===
                        element &&
                    selected.includes(element),
            )
        );
    }

    /** One undo step for the whole recolor, none when nothing changes (ADR EDT-5). */
    private recolor(elements: readonly Element[], color: string): void {
        const elementsById = new Map(
            elements.map((element) => [element.id, element]),
        );
        const recolorings = decideRecoloring(
            elements.map((element) => this.recolorTarget(element)),
            color,
        ).map(({ id, color: newColor }) => ({
            element: elementsById.get(id)!,
            newColor,
        }));
        if (recolorings.length === 0) return;
        this.commandStack.execute("elements.colorChange", { recolorings });
    }

    private recolorTarget(element: Element): RecolorTarget {
        return {
            id: element.id,
            type: element.businessObject.type,
            color: element.businessObject.pickedColor,
            incomingConnections: element.incoming.map((connection) => ({
                color: connection.businessObject.pickedColor,
            })),
        };
    }

    private convertForElement(element: Element, color: string): string {
        return colorToStore(element.businessObject.pickedColor, color);
    }

    private finishCancellation(request: ActiveColorPickerRequest): void {
        if (this.active !== request) return;
        this.active = undefined;
        this.repaint(this.previewState.clear());
        this.notifyClosed(request.id);
    }

    private repaint(elements: readonly Element[]): void {
        elements.forEach((element) => {
            try {
                fireBusEvent(this.eventBus, "element.changed", { element });
            } catch (error) {
                reportPostCommitError(error);
            }
        });
    }

    private notifyClosed(requestId: string): void {
        if (!this.destroyed) {
            fireEditorEvent(this.eventBus, "dst.colorPicker.closed", {
                requestId,
            });
        }
    }
}
