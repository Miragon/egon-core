/**
 * Whether a client's domain story is read-only, one fact for every editor
 * session the client builds (ADR EDT-11). Owns two rules: a change holds
 * before anyone hears of it, and what follows the lock hears each real change
 * once and in order, also when a change is made while another is announced.
 */
export class ReadOnlyLock {
    private current: boolean;
    private announced: boolean;
    private announcing = false;

    constructor(readOnlyAtTheStart: boolean) {
        this.current = readOnlyAtTheStart;
        this.announced = readOnlyAtTheStart;
    }

    get readOnly(): boolean {
        return this.current;
    }

    /**
     * `follow` runs once per real change. A change made inside it waits for
     * the running announcement, which then hands it to its own `follow`.
     */
    changeTo(readOnly: boolean, follow: (readOnly: boolean) => void): void {
        this.current = readOnly;
        if (this.announcing) {
            return;
        }
        this.announcing = true;
        try {
            while (this.announced !== this.current) {
                this.announced = this.current;
                follow(this.announced);
            }
        } finally {
            this.announcing = false;
        }
    }
}
