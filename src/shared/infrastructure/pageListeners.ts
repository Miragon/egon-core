import type EventBus from "diagram-js/lib/core/EventBus";

import { listenOnce, type Unsubscribe } from "./eventBusListeners";

/** Where a listener on the page is registered, as `addEventListener` takes it. */
export interface PageListenerOptions {
    readonly capture?: boolean;
}

/**
 * Listens on the page, a target that outlives the editor session such as the
 * document or the window, until the returned function is called or the
 * session is destroyed, whichever comes first (ADR ARC-6). The page keeps a
 * listener, and everything the listener refers to, for as long as the page
 * lives, so its removal must not wait for an event that only the end of an
 * interaction fires: a teardown ends the interaction without it.
 * `diagram.destroy` completes (ADR ARC-10), so no extension module can keep
 * the listener on the page.
 */
export function listenOnPage<K extends keyof WindowEventMap>(
    eventBus: EventBus,
    target: Document | Window,
    type: K,
    listener: (event: WindowEventMap[K]) => void,
    { capture = false }: PageListenerOptions = {},
): Unsubscribe {
    const registration = new AbortController();
    const stopWaiting = listenOnce(eventBus, "diagram.destroy", () =>
        registration.abort(),
    );
    target.addEventListener(type, listener as EventListener, {
        capture,
        signal: registration.signal,
    });
    return () => {
        stopWaiting();
        registration.abort();
    };
}
