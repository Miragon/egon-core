import type { ClientLifecycle } from "../domain/model/ClientLifecycle";

/**
 * One listener set of a collaborative client. Every set of the client
 * delivers through the client's one `ClientLifecycle`, so an import or a
 * destroy from any listener sees that a delivery is on the stack (ADR API-4).
 */
export class HostListeners<Args extends unknown[]> {
    private readonly listeners = new Set<(...args: Args) => void>();

    constructor(
        private readonly lifecycle: ClientLifecycle,
        private readonly reportError: (error: unknown) => void,
    ) {}

    add(listener: (...args: Args) => void): () => void {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    }

    clear(): void {
        this.listeners.clear();
    }

    deliver(...args: Args): void {
        if (!this.lifecycle.startDelivery()) {
            return;
        }
        try {
            for (const listener of [...this.listeners]) {
                // An earlier listener may have destroyed the client or
                // unsubscribed this one.
                if (this.lifecycle.closed) {
                    return;
                }
                if (!this.listeners.has(listener)) {
                    continue;
                }
                try {
                    listener(...args);
                } catch (error) {
                    this.reportError(error);
                }
            }
        } finally {
            this.lifecycle.endDelivery();
        }
    }
}
