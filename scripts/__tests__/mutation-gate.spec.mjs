import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
    checkGate,
    fileScores,
    raiseFloors,
    runMutationGate,
} from "../mutation-gate.mjs";

/** The `mutate` patterns of a run over every domain file. */
const EVERY_DOMAIN_FILE = ["src/**/domain/**/*.ts", "!src/**/__tests__/**"];

/**
 * A Stryker JSON report (mutation-testing-report-schema) with these files,
 * by default of a full run over every domain file.
 */
function report(
    files,
    projectRoot,
    { mutate = EVERY_DOMAIN_FILE, incremental = false } = {},
) {
    return {
        schemaVersion: "2",
        thresholds: { high: 95, low: 90 },
        ...(projectRoot ? { projectRoot } : {}),
        config: { mutate, incremental },
        files: Object.fromEntries(
            Object.entries(files).map(([path, statuses]) => [
                path,
                {
                    language: "typescript",
                    source: "",
                    mutants: statuses.map((status, index) => ({
                        id: `${path}#${index}`,
                        mutatorName: "ConditionalExpression",
                        replacement: "true",
                        status,
                        location: {
                            start: { line: 1, column: 1 },
                            end: { line: 1, column: 2 },
                        },
                    })),
                },
            ]),
        ),
    };
}

/** `killed` killed and `survived` surviving mutants. */
function mutants(killed, survived) {
    return [
        ...Array.from({ length: killed }, () => "Killed"),
        ...Array.from({ length: survived }, () => "Survived"),
    ];
}

const A = "src/story/domain/a.ts";
const B = "src/story/domain/b.ts";
const C = "src/story/domain/c.ts";

describe("fileScores", () => {
    it("scores killed and timed-out mutants against every mutant a test could have caught", () => {
        const scores = fileScores(
            report({
                [A]: [
                    "Killed",
                    "Killed",
                    "Timeout",
                    "Survived",
                    "NoCoverage",
                    "Ignored",
                    "CompileError",
                    "RuntimeError",
                    "Pending",
                ],
            }),
        );

        expect(scores.get(A)).toEqual({
            score: 60,
            killed: 2,
            timeout: 1,
            survived: 1,
            noCoverage: 1,
        });
    });

    it("has no score for a file whose mutants all fall outside the score", () => {
        const scores = fileScores(
            report({ [A]: ["Ignored", "CompileError"], [B]: [] }),
        );

        expect(scores.get(A)?.score).toBeNull();
        expect(scores.get(B)?.score).toBeNull();
    });

    it("keys files by their path relative to the project root", () => {
        const scores = fileScores(
            report({ [`/work/egon-core/${A}`]: ["Killed"] }, "/work/egon-core"),
            "/elsewhere",
        );

        expect([...scores.keys()]).toEqual([A]);
    });

    it("falls back to the given root when the report names none", () => {
        const scores = fileScores(
            report({ [`/work/egon-core/${A}`]: ["Killed"] }),
            "/work/egon-core",
        );

        expect([...scores.keys()]).toEqual([A]);
    });
});

describe("checkGate", () => {
    const allExist = () => true;

    function failuresFor(files, baseline, fileExists = allExist) {
        return checkGate({
            scores: fileScores(report(files)),
            baseline,
            fileExists,
        });
    }

    it("passes a file missing from the baseline at 100%", () => {
        expect(failuresFor({ [A]: mutants(3, 0) }, {})).toEqual([]);
    });

    it("fails a file missing from the baseline below 100%", () => {
        expect(failuresFor({ [A]: mutants(999, 1) }, {})).toEqual([
            `${A}: 99.90% is below 100%, which a file without a floor in mutation-baseline.json must reach`,
        ]);
    });

    it("passes a listed file at or above its floor", () => {
        expect(
            failuresFor(
                { [A]: mutants(3, 1), [B]: mutants(4, 1) },
                { [A]: 75, [B]: 75 },
            ),
        ).toEqual([]);
    });

    it("fails a listed file below its floor", () => {
        expect(failuresFor({ [A]: mutants(2, 1) }, { [A]: 66.67 })).toEqual([
            `${A}: 66.66% is below its floor of 66.67%`,
        ]);
    });

    it("passes a file without a score, listed or not", () => {
        expect(
            failuresFor(
                { [A]: ["CompileError"], [B]: ["Ignored"] },
                { [A]: 80 },
            ),
        ).toEqual([]);
    });

    it("fails a stale entry whose file no longer exists", () => {
        expect(
            failuresFor({ [A]: mutants(1, 0) }, { [B]: 50 }, (path) =>
                path === A ? true : false,
            ),
        ).toEqual([
            `${B}: listed in mutation-baseline.json, but the file no longer exists; move the entry with the file, or let --update drop it`,
        ]);
    });

    it("fails a listed file that a run over every domain file leaves out, since it has no mutant left", () => {
        expect(failuresFor({ [A]: mutants(1, 0) }, { [B]: 50 })).toEqual([
            `${B}: has no mutant left, so its entry in mutation-baseline.json is stale; let --update drop it`,
        ]);
    });

    it("lists every failure, in path order", () => {
        expect(
            failuresFor(
                { [C]: mutants(1, 1), [A]: mutants(1, 1) },
                { [B]: 50 },
                (path) => path !== B,
            ),
        ).toEqual([
            `${A}: 50.00% is below 100%, which a file without a floor in mutation-baseline.json must reach`,
            `${B}: listed in mutation-baseline.json, but the file no longer exists; move the entry with the file, or let --update drop it`,
            `${C}: 50.00% is below 100%, which a file without a floor in mutation-baseline.json must reach`,
        ]);
    });
});

describe("raiseFloors", () => {
    function raised(files, baseline) {
        return raiseFloors(baseline, fileScores(report(files)));
    }

    it("raises a floor to the score, rounded down to two decimals", () => {
        expect(raised({ [A]: mutants(2, 1) }, { [A]: 50 })).toEqual({
            [A]: 66.66,
        });
    });

    it("never lowers a floor", () => {
        expect(raised({ [A]: mutants(1, 1) }, { [A]: 60 })).toEqual({
            [A]: 60,
        });
    });

    it("drops the entry of a file that reached 100%", () => {
        expect(
            raised(
                { [A]: mutants(2, 0), [B]: mutants(4, 1) },
                { [A]: 90, [B]: 80 },
            ),
        ).toEqual({ [B]: 80 });
    });

    it("keeps an entry whose mutants all fall outside the score", () => {
        expect(raised({ [A]: ["CompileError"] }, { [A]: 70 })).toEqual({
            [A]: 70,
        });
    });

    it("drops an entry the report leaves out", () => {
        expect(raised({ [A]: mutants(1, 1) }, { [A]: 10, [B]: 80 })).toEqual({
            [A]: 50,
        });
    });

    it("never adds a new file", () => {
        expect(
            raised({ [A]: mutants(1, 1), [C]: mutants(1, 1) }, { [A]: 10 }),
        ).toEqual({ [A]: 50 });
    });

    it("orders the entries by path", () => {
        expect(
            Object.keys(
                raised(
                    {
                        [A]: mutants(1, 1),
                        [B]: mutants(1, 1),
                        [C]: mutants(1, 1),
                    },
                    { [C]: 10, [A]: 10, [B]: 10 },
                ),
            ),
        ).toEqual([A, B, C]);
    });
});

describe("runMutationGate", () => {
    const roots = [];

    afterEach(async () => {
        await Promise.all(
            roots
                .splice(0)
                .map((root) => rm(root, { recursive: true, force: true })),
        );
    });

    /** A repository with the given domain files, report and baseline. */
    async function repository({
        files,
        existing = Object.keys(files),
        baseline,
        run = {},
    }) {
        const root = await mkdtemp(join(tmpdir(), "mutation-gate-"));
        roots.push(root);
        for (const path of existing) {
            await mkdir(join(root, path, ".."), { recursive: true });
            await writeFile(join(root, path), "export {};\n");
        }
        await mkdir(join(root, "reports/mutation"), { recursive: true });
        await writeFile(
            join(root, "reports/mutation/mutation.json"),
            JSON.stringify(report(files, root, run)),
        );
        if (baseline) {
            await writeFile(
                join(root, "mutation-baseline.json"),
                `${JSON.stringify(baseline, null, 4)}\n`,
            );
        }
        return root;
    }

    function run(root, options = {}) {
        const lines = [];
        return runMutationGate({
            root,
            configuredMutate: EVERY_DOMAIN_FILE,
            log: (line) => lines.push(line),
            ...options,
        }).then((exitCode) => ({ exitCode, lines }));
    }

    it("exits 0 and says so when every file holds", async () => {
        const root = await repository({
            files: { [A]: mutants(3, 1), [B]: mutants(2, 0) },
            baseline: { [A]: 75 },
        });

        const { exitCode, lines } = await run(root);

        expect(exitCode).toBe(0);
        expect(lines.at(-1)).toBe(
            "Mutation gate passed: 2 domain files, 1 with a floor below 100%.",
        );
    });

    it("exits 1 and lists the failures when a file falls short", async () => {
        const root = await repository({
            files: { [A]: mutants(1, 1) },
            baseline: { [A]: 75 },
        });

        const { exitCode, lines } = await run(root);

        expect(exitCode).toBe(1);
        expect(lines).toContain(`  ${A}: 50.00% is below its floor of 75%`);
    });

    it("treats a missing baseline as an empty one", async () => {
        const root = await repository({ files: { [A]: mutants(1, 1) } });

        const { exitCode } = await run(root);

        expect(exitCode).toBe(1);
    });

    it("fails with a hint when the report is missing", async () => {
        const root = await mkdtemp(join(tmpdir(), "mutation-gate-"));
        roots.push(root);

        await expect(run(root)).rejects.toThrow(
            "No mutation report at reports/mutation/mutation.json; run yarn test:mutation first.",
        );
    });

    it("writes raised floors with --update, then gates against them", async () => {
        const root = await repository({
            files: {
                [A]: mutants(3, 1),
                [B]: mutants(2, 0),
                [C]: mutants(1, 1),
            },
            baseline: { [A]: 50, [B]: 90 },
        });

        const { exitCode } = await run(root, { update: true });

        expect(
            JSON.parse(
                await readFile(join(root, "mutation-baseline.json"), "utf8"),
            ),
        ).toEqual({ [A]: 75 });
        expect(exitCode).toBe(1);
    });

    it("appends a table of the files below 100% to the step summary", async () => {
        const root = await repository({
            files: { [A]: mutants(3, 1), [B]: mutants(2, 0) },
            baseline: { [A]: 70 },
        });
        const summaryPath = join(root, "summary.md");
        await writeFile(summaryPath, "earlier step\n");

        await run(root, { summaryPath });

        expect(await readFile(summaryPath, "utf8")).toBe(
            [
                "earlier step",
                "## Mutation gate: passed",
                "",
                "Domain score 83.33% over 2 files; 1 file below 100%.",
                "",
                "| File | Score | Floor | Killed | Timeout | Survived | No coverage |",
                "| --- | ---: | ---: | ---: | ---: | ---: | ---: |",
                `| \`${A}\` | 75.00% | 70% | 3 | 0 | 1 | 0 |`,
                "",
            ].join("\n"),
        );
    });

    it("lists the failures in the step summary", async () => {
        const root = await repository({
            files: { [A]: mutants(2, 0) },
            existing: [A],
            baseline: { [B]: 70 },
        });
        const summaryPath = join(root, "summary.md");

        await run(root, { summaryPath });

        expect(await readFile(summaryPath, "utf8")).toBe(
            [
                "## Mutation gate: failed",
                "",
                `- ${B}: listed in mutation-baseline.json, but the file no longer exists; move the entry with the file, or let --update drop it`,
                "",
                "Domain score 100.00% over 1 file; 0 files below 100%.",
                "",
            ].join("\n"),
        );
    });

    it("refuses a report of a run narrowed with --mutate", async () => {
        const root = await repository({
            files: { [A]: mutants(1, 0) },
            baseline: { [B]: 50 },
            run: { mutate: [A] },
        });

        const { exitCode, lines } = await run(root);

        expect(exitCode).toBe(1);
        expect(lines).toEqual([
            `The report covers only ${A}, not every domain file; run yarn test:mutation without --mutate first.`,
        ]);
    });

    it("gates an incremental run over every domain file", async () => {
        const root = await repository({
            files: { [A]: mutants(1, 0) },
            run: { incremental: true },
        });

        const { exitCode } = await run(root);

        expect(exitCode).toBe(0);
    });

    it("raises no floor from an incremental run", async () => {
        const root = await repository({
            files: { [A]: mutants(3, 1) },
            baseline: { [A]: 50 },
            run: { incremental: true },
        });

        const { exitCode, lines } = await run(root, { update: true });

        expect(exitCode).toBe(1);
        expect(lines).toEqual([
            "Floors rise only from a full run, which an incremental one is not; run yarn test:mutation:full first.",
        ]);
        expect(
            JSON.parse(
                await readFile(join(root, "mutation-baseline.json"), "utf8"),
            ),
        ).toEqual({ [A]: 50 });
    });
});
