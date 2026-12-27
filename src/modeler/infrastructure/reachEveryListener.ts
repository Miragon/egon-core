import type EventBus from "diagram-js/lib/core/EventBus";

import {
    listen,
    type CancelableEvent,
} from "../../shared/infrastructure/eventBusListeners";
import { reportPostCommitError } from "../../shared/infrastructure/reportError";

/**
 * Runs `fire`, whose events reach every listener although one of them
 * throws, and reports what they threw: a faulty extension module must
 * neither strand what the other services own at a teardown nor keep another
 * module from hearing that an import ended.
 */
export function reachEveryListener(
    eventBus: EventBus,
    fire: () => void,
    reportListenerError: (error: unknown) => void = reportPostCommitError,
): void {
    const errors: unknown[] = [];
    // Prevented, the error counts as handled: diagram-js goes on with the
    // next listener instead of rethrowing.
    const stopListening = listen(
        eventBus,
        "error",
        (event: CancelableEvent & { error: unknown }) => {
            errors.push(event.error);
            event.stopPropagation();
            event.preventDefault();
        },
    );
    try {
        fire();
    } catch (error) {
        errors.push(error);
    } finally {
        stopListening();
    }
    errors.forEach((error) => reportListenerError(error));
}
