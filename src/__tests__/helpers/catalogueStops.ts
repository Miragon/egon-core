import EventBus from "diagram-js/lib/core/EventBus";

import { isCompletingEvent } from "../../shared/infrastructure/busEvents";

/**
 * Watches every diagram-js event bus of the browser tier for a listener
 * that stops an event the core relies on (ADR ARC-10). The installer of
 * completing events ignores such a stop and reports it, so a stop by
 * diagram-js or by the core itself would go unseen wherever a spec stubs
 * the report away. A spec may stop one on purpose, to check that the
 * event completes anyway; every other stop is one that diagram-js or the
 * core makes, and the browser project's setup fails the spec for it.
 *
 * It patches diagram-js's `EventBus` prototype, which only the tests do:
 * production code installs its guard on each bus object (ADR ARC-5).
 */

interface BusListener {
    readonly callback: unknown;
}

interface BusEvent {
    type?: unknown;
}

type EventBusInternals = {
    _addListener(event: string, listener: BusListener): void;
    _invokeListener(
        event: BusEvent,
        args: unknown[],
        listener: BusListener,
    ): unknown;
};

/** The two flags that stop an event, and what setting each one does. */
const STOPPING_FLAGS = {
    cancelBubble: "stopped the propagation",
    defaultPrevented: "prevented the default",
} as const;

/** What the running listener of an event did to it. */
interface Invocation {
    readonly type: string;
    how?: string;
}

/** The registration frames a stack holds at most. */
const REGISTRATION_FRAMES = 30;

/**
 * Frames that only hand a registration on: the event bus itself, diagram-js's
 * command interceptor, the loops they register in, the core's listener
 * module and this guard. diagram-js may be served file by file or bundled
 * into chunks, so a frame is known by its file or by its function.
 */
const HANDING_ON: readonly RegExp[] = [
    /[/_]EventBus\.js\b/,
    /[/_]CommandInterceptor\.js\b/,
    /\bat (?:\S+\.)?CommandInterceptor\.\S+ /,
    /\.hookFn \[as \w+\] /,
    /[/_]min-dash(?:\.js\b|\/)/,
    /\(<anonymous>\)$/,
    /\/src\/shared\/infrastructure\/eventBusListeners\.ts\b/,
    /\/src\/__tests__\/helpers\/catalogueStops\.ts\b/,
];

/** A file that only specs load. */
const SPEC_FILE = /\/src\/(?:.+\/)?__tests__\/|\.spec\.ts\b/;

/**
 * Whether the frame that registered a listener, the first below the ones
 * that hand a registration on, lies in a file that only specs load.
 */
export function registeredInASpec(stack: string): boolean {
    const registrar = stack
        .split("\n")
        .slice(1)
        .find((frame) => !HANDING_ON.some((pattern) => pattern.test(frame)));
    return registrar !== undefined && SPEC_FILE.test(registrar);
}

const registrations = new WeakMap<BusListener, Error>();
const running = new WeakMap<BusEvent, Invocation>();
const observed = new WeakSet<BusEvent>();
const stops: string[] = [];
const verdicts = new Map<string, boolean>();
let watching = false;

function relied(type: unknown): type is string {
    if (typeof type !== "string") return false;
    let verdict = verdicts.get(type);
    if (verdict === undefined) {
        verdict = isCompletingEvent(type);
        verdicts.set(type, verdict);
    }
    return verdict;
}

/**
 * Hears every write of the two flags that stop an event: by
 * `stopPropagation()`, by `preventDefault()`, by the bus for a returned
 * value or by a listener itself. Each flag goes on behaving as before, so
 * one that the installer of completing events defines still ignores the
 * stop.
 */
function observeFlags(event: BusEvent): void {
    if (observed.has(event)) return;
    observed.add(event);
    for (const [flag, how] of Object.entries(STOPPING_FLAGS)) {
        const own = Object.getOwnPropertyDescriptor(event, flag);
        let stored: unknown = own?.value;
        Object.defineProperty(event, flag, {
            configurable: true,
            enumerable: true,
            get: own?.get ?? (() => stored),
            set: (value: unknown) => {
                const invocation = running.get(event);
                // diagram-js fires one event object again under another name
                // from inside a listener; a stop then belongs to that name.
                if (value && invocation && event.type === invocation.type) {
                    invocation.how ??= how;
                }
                if (own?.set) {
                    own.set(value);
                } else {
                    stored = value;
                }
            },
        });
    }
}

/** Starts watching; a second call changes nothing. */
export function watchCatalogueStops(): void {
    if (watching) return;
    watching = true;
    const bus = EventBus.prototype as unknown as EventBusInternals;
    const addListener = bus._addListener;
    const invokeListener = bus._invokeListener;

    bus._addListener = function (event, listener) {
        if (relied(event)) {
            const limit = Error.stackTraceLimit;
            Error.stackTraceLimit = REGISTRATION_FRAMES;
            registrations.set(listener, new Error());
            Error.stackTraceLimit = limit;
        }
        return addListener.call(this, event, listener);
    };

    bus._invokeListener = function (event, args, listener) {
        const type = event.type;
        if (!relied(type)) {
            return invokeListener.call(this, event, args, listener);
        }
        observeFlags(event);
        const outer = running.get(event);
        const invocation: Invocation = { type };
        running.set(event, invocation);
        let returned: unknown;
        try {
            returned = invokeListener.call(this, event, args, listener);
            return returned;
        } finally {
            if (outer) {
                running.set(event, outer);
            } else {
                running.delete(event);
            }
            // Also for a listener that stops the event and then throws.
            const how =
                returned !== undefined ? "returned a value" : invocation.how;
            const registration = registrations.get(listener)?.stack ?? "";
            if (how !== undefined && !registeredInASpec(registration)) {
                stops.push(
                    `a listener ${how} on ${type}; it was registered\n${registration}`,
                );
            }
        }
    };
}

/** The stops seen since the last call, by listeners no spec registered. */
export function takeCatalogueStopsOutsideSpecs(): string[] {
    return stops.splice(0);
}
