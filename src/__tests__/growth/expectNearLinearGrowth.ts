/**
 * A growth case for a pass over a story document (ADR ARC-11): it checks how
 * the pass's time grows with the size of its input, never how long it takes.
 * A wall-clock budget depends on the machine and on what else runs; the ratio
 * between two sizes on the same machine does not.
 *
 * Growing the input `factor` times, a linear pass takes about 8× as long at
 * the default factor 8, an n log n pass about 10×, and a quadratic pass 64×.
 * The default bound of 20× lies between them with room for noise on both
 * sides.
 */
export interface GrowthCase<Input> {
    /** Names the pass in the failure message. */
    readonly name: string;
    /**
     * A fresh input of `size`, built outside the timer before every run, so
     * a pass that changes its input never sees what an earlier run left.
     */
    readonly build: (size: number) => Input | Promise<Input>;
    /** The pass under test; awaited when it returns a promise. */
    readonly pass: (input: Input) => unknown;
    /** The first size calibration tries. */
    readonly from?: number;
    readonly factor?: number;
    /** The largest ratio of the large time to the small time that passes. */
    readonly bound?: number;
    /**
     * Calibration doubles the size until the fastest run takes at least this
     * long, so the timer's resolution and fixed costs do not decide the ratio.
     */
    readonly minimumTime?: number;
    /** Calibration gives up before the large size would exceed this. */
    readonly largestSize?: number;
    /**
     * Runs the pass this often on one input per timed run, for a pass too
     * cheap to time once at any size the builder can afford. Needs `pure`.
     */
    readonly repeat?: number;
    /** Declares that the pass leaves its input unchanged; checked by `snapshot`. */
    readonly pure?: boolean;
    readonly snapshot?: (input: Input) => unknown;
}

/** Fastest of this many runs, so one stall never decides a case. */
const RUNS_PER_SIZE = 3;

/**
 * Collects the garbage of the inputs built so far, where the engine exposes
 * a collector, as the domain and browser projects do. Without it a timed run
 * at the large size pays for collecting the earlier large inputs, a cost the
 * small size never meets, and that alone takes a linear pass near the bound.
 */
function collectGarbage(): void {
    (globalThis as { gc?: () => void }).gc?.();
}

/**
 * Rejects when the pass grows more than `bound` times while its input grows
 * `factor` times. One untimed warm-up run comes first. Calibration then
 * doubles the size, starting at `from`, until the fastest of 3 runs takes at
 * least `minimumTime` ms, and rejects a pass too cheap to measure before the
 * large size would pass `largestSize`. Finally it compares the fastest of 3
 * runs at that size with the fastest of 3 at `factor` times it. Every timed
 * run starts after a garbage collection, where the engine allows one.
 */
export async function expectNearLinearGrowth<Input>({
    name,
    build,
    pass,
    from = 2_000,
    factor = 8,
    bound = 20,
    minimumTime = 10,
    largestSize = 1_048_576,
    repeat = 1,
    pure = false,
    snapshot = JSON.stringify,
}: GrowthCase<Input>): Promise<void> {
    if (repeat > 1) {
        if (!pure) {
            throw new Error(
                `${name}: repeat needs a pure pass; declare it with pure: true`,
            );
        }
        const input = await build(from);
        const before = snapshot(input);
        await pass(input);
        if (snapshot(input) !== before) {
            throw new Error(
                `${name}: repeat needs a pure pass, but the pass changed its input`,
            );
        }
    }

    await pass(await build(from));

    const fastestAt = async (size: number): Promise<number> => {
        let fastest = Infinity;
        for (let run = 0; run < RUNS_PER_SIZE; run++) {
            const input = await build(size);
            collectGarbage();
            const start = performance.now();
            for (let time = 0; time < repeat; time++) await pass(input);
            fastest = Math.min(fastest, performance.now() - start);
        }
        return fastest;
    };

    let size = from;
    for (;;) {
        if (size * factor > largestSize) {
            throw new Error(
                `${name}: too cheap to measure: under ${minimumTime} ms below size ${size}, and ${factor} × ${size} exceeds the largest size ${largestSize}`,
            );
        }
        if ((await fastestAt(size)) >= minimumTime) break;
        size *= 2;
    }

    const small = await fastestAt(size);
    const large = await fastestAt(size * factor);
    if (large > bound * small) {
        throw new Error(
            `${name}: ${factor}× the size (${size} → ${size * factor}) took ${(large / small).toFixed(1)}× the time (${small.toFixed(1)} ms → ${large.toFixed(1)} ms); a near-linear pass stays within ${bound}×`,
        );
    }
}
