/** Window every adapter collapses host-facing event bursts into. */
export const DEFAULT_DEBOUNCE_MS = 100;

/**
 * Internal, test-only didi config token for that window. It stays out of
 * `EgonClientConfig`: the browser test harness overrides it, so specs can
 * flush host callbacks instead of sleeping through the window (ADR TST-2).
 */
export const HOST_EVENT_DEBOUNCE_CONFIG = "config.domainStoryHostEvents";

interface HostEventDebounceConfig {
    debounceMs?: unknown;
}

/** The configured window, or the default when it is absent or unusable. */
export function hostEventDebounceMs(injector: {
    get<T>(token: string): T;
}): number {
    const configured = injector.get<HostEventDebounceConfig | undefined>(
        HOST_EVENT_DEBOUNCE_CONFIG,
    )?.debounceMs;
    return typeof configured === "number" &&
        Number.isFinite(configured) &&
        configured >= 0
        ? configured
        : DEFAULT_DEBOUNCE_MS;
}

/** `cancel()` lets teardown stop a pending delivery. */
export interface DebouncedCallback {
    (event?: unknown): void;
    cancel(): void;
}

/**
 * Delivers a burst once, `delayMs` after the last call, with that call's
 * payload. Build it once per subscription: a fresh debouncer per event
 * coalesces nothing.
 */
export function createDebouncedCallback(
    callback: (event?: unknown) => void,
    delayMs: number = DEFAULT_DEBOUNCE_MS,
): DebouncedCallback {
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const debounced = (event?: unknown): void => {
        if (timeoutId) clearTimeout(timeoutId);
        // Nulled from inside the timer body so a cancel() after delivery is a
        // no-op rather than clearing an already-fired handle.
        timeoutId = setTimeout(() => {
            timeoutId = null;
            callback(event);
        }, delayMs);
    };

    debounced.cancel = (): void => {
        if (timeoutId) clearTimeout(timeoutId);
        timeoutId = null;
    };

    return debounced;
}
