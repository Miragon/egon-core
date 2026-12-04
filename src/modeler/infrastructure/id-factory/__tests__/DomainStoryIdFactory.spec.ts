import { describe, expect, it } from "vitest";
import { Injector } from "didi";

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

describe("DomainStoryIdFactory", () => {
    it("prefixes a new id with the diagram-js element kind", () => {
        const factory = new DomainStoryIdFactory(() => 0);

        expect(factory.getId("shape")).toBe("shape_a00000000000");
        expect(factory.getId("connection")).toBe("connection_a00000000000");
    });

    it("draws again when the drawn id is already taken", () => {
        const factory = new DomainStoryIdFactory(onePerId());

        factory.registerId("shape_a00000000000");

        expect(factory.getId("shape")).toBe("shape_b11111111111");
    });

    it("never hands out an id twice", () => {
        const factory = new DomainStoryIdFactory(onePerId());

        const first = factory.getId("shape");
        const second = factory.getId("shape");

        expect(first).toBe("shape_a00000000000");
        expect(second).toBe("shape_b11111111111");
    });

    it("keeps old registered ids as they are and draws around them", () => {
        const factory = new DomainStoryIdFactory(() => 0);

        factory.registerId("shape_1234");

        expect(factory.getId("shape")).toBe("shape_a00000000000");
    });

    it("keeps registered ids isolated between instances", () => {
        const factoryA = new DomainStoryIdFactory(onePerId());
        const factoryB = new DomainStoryIdFactory(onePerId());

        factoryA.registerId("shape_a00000000000");

        expect(factoryA.getId("shape")).toBe("shape_b11111111111");
        expect(factoryB.getId("shape")).toBe("shape_a00000000000");
    });

    describe("with a source that keeps repeating a taken id", () => {
        /** Repeats the taken id `repeats` times, then draws index 1 forever. */
        function repeatingFor(repeats: number): (bound: number) => number {
            let draws = 0;
            return () => (draws++ < repeats * 12 ? 0 : 1);
        }

        it("still finds a free id on the 100th draw", () => {
            const factory = new DomainStoryIdFactory(repeatingFor(99));
            factory.registerId("shape_a00000000000");

            expect(factory.getId("shape")).toBe("shape_b11111111111");
        });

        it("gives up after 100 taken draws instead of looping forever", () => {
            const factory = new DomainStoryIdFactory(repeatingFor(100));
            factory.registerId("shape_a00000000000");

            expect(() => factory.getId("shape")).toThrow(
                "no free element id after 100 draws; the random source is broken",
            );
        });
    });

    it("draws from the platform's cryptographic source in the id-factory module", () => {
        const factory = new Injector([
            IdFactoryModule,
        ]).get<DomainStoryIdFactory>("domainStoryIdFactory");

        const ids = Array.from({ length: 50 }, () => factory.getId("shape"));

        for (const id of ids) {
            expect(id).toMatch(/^shape_[a-z][a-z0-9]{11}$/);
        }
        expect(new Set(ids).size).toBe(50);
    });
});
