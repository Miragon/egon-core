/**
 * A growth case for a pass over a story document (ADR ARC-11, ADR TST-6): it
 * checks how the pass's time grows with the size of its input, never how
 * long it takes. A wall-clock budget depends on the machine and on what else
 * runs; how the time grows across sizes measured together does not.
 *
 * The harness times the pass at four sizes, each twice the one before, and
 * fits the exponent `k` of `time ∝ size^k` to them. A linear pass grows as
 * size^1, an n log n pass at these sizes as about size^1.1, a quadratic pass
 * as size^2. Larger inputs also outgrow the CPU caches, which takes a linear
 * pass to about size^1.3. The bound of size^1.5 lies between them.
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
    /**
     * Calibration doubles the size until the fastest run takes at least this
     * long, so the clock's resolution and fixed costs do not decide the
     * exponent.
     */
    readonly minimumTime?: number;
    /** Calibration gives up before the largest size would exceed this. */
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

/**
 * What the harness times with. Only the harness's own spec replaces it, with
 * a simulated machine whose times are exact.
 */
export interface GrowthMachine {
    /** Milliseconds, from any origin. */
    readonly clock: () => number;
    /**
     * Work in proportion to `units`, linear by construction, timed beside the
     * pass. `attempt` counts the measurements from 1; it is 0 while the
     * harness sizes the reference to the pass.
     */
    readonly reference: (units: number, attempt: number) => unknown;
}

/** The sizes of one measurement: the calibrated size times each of these. */
const SIZE_FACTORS: readonly number[] = [1, 2, 4, 8];
const LARGEST_FACTOR = SIZE_FACTORS[SIZE_FACTORS.length - 1];

/** Each size is timed once per round; the fastest run of a size counts. */
const ROUNDS = 5;

/** Fastest of this many runs, while calibrating the size. */
const CALIBRATION_RUNS = 3;

/** The largest exponent a near-linear pass may grow with. */
const LARGEST_EXPONENT = 1.5;

/**
 * How far the reference loop's exponent may stray from 1 before its
 * measurement counts as disturbed. A quadratic pass, corrected by at most
 * this much, still grows as size^1.75 and fails.
 */
const REFERENCE_TOLERANCE = 0.25;

/** Measurements before a disturbed machine fails the case. */
const ATTEMPTS = 3;

/**
 * The processor time of the calling thread where the engine reports it, as
 * Node does; the wall clock otherwise, as in a browser. Processor time does
 * not count the time in which the scheduler runs other processes, which on
 * a busy machine stretches a long run more than a short one.
 */
function threadClock(): () => number {
    const { process } = globalThis as {
        process?: { threadCpuUsage?: () => { user: number; system: number } };
    };
    const usage = process?.threadCpuUsage;
    if (typeof usage !== "function") return () => performance.now();
    return () => {
        const { user, system } = usage.call(process);
        return (user + system) / 1000;
    };
}

/**
 * Busy work in proportion to `units`. Every value stays a small integer, so
 * the engine never switches to slower number arithmetic halfway, and the
 * returned sum keeps the loop from being optimised away.
 */
function referenceLoop(units: number): number {
    let sum = 0;
    for (let index = 0; index < units; index++) {
        sum = (sum + (index & 1023)) & 0xffff;
    }
    return sum;
}

const THIS_MACHINE: GrowthMachine = {
    clock: threadClock(),
    reference: referenceLoop,
};

/**
 * Collects the garbage of the inputs built so far, where the engine exposes
 * a collector, as the projects of `vite.config.mts` do. Without it a timed run
 * at a large size pays for collecting the earlier large inputs, a cost the
 * small size never meets.
 */
function collectGarbage(): void {
    (globalThis as { gc?: () => void }).gc?.();
}

/** The slope of the least-squares line through `(log size, log time)`. */
function exponentOf(
    sizes: readonly number[],
    times: readonly number[],
): number {
    const xs = sizes.map(Math.log);
    const ys = times.map(Math.log);
    const meanX = xs.reduce((sum, x) => sum + x, 0) / xs.length;
    const meanY = ys.reduce((sum, y) => sum + y, 0) / ys.length;
    let covariance = 0;
    let variance = 0;
    xs.forEach((x, index) => {
        covariance += (x - meanX) * (ys[index] - meanY);
        variance += (x - meanX) ** 2;
    });
    return covariance / variance;
}

interface Measurement {
    readonly passTimes: readonly number[];
    readonly passExponent: number;
    readonly referenceExponent: number;
}

/**
 * Rejects when the pass's time grows faster than size^1.5. One untimed
 * warm-up run comes first. Calibration then doubles the size, starting at
 * `from`, until the fastest of 3 runs takes at least `minimumTime` ms, and
 * rejects a pass too cheap to measure before 8 times that size would pass
 * `largestSize`.
 *
 * A measurement times the pass at that size and at 2, 4 and 8 times it, in
 * 5 rounds that alternate their direction, so a change in the machine's load
 * reaches every size alike, and each size has 5 chances at a quiet moment. Every timed run starts after a garbage
 * collection, where the engine allows one, and the fastest run of each size
 * counts. Right after each run, a reference loop that is linear by
 * construction runs for `minimumTime` at the calibrated size, scaled by the
 * same size.
 *
 * The reference loop tells how the machine treated runs of these lengths.
 * Where it grew faster than linear, the pass is judged by what it grew beyond
 * that. Where it strayed more than 0.25 from size^1, the measurement is
 * disturbed and taken again, up to 3 times; the verdict is never retried.
 */
export async function expectNearLinearGrowth<Input>(
    {
        name,
        build,
        pass,
        from = 2_000,
        minimumTime = 10,
        largestSize = 1_048_576,
        repeat = 1,
        pure = false,
        snapshot = JSON.stringify,
    }: GrowthCase<Input>,
    { clock, reference }: GrowthMachine = THIS_MACHINE,
): Promise<void> {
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

    const timedRun = async (size: number): Promise<number> => {
        const input = await build(size);
        collectGarbage();
        const start = clock();
        for (let time = 0; time < repeat; time++) await pass(input);
        return clock() - start;
    };

    const timedReference = (units: number, attempt: number): number => {
        const start = clock();
        reference(units, attempt);
        return clock() - start;
    };

    const fastestAt = async (size: number): Promise<number> => {
        let fastest = Infinity;
        for (let run = 0; run < CALIBRATION_RUNS; run++) {
            fastest = Math.min(fastest, await timedRun(size));
        }
        return fastest;
    };

    let size = from;
    for (;;) {
        if (size * LARGEST_FACTOR > largestSize) {
            throw new Error(
                `${name}: too cheap to measure: under ${minimumTime} ms below size ${size}, and ${LARGEST_FACTOR} × ${size} exceeds the largest size ${largestSize}`,
            );
        }
        if ((await fastestAt(size)) >= minimumTime) break;
        size *= 2;
    }

    // Doubles the reference's units per size unit until a run at the
    // calibrated size takes `minimumTime`, as the pass's fastest run there
    // does at least, so the clock resolves the reference's runs as well.
    let unitsPerSize = 1;
    while (timedReference(size * unitsPerSize, 0) < minimumTime) {
        unitsPerSize *= 2;
    }

    const sizes = SIZE_FACTORS.map((factor) => factor * size);
    const measure = async (attempt: number): Promise<Measurement> => {
        const passTimes = sizes.map(() => Infinity);
        const referenceTimes = sizes.map(() => Infinity);
        for (let round = 0; round < ROUNDS; round++) {
            const order = sizes.map((_, index) => index);
            if (round % 2 === 1) order.reverse();
            for (const index of order) {
                passTimes[index] = Math.min(
                    passTimes[index],
                    await timedRun(sizes[index]),
                );
                referenceTimes[index] = Math.min(
                    referenceTimes[index],
                    timedReference(sizes[index] * unitsPerSize, attempt),
                );
            }
        }
        return {
            passTimes,
            passExponent: exponentOf(sizes, passTimes),
            referenceExponent: exponentOf(sizes, referenceTimes),
        };
    };

    const strayOf = ({ referenceExponent }: Measurement): number =>
        Math.abs(referenceExponent - 1);

    let best = await measure(1);
    for (
        let attempt = 2;
        attempt <= ATTEMPTS && strayOf(best) > REFERENCE_TOLERANCE;
        attempt++
    ) {
        const measurement = await measure(attempt);
        if (strayOf(measurement) < strayOf(best)) best = measurement;
    }
    const { passTimes, passExponent, referenceExponent } = best;
    if (strayOf(best) > REFERENCE_TOLERANCE) {
        throw new Error(
            `${name}: the machine was too busy to measure: in ${ATTEMPTS} measurements the reference loop, linear by construction, grew as size^${referenceExponent.toFixed(2)} at best; it has to stay within size^${1 - REFERENCE_TOLERANCE} to size^${1 + REFERENCE_TOLERANCE}`,
        );
    }

    const exponent = passExponent - Math.max(0, referenceExponent - 1);
    if (exponent > LARGEST_EXPONENT) {
        const smallest = passTimes[0];
        const largest = passTimes[passTimes.length - 1];
        throw new Error(
            `${name}: from size ${sizes[0]} to ${sizes[sizes.length - 1]} the time grew as size^${exponent.toFixed(2)} (${smallest.toFixed(1)} ms → ${largest.toFixed(1)} ms); a near-linear pass grows at most as size^${LARGEST_EXPONENT}`,
        );
    }
}
