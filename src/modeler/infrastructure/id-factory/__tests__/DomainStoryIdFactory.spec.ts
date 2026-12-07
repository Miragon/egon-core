import { describe, expect, it } from "vitest";
import { Injector } from "didi";
import EventBus from "diagram-js/lib/core/EventBus";

import IdFactoryModule from "..";
import { DomainStoryIdFactory } from "../DomainStoryIdFactory";

/**
 * Unit tier: the factory never touches the canvas. Each spec passes a fixed
 * random source, so collisions happen on demand.
 */

/** Draws index 0 for the first id, 1 for the second, and so on. */
function onePerId(): (bound: number) => number {
    let draws = 0;
    return (bound) => Math.floor(draws++ / 12) % bound;
}

function factoryWith(
    randomIndex: (bound: number) => number,
    eventBus = new EventBus(),
): DomainStoryIdFactory {
    return new DomainStoryIdFactory(randomIndex, eventBus);
}

describe("DomainStoryIdFactory", () => {
    it("prefixes a new id with the diagram-js element kind", () => {
        const factory = factoryWith(() => 0);

        expect(factory.getId("shape")).toBe("shape_a00000000000");
        expect(factory.getId("connection")).toBe("connection_a00000000000");
    });

    it("draws again when the drawn id is already taken", () => {
        const factory = factoryWith(onePerId());

        factory.registerId("shape_a00000000000");

        expect(factory.getId("shape")).toBe("shape_b11111111111");
    });

    it("never hands out an id twice", () => {
        const factory = factoryWith(onePerId());

        const first = factory.getId("shape");
        const second = factory.getId("shape");

        expect(first).toBe("shape_a00000000000");
        expect(second).toBe("shape_b11111111111");
    });

    it("keeps old registered ids as they are and draws around them", () => {
        const factory = factoryWith(() => 0);

        factory.registerId("shape_1234");

        expect(factory.getId("shape")).toBe("shape_a00000000000");
    });

    it("keeps registered ids isolated between instances", () => {
        const factoryA = factoryWith(onePerId());
        const factoryB = factoryWith(onePerId());

        factoryA.registerId("shape_a00000000000");

        expect(factoryA.getId("shape")).toBe("shape_b11111111111");
        expect(factoryB.getId("shape")).toBe("shape_a00000000000");
    });

    /**
     * An import applied in place (ADR ARC-8) clears the canvas; the factory
     * must then draw as in a fresh client that imported only the next story
     * document (ADR DOC-6).
     */
    describe("when the canvas is cleared", () => {
        it("may hand out an id again that was registered before", () => {
            const eventBus = new EventBus();
            const factory = factoryWith(() => 0, eventBus);
            factory.registerId("shape_a00000000000");

            eventBus.fire("diagram.clear");

            expect(factory.getId("shape")).toBe("shape_a00000000000");
        });

        it("may hand out an id again that it handed out before", () => {
            const eventBus = new EventBus();
            const factory = factoryWith(() => 0, eventBus);
            factory.getId("shape");

            eventBus.fire("diagram.clear");

            expect(factory.getId("shape")).toBe("shape_a00000000000");
        });

        it("draws around the ids registered after the clear", () => {
            const eventBus = new EventBus();
            const factory = factoryWith(onePerId(), eventBus);

            eventBus.fire("diagram.clear");
            factory.registerId("shape_a00000000000");

            expect(factory.getId("shape")).toBe("shape_b11111111111");
        });
    });

    describe("with a source that keeps repeating a taken id", () => {
        /** Repeats the taken id `repeats` times, then draws index 1 forever. */
        function repeatingFor(repeats: number): (bound: number) => number {
            let draws = 0;
            return () => (draws++ < repeats * 12 ? 0 : 1);
        }

        it("still finds a free id on the 100th draw", () => {
            const factory = factoryWith(repeatingFor(99));
            factory.registerId("shape_a00000000000");

            expect(factory.getId("shape")).toBe("shape_b11111111111");
        });

        it("gives up after 100 taken draws instead of looping forever", () => {
            const factory = factoryWith(repeatingFor(100));
            factory.registerId("shape_a00000000000");

            expect(() => factory.getId("shape")).toThrow(
                "no free element id after 100 draws; the random source is broken",
            );
        });
    });

    it("draws from the platform's cryptographic source in the id-factory module", () => {
        const factory = new Injector([
            { eventBus: ["value", new EventBus()] },
            IdFactoryModule,
        ]).get<DomainStoryIdFactory>("domainStoryIdFactory");

        const ids = Array.from({ length: 50 }, () => factory.getId("shape"));

        for (const id of ids) {
            expect(id).toMatch(/^shape_[a-z][a-z0-9]{11}$/);
        }
        expect(new Set(ids).size).toBe(50);
    });
});
