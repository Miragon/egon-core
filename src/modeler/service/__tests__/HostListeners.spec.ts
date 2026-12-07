import { describe, expect, it } from "vitest";

import { HostListeners } from "../HostListeners";
import { ClientLifecycle } from "../../domain/model/ClientLifecycle";

/**
 * Unit tier: one listener set of a collaborative client, delivering through
 * the client's lifecycle; nothing here touches a canvas (ADR TST-5).
 */

function listenerSet(lifecycle = new ClientLifecycle()) {
    const reportedErrors: unknown[] = [];
    const listeners = new HostListeners<[string]>(lifecycle, (error) =>
        reportedErrors.push(error),
    );
    return { listeners, lifecycle, reportedErrors };
}

describe("a listener set of a collaborative client", () => {
    it("delivers to every listener, in the order they subscribed", () => {
        const { listeners } = listenerSet();
        const called: string[] = [];
        listeners.add((value) => called.push(`first ${value}`));
        listeners.add((value) => called.push(`second ${value}`));

        listeners.deliver("change");

        expect(called).toEqual(["first change", "second change"]);
    });

    it("calls a listener added twice once per delivery", () => {
        const { listeners } = listenerSet();
        let calls = 0;
        const listener = (): void => {
            calls += 1;
        };
        listeners.add(listener);
        listeners.add(listener);

        listeners.deliver("change");

        expect(calls).toBe(1);
    });

    it("stops delivering to a listener once it unsubscribed", () => {
        const { listeners } = listenerSet();
        let calls = 0;
        const unsubscribe = listeners.add(() => (calls += 1));

        unsubscribe();
        listeners.deliver("change");

        expect(calls).toBe(0);
    });

    it("skips a listener that an earlier listener of the same delivery unsubscribed", () => {
        const { listeners } = listenerSet();
        const called: string[] = [];
        let unsubscribeSecond = (): void => undefined;
        listeners.add(() => {
            called.push("first");
            unsubscribeSecond();
        });
        unsubscribeSecond = listeners.add(() => called.push("second"));

        listeners.deliver("change");

        expect(called).toEqual(["first"]);
    });

    it("does not call a listener added during the delivery until the next one", () => {
        const { listeners } = listenerSet();
        const called: string[] = [];
        listeners.add(() => {
            called.push("first");
            listeners.add(() => called.push("late"));
        });

        listeners.deliver("change");

        expect(called).toEqual(["first"]);
    });

    it("drops every listener when cleared", () => {
        const { listeners } = listenerSet();
        let calls = 0;
        listeners.add(() => (calls += 1));

        listeners.clear();
        listeners.deliver("change");

        expect(calls).toBe(0);
    });

    it("reports a failing listener and still calls the next one", () => {
        const { listeners, reportedErrors } = listenerSet();
        const failure = new Error("host listener failed");
        const called: string[] = [];
        listeners.add(() => {
            throw failure;
        });
        listeners.add(() => called.push("second"));

        listeners.deliver("change");

        expect(reportedErrors).toEqual([failure]);
        expect(called).toEqual(["second"]);
    });

    it("delivers nothing once the client is closed", () => {
        const { listeners, lifecycle } = listenerSet();
        let calls = 0;
        listeners.add(() => (calls += 1));

        lifecycle.close();
        listeners.deliver("change");

        expect(calls).toBe(0);
    });

    it("calls no listener after one closed the client", () => {
        const { listeners, lifecycle } = listenerSet();
        const called: string[] = [];
        listeners.add(() => {
            called.push("first");
            lifecycle.close();
        });
        listeners.add(() => called.push("second"));

        listeners.deliver("change");

        expect(called).toEqual(["first"]);
    });

    it("counts as a delivery of the client while a listener runs, also when it throws", () => {
        const { listeners, lifecycle } = listenerSet();
        const deliveringInListeners: boolean[] = [];
        listeners.add(() => {
            deliveringInListeners.push(lifecycle.delivering);
            throw new Error("host listener failed");
        });

        listeners.deliver("change");

        expect(deliveringInListeners).toEqual([true]);
        expect(lifecycle.delivering).toBe(false);
    });

    it("shares the delivery with every listener set of the same client", () => {
        const lifecycle = new ClientLifecycle();
        const { listeners: contentListeners } = listenerSet(lifecycle);
        const { listeners: selectionListeners } = listenerSet(lifecycle);
        const delivering: boolean[] = [];
        contentListeners.add(() => selectionListeners.deliver("nested"));
        selectionListeners.add(() => delivering.push(lifecycle.delivering));
        contentListeners.add(() => delivering.push(lifecycle.delivering));

        contentListeners.deliver("change");

        expect(delivering).toEqual([true, true]);
        expect(lifecycle.delivering).toBe(false);
    });
});
