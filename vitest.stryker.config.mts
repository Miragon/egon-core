import {
    defineConfig,
    type TestProjectInlineConfiguration,
} from "vitest/config";

import baseConfig from "./vite.config.mts";

/**
 * The Vitest config Stryker runs (ADR TST-4): the unit tier of
 * `vite.config.mts`, without the browser project and without coverage.
 * Stryker's runner cannot pick projects, so a browser project here would boot
 * chromium for every mutant, and coverage would only slow each run down.
 */
const UNIT_TIER_PROJECTS = new Set(["domain", "unit"]);

const { projects, ...test } = baseConfig.test ?? {};
delete test.coverage;

const unitTierProjects = (projects ?? []).flatMap((project) => {
    const inline = project as TestProjectInlineConfiguration;
    const name = inline.test?.name;
    if (typeof name !== "string" || !UNIT_TIER_PROJECTS.has(name)) {
        return [];
    }
    return [
        {
            ...inline,
            test: {
                ...inline.test,
                // Stryker runs its tests in worker threads, which refuse
                // engine flags such as --expose-gc; only the growth specs
                // excluded below use the collector.
                execArgv: [],
                exclude: [
                    ...(inline.test?.exclude ?? []),
                    // It scans raw sources, which Stryker has instrumented.
                    "src/architecture.spec.ts",
                    // Release and packaging scripts reach no domain file.
                    "scripts/**",
                    // Timing specs kill no mutant usefully, and an
                    // instrumented run would only make them slow and flaky.
                    "src/**/storyPassGrowth.spec.ts",
                    "src/__tests__/growth/**",
                ],
            },
        },
    ];
});

if (unitTierProjects.length !== UNIT_TIER_PROJECTS.size) {
    throw new Error(
        `vitest.stryker.config.mts expects the projects ${[...UNIT_TIER_PROJECTS].join(", ")} in vite.config.mts`,
    );
}

export default defineConfig({
    ...baseConfig,
    test: { ...test, projects: unitTierProjects },
});
