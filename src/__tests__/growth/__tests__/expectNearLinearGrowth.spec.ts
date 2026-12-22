import { afterEach, describe, expect, it, vi } from "vitest";

import { expectNearLinearGrowth } from "../expectNearLinearGrowth";

/**
 * The passes here are deterministic loops: their work is a fixed number of
 * iterations per input size, so only the machine's speed varies, and the
 * harness calibrates that away.
 */
interface Sized {
    readonly size: number;
}

const sized = (size: number): Sized => ({ size });

/**
 * Busy work in proportion to `iterations`. Every value stays a small integer,
 * so the engine never switches to slower number arithmetic halfway, and the
 * returned sum keeps the loop from being optimised away.
 */
function work(iterations: number): number {
    let sum = 0;
    for (let index = 0; index < iterations; index++) {
        sum = (sum + (index & 1023)) & 0xffff;
    }
    return sum;
}

/** Busy work in proportion to the square of `size`. */
function quadraticWork(size: number): number {
    let sum = 0;
    for (let row = 0; row < size; row++) {
        for (let column = 0; column < size; column++) {
            sum = (sum + (row ^ column)) & 0xffff;
        }
    }
    return sum;
}

function stall(milliseconds: number): void {
    const until = performance.now() + milliseconds;
    while (performance.now() < until) {
        // Busy-waits, as a garbage collection or a scheduler hiccup would.
    }
}

describe("expectNearLinearGrowth", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("accepts a linear pass", async () => {
        await expect(
            expectNearLinearGrowth({
                name: "a linear loop",
                build: sized,
                pass: ({ size }) => work(size * 500),
                from: 1_000,
            }),
        ).resolves.toBeUndefined();
    }, 60_000);

    it("rejects a quadratic pass", async () => {
        await expect(
            expectNearLinearGrowth({
                name: "a quadratic loop",
                build: sized,
                pass: ({ size }) => quadraticWork(size),
                from: 250,
                // Keeps the large runs, 64 times as long, short; 64× stays
                // far above the bound however the small time varies.
                minimumTime: 5,
            }),
        ).rejects.toThrow(
            /^a quadratic loop: 8× the size \(\d+ → \d+\) took [\d.]+× the time \([\d.]+ ms → [\d.]+ ms\); a near-linear pass stays within 20×$/,
        );
    }, 60_000);

    it("accepts a linear pass with one 50 ms stall in one run", async () => {
        const from = 1_000;
        let stalled = false;

        await expect(
            expectNearLinearGrowth({
                name: "a linear loop with a stall",
                build: sized,
                pass: ({ size }) => {
                    // The warm-up runs at `from`; the measured large size is
                    // at least eight times that, so the stall hits a timed run.
                    if (!stalled && size >= 8 * from) {
                        stalled = true;
                        stall(50);
                    }
                    return work(size * 500);
                },
                from,
            }),
        ).resolves.toBeUndefined();
        expect(stalled).toBe(true);
    }, 60_000);

    it("fails calibration for a pass too cheap to measure", async () => {
        await expect(
            expectNearLinearGrowth({
                name: "a pass that does nothing",
                build: sized,
                pass: () => undefined,
                largestSize: 65_536,
            }),
        ).rejects.toThrow(
            "a pass that does nothing: too cheap to measure: under 10 ms below size 16000, and 8 × 16000 exceeds the largest size 65536",
        );
    }, 60_000);

    it("rejects repeat for a pass that changes its input", async () => {
        await expect(
            expectNearLinearGrowth({
                name: "a pass that fills its input",
                build: () => ({ items: [] as number[] }),
                pass: (input) => {
                    input.items.push(1);
                },
                repeat: 3,
                pure: true,
            }),
        ).rejects.toThrow(
            "a pass that fills its input: repeat needs a pure pass, but the pass changed its input",
        );
    });

    it("rejects repeat for a pass not declared pure", async () => {
        await expect(
            expectNearLinearGrowth({
                name: "an undeclared pass",
                build: sized,
                pass: ({ size }) => work(size),
                repeat: 3,
            }),
        ).rejects.toThrow(
            "an undeclared pass: repeat needs a pure pass; declare it with pure: true",
        );
    });

    it("accepts a cheap pure pass that repeat makes measurable", async () => {
        await expect(
            expectNearLinearGrowth({
                name: "a cheap pure pass",
                build: (size) => Array.from({ length: size }, (_, i) => i),
                pass: (values) => values.reduce((sum, value) => sum + value, 0),
                repeat: 20,
                pure: true,
            }),
        ).resolves.toBeUndefined();
    }, 60_000);

    it("builds every timed input afresh, outside the timer", async () => {
        const built: number[] = [];
        let runs = 0;

        await expectNearLinearGrowth({
            name: "a counted pass",
            build: (size) => {
                built.push(size);
                return { size };
            },
            pass: ({ size }) => {
                runs++;
                return work(size * 500);
            },
            from: 1_000,
        });

        expect(built).toHaveLength(runs);
        expect(built[0]).toBe(1_000);
    }, 60_000);

    it("collects garbage between building an input and timing its run, where the engine allows it", async () => {
        const steps: string[] = [];
        vi.stubGlobal("gc", () => steps.push("collect"));

        await expectNearLinearGrowth({
            name: "a traced pass",
            build: (size) => {
                steps.push("build");
                return { size };
            },
            pass: ({ size }) => {
                steps.push("pass");
                return work(size * 500);
            },
            from: 1_000,
        });

        // The untimed warm-up needs no collection; every timed run does.
        const [warmUpBuild, warmUpPass, ...timed] = steps;
        expect([warmUpBuild, warmUpPass]).toEqual(["build", "pass"]);
        // At least one calibration size, the small and the large size,
        // each timed 3 times.
        expect(timed.length).toBeGreaterThanOrEqual(3 * 3 * 3);
        expect(timed.length % 3).toBe(0);
        for (let index = 0; index < timed.length; index += 3) {
            expect(timed.slice(index, index + 3)).toEqual([
                "build",
                "collect",
                "pass",
            ]);
        }
    }, 60_000);
});
