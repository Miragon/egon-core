/** Whether a requested import runs within the call or waits for its turn. */
export type ImportTurn = "now" | "later";

/**
 * The imports of a collaborative client (ADR API-4). Owns four rules: one
 * import runs at a time, waiting imports run in call order, nothing is
 * handed out once the queue has closed, and the imports a close refuses
 * settle after the import that runs, so the Promises keep their call order.
 * An import requested during a delivery of the client's listeners waits,
 * because the user action that delivery belongs to has not finished yet.
 */
export class ImportQueue<Request extends object> {
    private readonly waiting: Request[] = [];
    private importRunning = false;
    private closed = false;

    /** From an import's turn until `finished()` reports its end. */
    get running(): boolean {
        return this.importRunning;
    }

    /** On "now" the import runs within the call; report its end through `finished()`. */
    request(request: Request, duringDelivery: boolean): ImportTurn {
        if (this.closed) {
            throw new Error("The import queue is closed");
        }
        if (duringDelivery || this.importRunning || this.waiting.length > 0) {
            this.waiting.push(request);
            return "later";
        }
        this.importRunning = true;
        return "now";
    }

    /** The next waiting import, once none runs; report its end through `finished()`. */
    takeNext(): Request | undefined {
        if (this.importRunning) {
            return undefined;
        }
        const next = this.waiting.shift();
        this.importRunning = next !== undefined;
        return next;
    }

    /** The imports refused by a close during the one that ran, in call order. */
    finished(): Request[] {
        if (!this.importRunning) {
            throw new Error("No import runs");
        }
        this.importRunning = false;
        return this.refused();
    }

    /**
     * The imports refused because the queue closes, in call order; while an
     * import runs, `finished()` hands them back instead. Nothing is handed
     * out afterwards.
     */
    close(): Request[] {
        this.closed = true;
        return this.importRunning ? [] : this.refused();
    }

    private refused(): Request[] {
        return this.closed ? this.waiting.splice(0) : [];
    }
}
