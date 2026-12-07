import type EventBus from "diagram-js/lib/core/EventBus";
import type { EventBusEventCallback } from "diagram-js/lib/core/EventBus";
import type { ElementLike } from "diagram-js/lib/core/Types";

import type { IconSet } from "../../../iconSet/domain/IconTypes";
import type { ViewportData } from "../../domain";

/**
 * The events egon-core fires on an editor session's diagram-js event bus, and
 * the diagram-js events its adapters read, each with its payload. These are
 * infrastructure signals between diagram-js modules, not domain events: the
 * command stack stays the source of change (ADR ARC-7).
 */
export interface EditorEventMap {
    "commandStack.changed": {
        readonly trigger?: "execute" | "undo" | "redo" | "clear" | null;
    };
    "canvas.viewbox.changed": { readonly viewbox: ViewportData };
    "elements.changed": { readonly elements: readonly ElementLike[] };
    "dst.config.changed": { readonly iconSet?: IconSet };
    /**
     * An icon-set edit changed the story document; it adds no command
     * (ADR ICO-6). Fires once the export already carries the change.
     */
    "dst.iconSet.edited": Record<string, never>;
    "dst.import.committed": Record<string, never>;
    "dst.import.repaired": {
        readonly removedConnections: readonly { readonly id: string }[];
    };
    "dst.colorPicker.requested": {
        readonly requestId: string;
        readonly elementIds: readonly string[];
        readonly color: string;
        readonly anchor?: { readonly x: number; readonly y: number };
    };
    "dst.colorPicker.closed": { readonly requestId: string };
}

export type EditorEventName = keyof EditorEventMap;

export type EditorEventListener<Name extends EditorEventName> = (
    event: EditorEventMap[Name],
) => void;

/** `priority` as diagram-js takes it: higher runs first, 1000 by default. */
export function onEditorEvent<Name extends EditorEventName>(
    eventBus: EventBus,
    name: Name,
    listener: EditorEventListener<Name>,
    priority?: number,
): void {
    if (priority === undefined) {
        eventBus.on<EditorEventMap[Name]>(name, listener);
    } else {
        eventBus.on<EditorEventMap[Name]>(name, priority, listener);
    }
}

export function offEditorEvent<Name extends EditorEventName>(
    eventBus: EventBus,
    name: Name,
    listener: EditorEventListener<Name>,
): void {
    // diagram-js removes a listener by identity whatever its payload, but
    // types `off` for a listener that accepts any event. This is the one
    // place the typed listener is widened back to that.
    eventBus.off(name, listener as unknown as EventBusEventCallback<unknown>);
}

export function fireEditorEvent<Name extends EditorEventName>(
    eventBus: EventBus,
    name: Name,
    payload: EditorEventMap[Name],
): void {
    eventBus.fire(name, payload);
}
