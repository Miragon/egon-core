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

/**
 * Aborts once the editor session is destroyed, for what ends with the
 * session but takes a signal rather than the session's event bus.
 */
export function untilDestroyed(eventBus: EventBus): AbortSignal {
    const session = new AbortController();
    listenOnce(eventBus, "diagram.destroy", () => session.abort());
    return session.signal;
}

/**
 * Observes changes to `target` until `signal` aborts (ADR ARC-6). An
 * observer of the page keeps its callback, and everything the callback
 * refers to, until it is disconnected, so its end is decided where it
 * begins, as a listener's is.
 */
export function observeMutations(
    target: Node,
    options: MutationObserverInit,
    onChange: () => void,
    signal: AbortSignal,
): void {
    if (signal.aborted) return;
    const observer = new MutationObserver(() => onChange());
    observer.observe(target, options);
    signal.addEventListener("abort", () => observer.disconnect(), {
        once: true,
    });
}

/**
 * Observes the size of `target` until `signal` aborts, with the
 * ResizeObserver of the window the target belongs to (ADR ARC-6). A window
 * without one, such as jsdom's, observes nothing.
 */
export function observeSize(
    target: Element,
    onResize: () => void,
    signal: AbortSignal,
): void {
    const Observer = target.ownerDocument.defaultView?.ResizeObserver;
    if (signal.aborted || Observer === undefined) return;
    const observer = new Observer(() => onResize());
    observer.observe(target);
    signal.addEventListener("abort", () => observer.disconnect(), {
        once: true,
    });
}
