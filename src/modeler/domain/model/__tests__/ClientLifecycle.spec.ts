import { describe, expect, it } from "vitest";

import { ClientLifecycle } from "../ClientLifecycle";

/**
 * The two facts every listener set of a collaborative client shares: whether
 * a delivery of the client's listeners is on the stack, and whether the
 * client is closed (ADR API-4).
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

        expect(lifecycle.close()).toBe(true);
        expect(lifecycle.closed).toBe(true);
        expect(lifecycle.close()).toBe(false);
        expect(lifecycle.closed).toBe(true);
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
