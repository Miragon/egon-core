/// <reference types="vitest" />
import { defineConfig } from "vite";
import { configDefaults } from "vitest/config";
import { playwright } from "@vitest/browser-playwright";
import dts from "vite-plugin-dts";
import tsconfigPaths from "vite-tsconfig-paths";
import { fileURLToPath } from "node:url";

const reactColorfulCompat = fileURLToPath(
    new URL(
        "./src/modeler/infrastructure/color-picker/ReactColorfulCompat.ts",
        import.meta.url,
    ),
);

const SOURCE_ROOT = fileURLToPath(new URL("./src", import.meta.url));
const DIST_ROOT = fileURLToPath(new URL("./dist", import.meta.url));

/** Specs of the `domain` project, which the `unit` project leaves out. */
const DOMAIN_SPECS = [
    "src/**/domain/**/__tests__/**/*.spec.ts",
    "src/__tests__/builders/__tests__/**/*.spec.ts",
    // Growth cases over plain stand-ins run here for the project's collector,
    // which the `unit` project cannot expose: its jsdom global then refuses
    // the stub the growth harness's own spec puts in the collector's place.
    "src/**/infrastructure/**/__tests__/*Growth.spec.ts",
];

/** Dependencies stay external so consumers dedupe diagram-js and friends. */
export default defineConfig({
    cacheDir: "node_modules/.vite",
    resolve: {
        // react-colorful is bundled; its React imports go to an adapter over
        // the exact Preact runtime diagram-js uses.
        alias: [
            { find: "react-dom/test-utils", replacement: "preact/test-utils" },
            { find: "react-dom/client", replacement: "preact/compat" },
            { find: "react-dom", replacement: "preact/compat" },
            { find: "react/jsx-runtime", replacement: "preact/jsx-runtime" },
            { find: "react", replacement: reactColorfulCompat },
        ],
    },
    plugins: [
        tsconfigPaths(),
        dts({
            entryRoot: SOURCE_ROOT,
            outDirs: [DIST_ROOT],
            include: ["src"],
            tsconfigPath: "./tsconfig.lib.json",
            copyDtsFiles: true,
            // Imported on first use, so Vitest and Stryker, which load this
            // config but never emit declarations, do not load the helper.
            beforeWriteFile: async (filePath, content) => {
                const { withExplicitExtensions } =
                    await import("./scripts/declarationSpecifiers.mjs");
                return {
                    content: withExplicitExtensions(filePath, content, {
                        outDir: DIST_ROOT,
                        sourceRoot: SOURCE_ROOT,
                    }),
                };
            },
        }),
        {
            // Fails the build when the notices do not name what it bundles
            // (ADR REL-1).
            name: "third-party-notices",
            apply: "build",
            async generateBundle(_options, bundle) {
                const { checkThirdPartyNotices } =
                    await import("./scripts/third-party-notices.mjs");
                await checkThirdPartyNotices({
                    root: fileURLToPath(new URL(".", import.meta.url)),
                    moduleIds: [...this.getModuleIds()],
                    bundle,
                });
            },
        },
    ],
    css: {
        preprocessorOptions: {
            scss: {},
        },
    },
    build: {
        outDir: "dist",
        // Vite 8 requires CSS splitting for a standalone stylesheet entry.
        cssCodeSplit: true,
        lib: {
            entry: {
                index: "src/index.ts",
                icons: "src/icons.ts",
                collaborative: "src/collaborative.ts",
                document: "src/document.ts",
                style: "src/styles.scss",
            },
            formats: ["es"],
            // Vite names library CSS after the package; the `./style.css`
            // export needs this name.
            cssFileName: "style",
        },
        rollupOptions: {
            input: {
                index: "src/index.ts",
                icons: "src/icons.ts",
                collaborative: "src/collaborative.ts",
                document: "src/document.ts",
                style: "src/styles.scss",
            },
            external: (id: string) =>
                [
                    // Only the collaborative and the document entry import it
                    // (ADR API-4).
                    "@miragon/modeler-api",
                    "diagram-js",
                    "diagram-js-direct-editing",
                    "didi",
                    "dompurify",
                    "ids",
                    "min-dash",
                    "min-dom",
                    "preact",
                    "tiny-svg",
                ].some((dep) => id === dep || id.startsWith(`${dep}/`)),
            output: {
                entryFileNames: "[name].js",
                assetFileNames: "[name].[ext]",
            },
        },
        commonjsOptions: {
            transformMixedEsModules: true,
        },
    },
    // Two tiers (ADR TST-1). The unit tier is two projects: `domain` runs the
    // framework-free specs under node (`DOMAIN_SPECS`), `unit` everything
    // else that needs no canvas under jsdom. `browser` is chromium, the only
    // tier where a real EgonClient boot renders (jsdom cannot compute SVG
    // getBBox).
    test: {
        globals: true,
        environment: "jsdom",
        // Spies and global stubs never leak into the next test, so no spec
        // resets them by hand.
        restoreMocks: true,
        unstubGlobals: true,
        server: {
            // Inlined so the React→Preact aliases above also apply in Vitest.
            deps: { inline: ["react-colorful"] },
        },
        coverage: {
            reportsDirectory: "coverage",
            // Counts untested production files too, not only loaded modules.
            include: ["src/**/*.ts", "src/**/*.tsx"],
            // Vitest's default exclude list is empty, so every non-production
            // path is named, including the re-export-only barrels (ADR TST-1).
            exclude: [
                "src/**/__tests__/**",
                "src/**/*.d.ts",
                "src/types/**",
                "src/collaborative.ts",
                "src/document.ts",
                "src/icons.ts",
                "src/index.ts",
            ],
            // The coverage-report action reads json-summary and json, which the
            // v8 default omits.
            reporter: ["text", "json-summary", "json"],
            // Merged coverage of all three projects, gated per layer at the measured
            // value rounded down. Thresholds only ratchet up (ADR TST-1).
            thresholds: {
                "src/**/domain/**": {
                    statements: 99,
                    branches: 100,
                    functions: 100,
                    lines: 99,
                },
                "src/*/service/**": {
                    statements: 99,
                    branches: 98,
                    functions: 100,
                    lines: 99,
                },
                "src/*/infrastructure/**": {
                    statements: 97,
                    branches: 91,
                    functions: 99,
                    lines: 98,
                },
                // Rewrites this file, so it is opt-in and never set in CI.
                autoUpdate:
                    process.env["COVERAGE_RATCHET"] === "1"
                        ? (threshold: number) => Math.floor(threshold)
                        : false,
            },
        },
        projects: [
            {
                extends: true,
                test: {
                    name: "domain",
                    // Domain files import no DOM (ADR ARC-1), so their specs
                    // skip the jsdom setup. The story builder imports only
                    // domain files, and its spec proves that it runs here.
                    environment: "node",
                    include: DOMAIN_SPECS,
                    // Lets the growth harness collect garbage outside its
                    // timed runs (ADR ARC-11).
                    execArgv: ["--expose-gc"],
                    // A browser spec under a domain folder runs in chromium only.
                    exclude: [
                        ...configDefaults.exclude,
                        "**/*.browser.spec.ts",
                    ],
                },
            },
            {
                extends: true,
                test: {
                    name: "unit",
                    // `exclude` replaces vitest's defaults, so re-add them
                    // before subtracting the specs other projects run.
                    exclude: [
                        ...configDefaults.exclude,
                        ...DOMAIN_SPECS,
                        "**/*.browser.spec.ts",
                        // Playwright owns the public-consumer journeys.
                        "demo/__tests__/**",
                        // Spec copies an interrupted mutation run leaves behind.
                        ".stryker-tmp/**",
                    ],
                },
            },
            {
                extends: true,
                // Served from source rather than pre-bundled, so the React
                // adapter it imports through the alias stays a module of its
                // own that coverage instruments.
                optimizeDeps: { exclude: ["react-colorful"] },
                test: {
                    name: "browser",
                    include: ["src/**/*.browser.spec.ts"],
                    setupFiles: [
                        "src/__tests__/setup/browserLeakGuard.ts",
                        "src/__tests__/setup/catalogueStopGuard.ts",
                    ],
                    browser: {
                        enabled: true,
                        headless: true,
                        // Lets the growth harness collect garbage outside
                        // its timed runs, as in the domain project (ADR
                        // ARC-11).
                        provider: playwright({
                            launchOptions: {
                                args: ["--js-flags=--expose-gc"],
                            },
                        }),
                        instances: [{ browser: "chromium" }],
                    },
                },
            },
        ],
    },
});
