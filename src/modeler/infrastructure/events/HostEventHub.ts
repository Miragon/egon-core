import type EventBus from "diagram-js/lib/core/EventBus";

import {
    createDebouncedCallback,
    type DebouncedCallback,
} from "../../../shared/infrastructure/debounce";
import { reportPostCommitError } from "../../../shared/infrastructure/reportError";
import type { Unsubscribe } from "../../../shared/infrastructure/eventBusListeners";
import {
    onEditorEvent,
    type EditorEventMap,
    type EditorEventName,
} from "./editorEvents";

/** The editor events whose payload a channel of this event type can read. */
export type EditorEventsCarrying<Event> = {
    [Name in EditorEventName]: EditorEventMap[Name] extends Event
        ? Name
        : never;
}[EditorEventName];

/** One subscription's link from internal events to its host callback. */
export interface HostEventDelivery<Event> {
    /** `trigger` names the editor event; it is absent for a published event. */
    deliver(event: Event, trigger?: EditorEventName): void;
    /** Re-reads what the delivery compares against, after the session changed. */
    rebase?(): void;
}

/** How one host event is derived from the editor events of a session. */
export interface HostEventChannel<Callback, Event = unknown> {
    /** Empty for a channel its owner publishes to with `publish()`. */
    readonly triggers: readonly EditorEventsCarrying<Event>[];
    /** A debounced channel delivers a burst once, with its last event. */
    readonly debounced: boolean;
    connect(callback: Callback): HostEventDelivery<Event>;
}

export type HostEventChannels = Record<string, HostEventChannel<any, any>>;

type CallbackOf<Channel> =
    Channel extends HostEventChannel<infer Callback, any> ? Callback : never;

type EventOf<Channel> =
    Channel extends HostEventChannel<any, infer Event> ? Event : never;

interface Subscription {
    readonly delivery: HostEventDelivery<unknown>;
    readonly listeners: ReadonlyMap<EditorEventName, (event: unknown) => void>;
    readonly dispatch: (event: unknown, trigger?: EditorEventName) => void;
    readonly pending?: DebouncedCallback;
    /** The registrations on the current session's event bus. */
    readonly attached: Unsubscribe[];
}

/**
 * Owns the host's subscriptions to one client's events: one registry per host
 * event, keyed by callback identity (ADR API-2), debouncing, isolation of
 * failing host callbacks, and the move to a new editor session (ADR ARC-6).
 * It knows nothing about how sessions are made: its owner reports each new
 * session's event bus through `sessionChanged()`.
 */
export class HostEventHub<Channels extends HostEventChannels> {
    private readonly registries = new Map<string, Map<unknown, Subscription>>();

    constructor(
        private eventBus: EventBus,
        private readonly channels: Channels,
        private readonly debounceMs: number,
    ) {
        Object.keys(channels).forEach((name) =>
            this.registries.set(name, new Map()),
        );
    }

    /** A callback already subscribed to this host event is ignored. */
    subscribe<Name extends keyof Channels & string>(
        name: Name,
        callback: CallbackOf<Channels[Name]>,
    ): void {
        const registry = this.registryOf(name);
        if (registry.has(callback)) return;

        const channel = this.channels[name]!;
        const subscription = this.connect(channel, callback);
        registry.set(callback, subscription);
        this.attach(subscription);
    }

    /** Also cancels a pending debounced delivery. */
    unsubscribe<Name extends keyof Channels & string>(
        name: Name,
        callback: CallbackOf<Channels[Name]>,
    ): void {
        const registry = this.registryOf(name);
        const subscription = registry.get(callback);
        if (!subscription) return;

        this.detach(subscription);
        registry.delete(callback);
    }

    /** Delivers an event its owner produced itself, not one from the bus. */
    publish<Name extends keyof Channels & string>(
        name: Name,
        event: EventOf<Channels[Name]>,
    ): void {
        // Iterates the live registry, as the event bus does for its own
        // listeners: an off() from inside a callback takes effect at once.
        this.registryOf(name).forEach((subscription) =>
            subscription.dispatch(event),
        );
    }

    /**
     * Moves every subscription to the new session's event bus. Deliveries
     * still pending from the previous session no longer apply and are dropped.
     */
    sessionChanged(eventBus: EventBus): void {
        this.eachSubscription((subscription) => this.detach(subscription));
        this.eventBus = eventBus;
        this.eachSubscription((subscription) => {
            try {
                subscription.delivery.rebase?.();
            } catch (error) {
                reportPostCommitError(error);
            }
            this.attach(subscription);
        });
    }

    /** Must run before the session is destroyed: deliveries read its services. */
    destroy(): void {
        this.eachSubscription((subscription) => this.detach(subscription));
        this.registries.forEach((registry) => registry.clear());
    }

    private registryOf(name: string): Map<unknown, Subscription> {
        const registry = this.registries.get(name);
        if (!registry) {
            throw new TypeError(`Unknown host event: ${String(name)}`);
        }
        return registry;
    }

    private connect(
        channel: HostEventChannel<unknown, unknown>,
        callback: unknown,
    ): Subscription {
        const delivery = channel.connect(callback);
        const deliverSafely = (event: unknown, trigger?: EditorEventName) => {
            try {
                delivery.deliver(event, trigger);
            } catch (error) {
                reportPostCommitError(error);
            }
        };

        let dispatch = deliverSafely;
        let pending: DebouncedCallback | undefined;
        if (channel.debounced) {
            // One debouncer per subscription; one per event would never
            // coalesce. It delivers the last event of the burst.
            let last: { event: unknown; trigger?: EditorEventName } = {
                event: undefined,
            };
            const debounced = createDebouncedCallback(
                () => deliverSafely(last.event, last.trigger),
                this.debounceMs,
            );
            pending = debounced;
            dispatch = (event, trigger) => {
                last = { event, trigger };
                debounced();
            };
        }

        const listeners = new Map<EditorEventName, (event: unknown) => void>();
        channel.triggers.forEach((trigger) =>
            listeners.set(trigger, (event) => dispatch(event, trigger)),
        );
        return { delivery, listeners, dispatch, pending, attached: [] };
    }

    private attach(subscription: Subscription): void {
        subscription.listeners.forEach((listener, trigger) =>
            subscription.attached.push(
                onEditorEvent(this.eventBus, trigger, listener),
            ),
        );
    }

    private detach(subscription: Subscription): void {
        subscription.attached.splice(0).forEach((unsubscribe) => unsubscribe());
        // Cancel too, or an armed timer still calls the host after off().
        subscription.pending?.cancel();
    }

    private eachSubscription(visit: (subscription: Subscription) => void) {
        this.registries.forEach((registry) => registry.forEach(visit));
    }
}
