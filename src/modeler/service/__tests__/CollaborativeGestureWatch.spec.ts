import { describe, expect, it } from "vitest";

import { CollaborativeGestureWatch } from "../CollaborativeGestureWatch";
import { ClientLifecycle } from "../../domain/model/ClientLifecycle";
import type { GesturePort } from "../../domain/ports/GesturePort";

/**
 * Unit tier: the gesture watch of a collaborative client is service code
 * behind `GesturePort`, so an in-memory port replaces the canvas
 * (ADR TST-5). Real gestures on a real canvas are covered by the browser spec
 * of the collaborative engine.
 */

/** Reports what the port is told, also a state it reported already. */
class InMemoryGestures implements GesturePort {
    running = false;
    private readonly listeners = new Set<(running: boolean) => void>();

    isGestureRunning(): boolean {
        return this.running;
    }

    onGestureChanged(listener: (running: boolean) => void): () => void {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    report(running: boolean): void {
        this.running = running;
        [...this.listeners].forEach((listener) => listener(running));
    }

    get listenerCount(): number {
        return this.listeners.size;
    }
}

function setup() {
    const lifecycle = new ClientLifecycle();
    const reportedErrors: unknown[] = [];
    const watch = new CollaborativeGestureWatch(lifecycle, (error) =>
        reportedErrors.push(error),
    );
    const gestures = new InMemoryGestures();
    return {
        lifecycle,
        reportedErrors,
        watch,
        gestures,
        connect: () => {
            watch.connect(gestures);
            return gestures;
        },
        /** What the client does on `destroy()`. */
        destroy: () => {
            lifecycle.close();
            watch.disconnect();
        },
    };
}

describe("whether a gesture runs", () => {
    it("is false before the client is attached", () => {
        const { watch } = setup();

        expect(watch.active()).toBe(false);
    });

    it("is true from the attach when the canvas holds a gesture then, which a listener hears as its start", () => {
        const { watch, gestures, connect } = setup();
        const changes: boolean[] = [];
        watch.onGestureChanged((running) => changes.push(running));
        gestures.running = true;

        connect();
        gestures.report(false);

        expect(changes).toEqual([true, false]);
    });

    it("follows the canvas from a gesture's start to its end", () => {
        const { watch, connect } = setup();
        const gestures = connect();

        gestures.report(true);
        expect(watch.active()).toBe(true);

        gestures.report(false);
        expect(watch.active()).toBe(false);
    });

    it("is false once the client is destroyed, also while a gesture runs", () => {
        const { watch, connect, destroy } = setup();
        connect().report(true);

        destroy();

        expect(watch.active()).toBe(false);
    });

    it("is false once the client is closed, even while its teardown still waits", () => {
        const { watch, connect, lifecycle } = setup();
        connect().report(true);

        lifecycle.close();

        expect(watch.active()).toBe(false);
    });
});

describe("a change of whether a gesture runs", () => {
    it("is delivered once when a gesture starts and once when it ends", () => {
        const { watch, connect } = setup();
        const gestures = connect();
        const changes: boolean[] = [];
        watch.onGestureChanged((running) => changes.push(running));

        gestures.report(true);
        gestures.report(false);

        expect(changes).toEqual([true, false]);
    });

    it("is never delivered twice in a row with the same value", () => {
        const { watch, connect } = setup();
        const gestures = connect();
        const changes: boolean[] = [];
        watch.onGestureChanged((running) => changes.push(running));

        gestures.report(false);
        gestures.report(true);
        gestures.report(true);
        gestures.report(false);
        gestures.report(false);

        expect(changes).toEqual([true, false]);
    });

    it("finds the new value already in place inside the listener", () => {
        const { watch, connect } = setup();
        const gestures = connect();
        const seenInside: boolean[] = [];
        watch.onGestureChanged(() => seenInside.push(watch.active()));

        gestures.report(true);
        gestures.report(false);

        expect(seenInside).toEqual([true, false]);
    });

    it("is delivered through the client's lifecycle, so the client sees a delivery on the stack", () => {
        const { watch, connect, lifecycle } = setup();
        const gestures = connect();
        const delivering: boolean[] = [];
        watch.onGestureChanged(() => delivering.push(lifecycle.delivering));

        gestures.report(true);

        expect(delivering).toEqual([true]);
        expect(lifecycle.delivering).toBe(false);
    });

    it("is delivered inside another delivery of the client's listeners too, as at an import's cancel", () => {
        const { watch, connect, lifecycle } = setup();
        const gestures = connect();
        const changes: boolean[] = [];
        watch.onGestureChanged((running) => changes.push(running));
        gestures.report(true);

        lifecycle.startDelivery();
        gestures.report(false);
        lifecycle.endDelivery();

        expect(changes).toEqual([true, false]);
    });

    it("is not delivered once the client is destroyed, also for the end of a gesture the destroy cancels", () => {
        const { watch, connect, destroy } = setup();
        const gestures = connect();
        const changes: boolean[] = [];
        watch.onGestureChanged((running) => changes.push(running));
        gestures.report(true);

        destroy();
        gestures.report(false);

        expect(changes).toEqual([true]);
        expect(gestures.listenerCount).toBe(0);
    });

    it("is not delivered once the client is closed, even while its teardown still waits", () => {
        const { watch, connect, lifecycle } = setup();
        const gestures = connect();
        const changes: boolean[] = [];
        watch.onGestureChanged((running) => changes.push(running));

        lifecycle.close();
        gestures.report(true);

        expect(changes).toEqual([]);
    });

    it("skips every later listener once an earlier listener of the same delivery destroyed the client", () => {
        const { watch, connect, destroy } = setup();
        const gestures = connect();
        const changes: boolean[] = [];
        watch.onGestureChanged(() => destroy());
        watch.onGestureChanged((running) => changes.push(running));

        gestures.report(true);

        expect(changes).toEqual([]);
    });

    it("skips a listener that an earlier listener of the same delivery unsubscribed", () => {
        const { watch, connect } = setup();
        const gestures = connect();
        const changes: boolean[] = [];
        let unsubscribeSecond = (): void => undefined;
        watch.onGestureChanged(() => unsubscribeSecond());
        unsubscribeSecond = watch.onGestureChanged((running) =>
            changes.push(running),
        );

        gestures.report(true);

        expect(changes).toEqual([]);
    });

    it("stops reaching a listener once it unsubscribed", () => {
        const { watch, connect } = setup();
        const gestures = connect();
        const changes: boolean[] = [];
        const unsubscribe = watch.onGestureChanged((running) =>
            changes.push(running),
        );

        unsubscribe();
        gestures.report(true);

        expect(changes).toEqual([]);
    });

    it("reaches a later listener with nothing when an earlier one ended the gesture in the same delivery", () => {
        const { watch, connect } = setup();
        const gestures = connect();
        const first: boolean[] = [];
        const second: boolean[] = [];
        watch.onGestureChanged((running) => {
            first.push(running);
            if (running) {
                gestures.report(false);
            }
        });
        watch.onGestureChanged((running) => second.push(running));

        gestures.report(true);

        expect(first).toEqual([true, false]);
        expect(second).toEqual([]);
        expect(watch.active()).toBe(false);
    });

    it("calls a listener subscribed twice once per change", () => {
        const { watch, connect } = setup();
        const gestures = connect();
        const changes: boolean[] = [];
        const listener = (running: boolean) => changes.push(running);
        watch.onGestureChanged(listener);
        watch.onGestureChanged(listener);

        gestures.report(true);

        expect(changes).toEqual([true]);
    });

    it("calls a listener subscribed again once per change, also after an old unsubscribe ran twice", () => {
        const { watch, connect } = setup();
        const gestures = connect();
        const changes: boolean[] = [];
        const listener = (running: boolean) => changes.push(running);
        const unsubscribeFirst = watch.onGestureChanged(listener);
        unsubscribeFirst();
        watch.onGestureChanged(listener);

        unsubscribeFirst();
        watch.onGestureChanged(listener);
        gestures.report(true);

        expect(changes).toEqual([true]);
    });

    it("reports a failing listener and still reaches the next one", () => {
        const { watch, connect, reportedErrors } = setup();
        const gestures = connect();
        const failure = new Error("host listener failed");
        const changes: boolean[] = [];
        watch.onGestureChanged(() => {
            throw failure;
        });
        watch.onGestureChanged((running) => changes.push(running));

        gestures.report(true);

        expect(reportedErrors).toEqual([failure]);
        expect(changes).toEqual([true]);
    });
});
