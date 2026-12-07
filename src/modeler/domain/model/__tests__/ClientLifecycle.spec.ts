import { describe, expect, it } from "vitest";

import { ClientLifecycle } from "../ClientLifecycle";

/**
 * The facts every listener set and method of a collaborative client share:
 * whether a delivery of the client's listeners or a method of the client is
 * on the stack, and whether the client is closed, which decides when the
 * canvas is torn down (ADR API-4).
 */
describe("the lifecycle of a collaborative client", () => {
    it("starts open, with no delivery on the stack", () => {
        const lifecycle = new ClientLifecycle();

        expect(lifecycle.closed).toBe(false);
        expect(lifecycle.delivering).toBe(false);
    });

    it("is delivering while a delivery is on the stack, also a nested one", () => {
        const lifecycle = new ClientLifecycle();
        const delivering: boolean[] = [];

        lifecycle.startDelivery();
        delivering.push(lifecycle.delivering);
        lifecycle.startDelivery();
        delivering.push(lifecycle.delivering);
        lifecycle.endDelivery();
        delivering.push(lifecycle.delivering);
        lifecycle.endDelivery();
        delivering.push(lifecycle.delivering);

        expect(delivering).toEqual([true, true, true, false]);
    });

    it("cannot end a delivery that never started", () => {
        const lifecycle = new ClientLifecycle();

        expect(() => lifecycle.endDelivery()).toThrow(
            new Error("No delivery of the client's listeners runs"),
        );
        expect(lifecycle.delivering).toBe(false);
    });

    it("closes once, and stays closed", () => {
        const lifecycle = new ClientLifecycle();

        expect(lifecycle.close()).toBe("now");
        expect(lifecycle.closed).toBe(true);
        expect(lifecycle.close()).toBe("none");
        expect(lifecycle.closed).toBe(true);
    });

    it("tears down once the delivery returns when it closes during one, also a nested one", () => {
        const lifecycle = new ClientLifecycle();
        lifecycle.startDelivery();
        lifecycle.startDelivery();
        lifecycle.endDelivery();

        expect(lifecycle.close()).toBe("deferred");
        expect(lifecycle.closed).toBe(true);
    });

    it("tears down once the method returns when it closes while one runs", () => {
        const lifecycle = new ClientLifecycle();
        lifecycle.startMethod();

        expect(lifecycle.close()).toBe("deferred");
        expect(lifecycle.closed).toBe(true);
    });

    it("tears down at once when every delivery and method has returned", () => {
        const lifecycle = new ClientLifecycle();
        lifecycle.startDelivery();
        lifecycle.startMethod();
        lifecycle.startMethod();
        lifecycle.endMethod();
        lifecycle.endMethod();
        lifecycle.endDelivery();

        expect(lifecycle.close()).toBe("now");
    });

    it("tears down nothing again when it closes a second time while a method runs", () => {
        const lifecycle = new ClientLifecycle();
        lifecycle.startMethod();
        lifecycle.close();

        expect(lifecycle.close()).toBe("none");
    });

    it("cannot end a method that never started", () => {
        const lifecycle = new ClientLifecycle();

        expect(() => lifecycle.endMethod()).toThrow(
            new Error("No method of the client runs"),
        );
        expect(lifecycle.close()).toBe("now");
    });

    it("ends a method that started before it closed", () => {
        const lifecycle = new ClientLifecycle();
        lifecycle.startMethod();
        lifecycle.close();

        expect(() => lifecycle.endMethod()).not.toThrow();
        expect(() => lifecycle.endMethod()).toThrow(
            new Error("No method of the client runs"),
        );
    });

    it("starts no delivery once closed", () => {
        const lifecycle = new ClientLifecycle();
        lifecycle.close();

        expect(lifecycle.startDelivery()).toBe(false);
        expect(lifecycle.delivering).toBe(false);
    });

    it("starts a delivery while open", () => {
        expect(new ClientLifecycle().startDelivery()).toBe(true);
    });

    it("ends a delivery that started before it closed", () => {
        const lifecycle = new ClientLifecycle();
        lifecycle.startDelivery();
        lifecycle.close();

        lifecycle.endDelivery();

        expect(lifecycle.delivering).toBe(false);
    });
});
