/** Whether a requested import runs within the call or waits for its turn. */
export type ImportTurn = "now" | "later";

/**
 * The imports of a collaborative client (ADR API-4). Owns three rules: one
 * import runs at a time, waiting imports run in call order, and nothing is
 * handed out once the client has closed. An import requested during a
 * delivery of the client's listeners waits, because the user action that
 * delivery belongs to has not finished yet.
 */
export class ImportQueue<Request extends object> {
    private readonly waiting: Request[] = [];
    private running = false;
    private closed = false;

    /** On "now" the import runs within the call; report its end through `finished()`. */
    request(request: Request, duringDelivery: boolean): ImportTurn {
        if (this.closed) {
            throw new Error("The import queue is closed");
        }
        if (duringDelivery || this.running || this.waiting.length > 0) {
            this.waiting.push(request);
            return "later";
        }
        this.running = true;
        return "now";
    }

    /** The next waiting import, once none runs; report its end through `finished()`. */
    takeNext(): Request | undefined {
        if (this.running) {
            return undefined;
        }
        const next = this.waiting.shift();
        this.running = next !== undefined;
        return next;
    }

    finished(): void {
        if (!this.running) {
            throw new Error("No import runs");
        }
        this.running = false;
    }

    /** The imports that still wait, in call order; none is handed out afterwards. */
    close(): Request[] {
        this.closed = true;
        return this.waiting.splice(0);
    }
}
