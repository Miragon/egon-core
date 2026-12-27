import CommandInterceptor from "diagram-js/lib/command/CommandInterceptor";
import type EventBus from "diagram-js/lib/core/EventBus";

import type { BusEventName, StoppableEventName } from "./busEvents";

/**
 * The one module through which egon-core listens on a diagram-js event bus
 * (ADR ARC-10). diagram-js reads anything a listener returns other than
 * `undefined` as "stop this event", and `false` as "cancel it". A forwarding
 * arrow such as `() => clipboard.clear()` hands the bus a value nobody
 * meant, and every later listener is skipped without a trace. Here the
 * value never reaches the bus: a listener stops or cancels an event only by
 * calling `event.stopPropagation()` or `event.preventDefault()`.
 */

/**
 * The bus is untyped: `E` is what the listener expects of the event, as with
 * diagram-js's own `on<T>`.
 */
export type BusListener<E> = (event: E) => void;

/** How a listener stops or cancels the event it hears. */
export interface CancelableEvent {
    /** No listener after this one hears the event. */
    stopPropagation(): void;
    /** The one who fired the event learns that it was cancelled. */
    preventDefault(): void;
}

/** Removes exactly the registration that returned it. */
export type Unsubscribe = () => void;

/**
 * `priority` as diagram-js takes it: higher runs first, 1000 by default. The
 * bus holds a wrapper, not the listener, so a registration ends through the
 * function returned here.
 */
export function listen<E>(
    eventBus: EventBus,
    names: BusEventName | readonly BusEventName[],
    listener: BusListener<E>,
    priority?: number,
): Unsubscribe {
    const events = eventNames(names);
    const quiet = quietly(listener);
    if (priority === undefined) {
        eventBus.on(events, quiet);
    } else {
        eventBus.on(events, priority, quiet);
    }
    return () => eventBus.off(events, quiet);
}

/** Like {@link listen}, for the first of the events only. */
export function listenOnce<E>(
    eventBus: EventBus,
    names: BusEventName | readonly BusEventName[],
    listener: BusListener<E>,
    priority?: number,
): Unsubscribe {
    const events = eventNames(names);
    const quiet = quietly(listener);
    if (priority === undefined) {
        eventBus.once(events, quiet);
    } else {
        eventBus.once(events, priority, quiet);
    }
    return () => eventBus.off(events, quiet);
}

function eventNames(
    names: BusEventName | readonly BusEventName[],
): string | string[] {
    return typeof names === "string" ? names : [...names];
}

function quietly<E>(listener: BusListener<E>): (event: unknown) => void {
    return (event) => {
        listener(event as E);
    };
}

/**
 * A command interceptor whose hooks cannot stop a command's events by
 * returning a value. Every hook method of diagram-js reaches the bus through
 * `on(events, hook, priority, handlerFn, unwrap, that)`, so wrapping the
 * handler there covers them all and leaves event naming and priority to
 * diagram-js. `canExecute` keeps its value: that is the verdict protocol of
 * diagram-js's rules.
 */
export class QuietCommandInterceptor extends CommandInterceptor {
    override on(...args: unknown[]): void {
        const handlerAt = args.findIndex((arg) => typeof arg === "function");
        if (args[1] !== "canExecute" && handlerAt >= 0) {
            const handler = args[handlerAt] as (
                ...hookArgs: unknown[]
            ) => unknown;
            args[handlerAt] = function (this: unknown, ...hookArgs: unknown[]) {
                handler.apply(this, hookArgs);
            };
        }
        (super.on as (...onArgs: unknown[]) => void).apply(this, args);
    }
}

/**
 * Fires an event the catalogue classifies (ADR ARC-10). The editor events
 * go through `fireEditorEvent`, which also checks their payload.
 */
export function fireBusEvent(
    eventBus: EventBus,
    name: BusEventName,
    payload?: object,
): void {
    // diagram-js hands every argument after the name on to each listener,
    // so an event without a payload is fired with the name alone.
    if (payload === undefined) {
        eventBus.fire(name);
    } else {
        eventBus.fire(name, payload);
    }
}

/**
 * Asks a question that an extension module may answer, as diagram-js asks
 * `contextPad.open.allowed`: `false` once a listener returned `false` or
 * prevented the default, `true` for every other answer and for none. Only a
 * stoppable name asks, because a completing event ignores what its listeners
 * answer (ADR ARC-10).
 */
export function askBusEvent(
    eventBus: EventBus,
    name: StoppableEventName,
    payload: object,
): boolean {
    return eventBus.fire(name, payload) !== false;
}
