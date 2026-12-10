import { appendFile, readFile, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/**
 * The per-file mutation gate of the domain layers (ADR TST-4). It reads the
 * JSON report of a Stryker run over every domain file and checks each file
 * against its floor in `mutation-baseline.json`:
 *
 * - a file without a floor must score 100%;
 * - a file with a floor must not fall below it;
 * - an entry whose file no longer exists, or that has no mutant left, fails,
 *   so a moved file keeps its floor only through a visible edit.
 *
 * A report of a run narrowed with `--mutate` is refused. `--update` raises
 * floors to the measured scores and drops the entries of files that reached
 * 100% or left the report. It never lowers a floor, never adds a file and
 * reads only a full run: an incremental one can reuse results that changed
 * spec helpers would no longer give.
 */

export const REPORT_PATH = "reports/mutation/mutation.json";
export const BASELINE_PATH = "mutation-baseline.json";

const DETECTED = new Set(["Killed", "Timeout"]);
const UNDETECTED = new Set(["Survived", "NoCoverage"]);

/**
 * Scores per repo-relative file. Ignored, compile-error, runtime-error and
 * pending mutants do not count, as in Stryker's own mutation score; a file
 * left with no counted mutant has a `null` score.
 */
export function fileScores(report, root = process.cwd()) {
    const projectRoot = report.projectRoot ?? root;
    const scores = new Map();
    for (const [path, file] of Object.entries(report.files)) {
        const count = (status) =>
            file.mutants.filter((mutant) => mutant.status === status).length;
        const killed = count("Killed");
        const timeout = count("Timeout");
        const survived = count("Survived");
        const noCoverage = count("NoCoverage");
        const counted = file.mutants.filter(
            (mutant) =>
                DETECTED.has(mutant.status) || UNDETECTED.has(mutant.status),
        ).length;
        scores.set(repoRelative(path, projectRoot), {
            score: counted === 0 ? null : ((killed + timeout) / counted) * 100,
            killed,
            timeout,
            survived,
            noCoverage,
        });
    }
    return scores;
}

function repoRelative(path, projectRoot) {
    const relativePath = isAbsolute(path) ? relative(projectRoot, path) : path;
    return relativePath.split("\\").join("/");
}

/** A score rounded down to two decimals, so a floor never exceeds it. */
function roundDown(score) {
    return Math.floor(score * 100 + 1e-9) / 100;
}

function formatScore(score) {
    return `${roundDown(score).toFixed(2)}%`;
}

function holds(score, floor) {
    return score + 1e-9 >= floor;
}

/** Every way the scores break the baseline, ordered by file path. */
export function checkGate({ scores, baseline, fileExists }) {
    const failures = [];
    for (const [path, { score }] of scores) {
        if (score === null) {
            continue;
        }
        const floor = baseline[path];
        if (floor === undefined) {
            if (!holds(score, 100)) {
                failures.push([
                    path,
                    `${path}: ${formatScore(score)} is below 100%, which a file without a floor in ${BASELINE_PATH} must reach`,
                ]);
            }
        } else if (!holds(score, floor)) {
            failures.push([
                path,
                `${path}: ${formatScore(score)} is below its floor of ${floor}%`,
            ]);
        }
    }
    for (const path of Object.keys(baseline)) {
        if (!fileExists(path)) {
            failures.push([
                path,
                `${path}: listed in ${BASELINE_PATH}, but the file no longer exists; move the entry with the file, or let --update drop it`,
            ]);
        } else if (!scores.has(path)) {
            // Stryker's report leaves out a file that yields no mutant.
            failures.push([
                path,
                `${path}: has no mutant left, so its entry in ${BASELINE_PATH} is stale; let --update drop it`,
            ]);
        }
    }
    return failures
        .sort(([first], [second]) => first.localeCompare(second))
        .map(([, message]) => message);
}

/**
 * The baseline with every floor raised to its file's score, never lowered.
 * Only for the scores of a run over every domain file: an entry such a
 * report leaves out is dropped.
 */
export function raiseFloors(baseline, scores) {
    const raised = {};
    for (const path of Object.keys(baseline).sort()) {
        const floor = baseline[path];
        if (!scores.has(path)) {
            continue;
        }
        const { score } = scores.get(path);
        if (score === null) {
            raised[path] = floor;
        } else if (!holds(score, 100)) {
            raised[path] = Math.max(floor, roundDown(score));
        }
    }
    return raised;
}

function summaryTable({ scores, baseline, failures }) {
    const totals = { detected: 0, counted: 0 };
    const rows = [];
    for (const [path, file] of [...scores].sort(([first], [second]) =>
        first.localeCompare(second),
    )) {
        totals.detected += file.killed + file.timeout;
        totals.counted +=
            file.killed + file.timeout + file.survived + file.noCoverage;
        if (file.score !== null && !holds(file.score, 100)) {
            const floor =
                baseline[path] === undefined ? "none" : `${baseline[path]}%`;
            rows.push(
                `| \`${path}\` | ${formatScore(file.score)} | ${floor} | ${file.killed} | ${file.timeout} | ${file.survived} | ${file.noCoverage} |`,
            );
        }
    }
    const domainScore =
        totals.counted === 0
            ? "n/a"
            : formatScore((totals.detected / totals.counted) * 100);
    const fileCount = (count) => `${count} ${count === 1 ? "file" : "files"}`;
    return [
        `## Mutation gate: ${failures.length === 0 ? "passed" : "failed"}`,
        "",
        ...(failures.length === 0
            ? []
            : [...failures.map((failure) => `- ${failure}`), ""]),
        `Domain score ${domainScore} over ${fileCount(scores.size)}; ${fileCount(rows.length)} below 100%.`,
        "",
        ...(rows.length === 0
            ? []
            : [
                  "| File | Score | Floor | Killed | Timeout | Survived | No coverage |",
                  "| --- | ---: | ---: | ---: | ---: | ---: | ---: |",
                  ...rows,
                  "",
              ]),
    ].join("\n");
}

async function exists(path) {
    try {
        await stat(path);
        return true;
    } catch {
        return false;
    }
}

async function readJson(path) {
    return JSON.parse(await readFile(path, "utf8"));
}

/** The `mutate` patterns of `stryker.config.mjs`: a run over every domain file. */
async function configuredMutatePatterns() {
    const configPath = resolve(
        dirname(fileURLToPath(import.meta.url)),
        "../stryker.config.mjs",
    );
    const { default: config } = await import(pathToFileURL(configPath).href);
    return config.mutate;
}

function samePatterns(first = [], second = []) {
    return (
        first.length === second.length &&
        first.every((pattern, index) => pattern === second[index])
    );
}

/** Runs the gate in `root`; resolves to the process exit code. */
export async function runMutationGate({
    root = process.cwd(),
    update = false,
    summaryPath,
    configuredMutate,
    log = console.log,
} = {}) {
    const reportPath = resolve(root, REPORT_PATH);
    if (!(await exists(reportPath))) {
        throw new Error(
            `No mutation report at ${REPORT_PATH}; run yarn test:mutation first.`,
        );
    }
    const report = await readJson(reportPath);
    const mutate = report.config?.mutate;
    if (
        !samePatterns(
            mutate,
            configuredMutate ?? (await configuredMutatePatterns()),
        )
    ) {
        log(
            `The report covers only ${(mutate ?? []).join(", ")}, not every domain file; run yarn test:mutation without --mutate first.`,
        );
        return 1;
    }
    if (update && report.config.incremental) {
        log(
            "Floors rise only from a full run, which an incremental one is not; run yarn test:mutation:full first.",
        );
        return 1;
    }
    const scores = fileScores(report, root);
    const baselinePath = resolve(root, BASELINE_PATH);
    let baseline = (await exists(baselinePath))
        ? await readJson(baselinePath)
        : {};
    if (update) {
        baseline = raiseFloors(baseline, scores);
        await writeFile(baselinePath, `${JSON.stringify(baseline, null, 4)}\n`);
        log(`Raised the floors in ${BASELINE_PATH}.`);
    }

    const existing = new Set();
    for (const path of Object.keys(baseline)) {
        if (await exists(resolve(root, path))) {
            existing.add(path);
        }
    }
    const failures = checkGate({
        scores,
        baseline,
        fileExists: (path) => existing.has(path),
    });
    if (summaryPath) {
        await appendFile(
            summaryPath,
            summaryTable({ scores, baseline, failures }),
        );
    }
    if (failures.length === 0) {
        log(
            `Mutation gate passed: ${scores.size} domain files, ${Object.keys(baseline).length} with a floor below 100%.`,
        );
        return 0;
    }
    log(`Mutation gate failed (ADR TST-4):`);
    for (const failure of failures) {
        log(`  ${failure}`);
    }
    log(
        `Kill the surviving mutants, or simplify the code so they disappear; ` +
            `floors are lowered only by a decision in ADR TST-4.`,
    );
    return 1;
}

function parseArguments(argv) {
    const unknown = argv.filter((argument) => argument !== "--update");
    if (unknown.length > 0) {
        throw new Error(
            `Usage: node scripts/mutation-gate.mjs [--update] (unknown: ${unknown.join(" ")})`,
        );
    }
    return { update: argv.includes("--update") };
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : undefined;
if (invokedPath === fileURLToPath(import.meta.url)) {
    const { update } = parseArguments(process.argv.slice(2));
    process.exitCode = await runMutationGate({
        update,
        summaryPath: process.env.GITHUB_STEP_SUMMARY || undefined,
    });
}
