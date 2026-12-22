import { afterEach, describe, expect, it, vi } from "vitest";

import {
    expectNearLinearGrowth,
    type GrowthMachine,
} from "../expectNearLinearGrowth";

/**
 * The passes here are deterministic loops: their work is a fixed number of
 * iterations per input size, so only the machine's speed varies, and the
 * harness calibrates that away. Where a spec needs exact times, a simulated
 * machine supplies the clock and the reference loop.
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

/**
 * Blocks the thread without using the processor, as a run does while the
 * scheduler gives its core to another process.
 */
function preempted(milliseconds: number): void {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}

/**
 * A machine whose clock advances only by what the pass and the reference
 * loop say they cost, so every time the harness reads is exact.
 */
class SimulatedMachine implements GrowthMachine {
    private now = 0;
    /** The attempt of every reference run, in order. */
    readonly attempts: number[] = [];

    constructor(
        private readonly referenceCost: (
            units: number,
            attempt: number,
        ) => number = (units) => units / 1_000_000,
    ) {}

    readonly clock = (): number => this.now;

    readonly reference = (units: number, attempt: number): void => {
        this.attempts.push(attempt);
        this.spend(this.referenceCost(units, attempt));
    };

    spend(milliseconds: number): void {
        this.now += milliseconds;
    }
}

/** Elements in a list, each naming the next by id. */
function aChain(size: number): { id: string; next: string }[] {
    return Array.from({ length: size }, (_, index) => ({
        id: `element_${index}`,
        next: `element_${(index + 1) % size}`,
    }));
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

    it("accepts an n log n pass", async () => {
        await expect(
            expectNearLinearGrowth({
                name: "a sort",
                // Scrambled by multiplication, so the sort finds no runs.
                build: (size) =>
                    Array.from(
                        { length: size },
                        (_, index) => Math.imul(index, 2_654_435_761) >>> 0,
                    ),
                pass: (values) =>
                    values.slice().sort((left, right) => left - right),
                repeat: 40,
                pure: true,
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
                // Keeps the large runs, 64 times as long, short.
                minimumTime: 5,
            }),
        ).rejects.toThrow(
            /^a quadratic loop: from size \d+ to \d+ the time grew as size\^[\d.]+ \([\d.]+ ms → [\d.]+ ms\); a near-linear pass grows at most as size\^1\.5$/,
        );
    }, 60_000);

    // The canary has the shape of the quadratic passes ARC-11 removed: it
    // looks every element up in a list of all of them, so its time grows
    // with the caches as well as with the square of the size.
    it("rejects a pass that looks each element up in the list of all elements", async () => {
        await expect(
            expectNearLinearGrowth({
                name: "a lookup by list",
                build: aChain,
                pass: (chain) =>
                    chain.map(({ next }) =>
                        chain.find((element) => element.id === next),
                    ),
                from: 250,
                minimumTime: 5,
            }),
        ).rejects.toThrow(/^a lookup by list: from size \d+ to \d+/);
    }, 60_000);

    it("accepts a linear pass with one 50 ms stall in one run", async () => {
        const from = 1_000;
        let stalled = false;

        await expect(
            expectNearLinearGrowth({
                name: "a linear loop with a stall",
                build: sized,
                pass: ({ size }) => {
                    // The warm-up runs at `from`; the largest size measured is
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

    // Under a busy scheduler a short run can end within one time slice,
    // while a long run is always interrupted, so on a wall clock the long
    // runs of a linear pass take longer per element than its short runs.
    it("accepts a linear pass that waits for twice its running time once a run outlasts a time slice", async () => {
        await expect(
            expectNearLinearGrowth({
                name: "a linear loop on a busy machine",
                build: sized,
                pass: ({ size }) => {
                    const start = performance.now();
                    work(size * 500);
                    const running = performance.now() - start;
                    if (running > 25) preempted(2 * running);
                },
                from: 1_000,
            }),
        ).resolves.toBeUndefined();
    }, 60_000);

    it("times every size of the measurement once per round, in rounds that alternate their direction", async () => {
        const built: number[] = [];

        await expectNearLinearGrowth({
            name: "a traced pass",
            build: (size) => {
                built.push(size);
                return { size };
            },
            pass: ({ size }) => work(size * 500),
            from: 1_000,
        });

        const measured = built.slice(-20);
        const smallest = measured[0];
        const upward = [1, 2, 4, 8].map((factor) => factor * smallest);
        const downward = [...upward].reverse();
        expect(measured).toEqual([
            ...upward,
            ...downward,
            ...upward,
            ...downward,
            ...upward,
        ]);
    }, 60_000);

    it("judges a linear pass on a simulated machine as linear", async () => {
        const machine = new SimulatedMachine();

        await expect(
            expectNearLinearGrowth(
                {
                    name: "a simulated linear pass",
                    build: sized,
                    pass: ({ size }) => machine.spend(size / 100),
                },
                machine,
            ),
        ).resolves.toBeUndefined();
    });

    it("rejects a pass that grows as size^1.6 on a simulated machine", async () => {
        const machine = new SimulatedMachine();

        await expect(
            expectNearLinearGrowth(
                {
                    name: "a simulated pass",
                    build: sized,
                    pass: ({ size }) => machine.spend((size / 2_000) ** 1.6),
                },
                machine,
            ),
        ).rejects.toThrow(
            "a simulated pass: from size 16000 to 128000 the time grew as size^1.60 (27.9 ms → 776.0 ms); a near-linear pass grows at most as size^1.5",
        );
    });

    it("judges a pass by what it grew beyond the reference loop's growth", async () => {
        // The reference loop grows as units^1.2: the machine, not the pass,
        // takes longer per unit on larger runs. The pass grows as size^1.6,
        // as size^1.4 on its own.
        const machine = new SimulatedMachine(
            (units) => (units / 1_000_000) ** 1.2,
        );

        await expect(
            expectNearLinearGrowth(
                {
                    name: "a simulated pass on a slowing machine",
                    build: sized,
                    pass: ({ size }) => machine.spend((size / 2_000) ** 1.6),
                },
                machine,
            ),
        ).resolves.toBeUndefined();
    });

    it("never adds to a pass what the reference loop grew below linear", async () => {
        const machine = new SimulatedMachine(
            (units) => (units / 1_000_000) ** 0.8,
        );

        await expect(
            expectNearLinearGrowth(
                {
                    name: "a simulated pass",
                    build: sized,
                    pass: ({ size }) => machine.spend((size / 2_000) ** 1.45),
                },
                machine,
            ),
        ).resolves.toBeUndefined();
    });

    it("measures again when the reference loop was disturbed, and judges the measurement whose reference was not", async () => {
        // The first measurement's reference grows as units^1.5, so it cannot
        // vouch for the clock; the second grows linearly.
        const machine = new SimulatedMachine((units, attempt) =>
            attempt === 1 ? (units / 1_000_000) ** 1.5 : units / 1_000_000,
        );

        await expect(
            expectNearLinearGrowth(
                {
                    name: "a simulated linear pass",
                    build: sized,
                    pass: ({ size }) => machine.spend(size / 100),
                },
                machine,
            ),
        ).resolves.toBeUndefined();
        expect(new Set(machine.attempts)).toEqual(new Set([0, 1, 2]));
    });

    it("fails as too busy to measure when the reference loop is disturbed in every measurement", async () => {
        const machine = new SimulatedMachine(
            (units) => (units / 1_000_000) ** 1.5,
        );

        await expect(
            expectNearLinearGrowth(
                {
                    name: "a simulated linear pass",
                    build: sized,
                    pass: ({ size }) => machine.spend(size / 100),
                },
                machine,
            ),
        ).rejects.toThrow(
            /^a simulated linear pass: the machine was too busy to measure: in 3 measurements the reference loop, linear by construction, grew as size\^1\.50 at best; it has to stay within size\^0\.75 to size\^1\.25$/,
        );
        expect(new Set(machine.attempts)).toEqual(new Set([0, 1, 2, 3]));
    });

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
                // A fast machine sums 128,000 numbers 20 times within 10 ms,
                // the largest size calibration may pick; 1,000 sums reach it
                // far below that size.
                repeat: 1_000,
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
        // At least one calibration size timed 3 times, then 4 sizes in
        // 5 rounds.
        expect(timed.length).toBeGreaterThanOrEqual(3 * (3 + 4 * 5));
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
