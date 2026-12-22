import type EventBus from "diagram-js/lib/core/EventBus";

import { isCompletingEvent } from "./busEvents";

/**
 * Makes every event the core relies on reach all of its listeners on one
 * event bus (ADR ARC-10). diagram-js lets any listener end an event in
 * three ways: a returned value or `stopPropagation()` sets `cancelBubble`,
 * which skips every later listener, also when the same event object is
 * fired again under another name; `preventDefault()` makes `fire()` return
 * `false`; and `fire()` returns the value of the last listener, which
 * callers such as `Dragging` read as a cancel. While an event carries a
 * completing name, none of the three takes effect, and `report` hears its
 * name instead, once per name for this bus. Every other event keeps
 * diagram-js's semantics.
 *
 * It overrides `createEvent` and `fire` on this event bus object only,
 * never on diagram-js's prototype, so other editor sessions stay as they
 * are (ADR ARC-5). Install it before any module registers a listener.
 */
export function installCompletingEvents(
    eventBus: EventBus,
    report: (eventName: string) => void,
): void {
    const classified = new Map<string, boolean>();
    const completing = (name: unknown): name is string => {
        if (typeof name !== "string") {
            return false;
        }
        let verdict = classified.get(name);
        if (verdict === undefined) {
            verdict = isCompletingEvent(name);
            classified.set(name, verdict);
        }
        return verdict;
    };

    const reported = new Set<string>();
    const reportStop = (eventName: string): void => {
        if (reported.has(eventName)) {
            return;
        }
        reported.add(eventName);
        try {
            report(eventName);
        } catch {
            // The stop is ignored either way; a failing report must not
            // break the event the core relies on.
        }
    };

    const createEvent = eventBus.createEvent.bind(eventBus);
    const fire = eventBus.fire.bind(eventBus) as (
        ...args: unknown[]
    ) => unknown;

    eventBus.createEvent = (data: unknown) => {
        const event = createEvent(data);
        ignoreStopsWhileCompleting(
            event,
            "cancelBubble",
            completing,
            reportStop,
        );
        ignoreStopsWhileCompleting(
            event,
            "defaultPrevented",
            completing,
            reportStop,
        );
        return event;
    };

    eventBus.fire = (...args: unknown[]): unknown => {
        const result = fire(...args);
        return completing(nameFired(args[0])) ? undefined : result;
    };
}

/** `fire(type, …)` names the event first; `fire({ type }, …)` carries it. */
function nameFired(first: unknown): unknown {
    return typeof first === "object" && first !== null
        ? (first as { type?: unknown }).type
        : first;
}

/**
 * Reads `event.type` at each access, because diagram-js fires one event
 * object under several names and only swaps its type for each.
 */
function ignoreStopsWhileCompleting(
    event: object,
    flag: "cancelBubble" | "defaultPrevented",
    completing: (name: unknown) => name is string,
    reportStop: (eventName: string) => void,
): void {
    const typed = event as { type?: unknown } & Record<typeof flag, unknown>;
    let stored = typed[flag];
    Object.defineProperty(event, flag, {
        configurable: true,
        enumerable: true,
        get: () => (completing(typed.type) ? false : stored),
        set: (value: unknown) => {
            const type = typed.type;
            if (completing(type)) {
                if (value === true) {
                    reportStop(type);
                }
                return;
            }
            stored = value;
        },
    });
}
