/**
 * The one owner, per collaborative client, of whether a delivery of the
 * client's listeners is on the stack and whether the client is closed
 * (ADR API-4). Every listener set of the client delivers through it, so an
 * import or a destroy from any listener is seen. Owns two rules: a closed
 * client stays closed and starts no delivery, and no delivery ends that did
 * not start.
 */
export class ClientLifecycle {
    private deliveryDepth = 0;
    private isClosed = false;

    get closed(): boolean {
        return this.isClosed;
    }

    get delivering(): boolean {
        return this.deliveryDepth > 0;
    }

    /** `false` once closed: then nothing is delivered. */
    startDelivery(): boolean {
        if (this.isClosed) {
            return false;
        }
        this.deliveryDepth += 1;
        return true;
    }

    endDelivery(): void {
        if (this.deliveryDepth === 0) {
            throw new Error("No delivery of the client's listeners runs");
        }
        this.deliveryDepth -= 1;
    }

    /** `true` only for the call that closed it. */
    close(): boolean {
        if (this.isClosed) {
            return false;
        }
        this.isClosed = true;
        return true;
    }
}
