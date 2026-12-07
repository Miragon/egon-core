/**
 * Runs each scheduled function in a task of its own, in call order: after
 * the input handler that scheduled it has returned, the steps a user action
 * schedules for later in the same dispatch included. A message task rather
 * than a timer, because browsers throttle chained timers in hidden tabs,
 * where collaborative hosts still import. One per client (ADR ARC-5).
 */
export class NextTaskScheduler {
    private readonly waiting: (() => void)[] = [];
    private channel?: MessageChannel;

    readonly schedule = (run: () => void): void => {
        this.waiting.push(run);
        this.channel ??= this.openChannel();
        this.channel.port2.postMessage(undefined);
    };

    /** Closed once nothing waits, so an idle client holds no open port. */
    private openChannel(): MessageChannel {
        const channel = new MessageChannel();
        channel.port1.onmessage = () => {
            try {
                this.waiting.shift()?.();
            } finally {
                if (this.waiting.length === 0) {
                    channel.port1.close();
                    this.channel = undefined;
                }
            }
        };
        return channel;
    }
}
