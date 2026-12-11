// @ts-check

/**
 * A run narrowed with `--mutate` scores only the files it names. The floors
 * in `mutation-baseline.json` judge such a run, not the global backstop.
 */
const narrowed = process.argv.some(
    (argument) =>
        argument === "--mutate" ||
        argument === "-m" ||
        argument.startsWith("--mutate="),
);

/**
 * Mutation testing of the domain layers, the domain's quality gate
 * (ADR TST-4). `scripts/mutation-gate.mjs` checks the JSON report per file
 * against `mutation-baseline.json`; `thresholds.break` is only the global
 * backstop and is raised with the floors.
 *
 * @type {import("@stryker-mutator/api/core").PartialStrykerOptions}
 */
export default {
    packageManager: "yarn",
    testRunner: "vitest",
    vitest: {
        configFile: "vitest.stryker.config.mts",
        related: true,
    },
    mutate: ["src/**/domain/**/*.ts", "!src/**/__tests__/**"],
    coverageAnalysis: "perTest",
    checkers: ["typescript"],
    tsconfigFile: "tsconfig.lib.json",
    // A static mutant first reached through a dynamic import() survived as a
    // false positive with `true`.
    ignoreStatic: false,
    thresholds: { high: 100, low: 99, break: narrowed ? null : 99 },
    reporters: ["clear-text", "progress", "html", "json"],
    // The sandbox copies only what the unit tier needs. A dangling symlink in
    // a skipped folder would abort the copy.
    ignorePatterns: [
        ".agents",
        ".claude",
        ".context",
        ".github",
        ".vitest",
        ".vitest-attachments",
        "blob-report",
        "coverage",
        "demo",
        "dist",
        "docs",
        "playwright-report",
        "public",
        "reports",
        "test-results",
    ],
};
