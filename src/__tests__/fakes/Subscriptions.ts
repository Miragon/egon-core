/**
 * Port subscriptions with the semantics ADR API-2 promises hosts: one callback
 * subscribes once per event however often it is added, one removal is
 * enough, and an event name outside the closed set throws, so a misspelled
 * name in a spec fails instead of passing silently.
 */
export class Subscriptions<
    Events extends { [Name in keyof Events]: (...payload: never[]) => void },
> {
    private readonly listeners = new Map<keyof Events, Set<unknown>>();

    constructor(eventNames: readonly (keyof Events)[]) {
        eventNames.forEach((name) => this.listeners.set(name, new Set()));
    }

    add<Name extends keyof Events>(event: Name, callback: Events[Name]): void {
        this.listenersOf(event).add(callback);
    }

    remove<Name extends keyof Events>(
        event: Name,
        callback: Events[Name],
    ): void {
        this.listenersOf(event).delete(callback);
    }

    /** Delivers synchronously, to a copy, so a callback may unsubscribe. */
    emit<Name extends keyof Events>(
        event: Name,
        ...payload: Parameters<Events[Name]>
    ): void {
        [...this.listenersOf(event)].forEach((callback) =>
            (callback as (...args: Parameters<Events[Name]>) => void)(
                ...payload,
            ),
        );
    }

    count(event: keyof Events): number {
        return this.listenersOf(event).size;
    }

    private listenersOf(event: keyof Events): Set<unknown> {
        const callbacks = this.listeners.get(event);
        if (!callbacks) {
            throw new TypeError(`Unknown event: ${String(event)}`);
        }
        return callbacks;
    }
}

/**
 * One-shot failures a spec arms on a port method, as a broken adapter would.
 * A method armed twice fails twice, in the order the failures were armed.
 */
export class InjectedFailures<Method extends string> {
    private readonly armed = new Map<Method, readonly unknown[]>();

    failNext(method: Method, error: unknown): void {
        this.armed.set(method, [...(this.armed.get(method) ?? []), error]);
    }

    throwIfArmed(method: Method): void {
        const armed = this.armed.get(method);
        if (!armed) return;
        const [error, ...rest] = armed;
        if (rest.length > 0) this.armed.set(method, rest);
        else this.armed.delete(method);
        throw error;
    }
}
