import type EventBus from "diagram-js/lib/core/EventBus";
import type { ElementLike } from "diagram-js/lib/core/Types";

import type { CompletingEventName } from "../../../shared/infrastructure/busEvents";
import {
    fireBusEvent,
    listen,
    type Unsubscribe,
} from "../../../shared/infrastructure/eventBusListeners";
import type { ViewportData } from "../../domain";
import type { ImportOutcome } from "../../domain/ports/EditorSessionPort";

/**
 * The events egon-core fires on an editor session's diagram-js event bus, and
 * the diagram-js events its adapters read, each with its payload. These are
 * infrastructure signals between diagram-js modules, not domain events: the
 * command stack stays the source of change (ADR ARC-7). Every one of them
 * completes (ADR ARC-10), so a host event never misses its trigger.
 */
export interface EditorEventMap {
    "commandStack.changed": {
        readonly trigger?: "execute" | "undo" | "redo" | "clear" | null;
    };
    "canvas.viewbox.changed": { readonly viewbox: ViewportData };
    "elements.changed": { readonly elements: readonly ElementLike[] };
    /** The icon set changed; a listener reads it from its service. */
    "dst.config.changed": Record<string, never>;
    /**
     * An icon-set edit changed the story document; it adds no command
     * (ADR ICO-6). Fires once the export already carries the change.
     */
    "dst.iconSet.edited": Record<string, never>;
    /** An import runs from here on; nothing has changed yet (ADR ARC-10). */
    "import.render.start": Record<string, never>;
    /** The import is over, its fit included, or was rejected with `error`. */
    "import.done": ImportOutcome;
    "dst.import.committed": Record<string, never>;
    "dst.import.repaired": {
        readonly removedConnections: readonly { readonly id: string }[];
    };
    /**
     * This editor session was promoted and is the one the user sees now
     * (ADR ARC-6). A session that is live from the start never hears it.
     */
    "dst.session.live": Record<string, never>;
    /**
     * The client's story became read-only or editable, once per real change,
     * after the gesture and the interaction the change ended (ADR EDT-11).
     */
    "dst.readOnly.changed": { readonly readOnly: boolean };
    "dst.colorPicker.requested": {
        readonly requestId: string;
        readonly elementIds: readonly string[];
        readonly color: string;
        readonly anchor?: { readonly x: number; readonly y: number };
    };
    "dst.colorPicker.closed": { readonly requestId: string };
}

export type EditorEventName = keyof EditorEventMap;

type Completing<Name extends CompletingEventName> = Name;

/**
 * Compiles only while every editor event completes, so the host events,
 * whose triggers are editor events, and `onEditorEvent` name only events
 * that reach every listener.
 */
export type EditorEventsComplete = Completing<EditorEventName>;

export type EditorEventListener<Name extends EditorEventName> = (
    event: EditorEventMap[Name],
) => void;

/**
 * `priority` as diagram-js takes it: higher runs first, 1000 by default. The
 * listener's value never reaches the bus (ADR ARC-10); the returned function
 * ends the registration.
 */
export function onEditorEvent<Name extends EditorEventName>(
    eventBus: EventBus,
    name: Name,
    listener: EditorEventListener<Name>,
    priority?: number,
): Unsubscribe {
    return listen(eventBus, name, listener, priority);
}

export function fireEditorEvent<Name extends EditorEventName>(
    eventBus: EventBus,
    name: Name,
    payload: EditorEventMap[Name],
): void {
    fireBusEvent(eventBus, name, payload);
}
