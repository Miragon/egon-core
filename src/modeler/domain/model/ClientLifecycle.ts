/**
 * When a closing client tears its canvas down: `"now"`, `"deferred"` to the
 * next task, which comes after the delivery or method that runs has
 * returned, or `"none"` because an earlier close already decided.
 */
export type Teardown = "now" | "deferred" | "none";

/**
 * The one owner, per collaborative client, of whether a delivery of the
 * client's listeners or a method of the client is on the stack and whether
 * the client is closed (ADR API-4). Every listener set of the client
 * delivers through it, so an import or a destroy from any listener is seen.
 * Owns three rules: a closed client stays closed and starts no delivery, no
 * delivery or method ends that did not start, and the canvas is never torn
 * down while a delivery or a method runs, because diagram-js and the method
 * go on with it once the host's code has returned.
 */
export class ClientLifecycle {
    private deliveryDepth = 0;
    private methodDepth = 0;
    private isClosed = false;

    get closed(): boolean {
        return this.isClosed;
    }

    get delivering(): boolean {
        return this.deliveryDepth > 0;
    }

    /**
     * A delivery, or a question to the host's `freeArea`, starts; `false`
     * once closed: then nothing is delivered or asked.
     */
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

    /** A method of the client that may reach the host's code starts. */
    startMethod(): void {
        this.methodDepth += 1;
    }

    endMethod(): void {
        if (this.methodDepth === 0) {
            throw new Error("No method of the client runs");
        }
        this.methodDepth -= 1;
    }

    /** Only the call that closed it gets a teardown other than `"none"`. */
    close(): Teardown {
        if (this.isClosed) {
            return "none";
        }
        this.isClosed = true;
        return this.deliveryDepth > 0 || this.methodDepth > 0
            ? "deferred"
            : "now";
    }
}
