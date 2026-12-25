import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const repositoryRoot = join(import.meta.dirname, "..", "..");
const MINIMAL_AGE_IN_MINUTES = 7 * 24 * 60;
const MINIMAL_COOLDOWN_IN_DAYS = 7;

/** A setting as Yarn reads it, so its defaults and units count too. */
function yarnSetting(name) {
    const output = execFileSync("yarn", ["config", "get", name, "--json"], {
        cwd: repositoryRoot,
        encoding: "utf8",
        // On Windows yarn is a .cmd file, which Node starts only through a
        // shell. The arguments are constants.
        shell: process.platform === "win32",
    });
    return JSON.parse(output);
}

function dependabotUpdates() {
    const configuration = readFileSync(
        join(repositoryRoot, ".github", "dependabot.yml"),
        "utf8",
    );
    return configuration
        .split(/^\s*- package-ecosystem:/m)
        .slice(1)
        .map((entry) => ({
            ecosystem: entry.split("\n")[0].trim(),
            hasCooldown: /^\s*cooldown:\s*$/m.test(entry),
            cooldownDays: [...entry.matchAll(/^\s*[\w-]+-days:\s*(\d+)/gm)].map(
                ([, days]) => Number(days),
            ),
        }));
}

// ADR ENG-1: the same supply-chain rules as the modeler suite.
describe("supply chain", () => {
    it("resolves no npm version younger than 7 days", () => {
        expect(yarnSetting("npmMinimalAgeGate")).toBeGreaterThanOrEqual(
            MINIMAL_AGE_IN_MINUTES,
        );
    });

    it("holds every scope to the same age, which a scope does not inherit", () => {
        for (const scope of Object.values(yarnSetting("npmScopes"))) {
            expect(scope.npmMinimalAgeGate).toBeGreaterThanOrEqual(
                MINIMAL_AGE_IN_MINUTES,
            );
        }
    });

    it("exempts only the contract the core follows from the age gate", () => {
        expect(yarnSetting("npmPreapprovedPackages")).toEqual([
            "@miragon/modeler-api",
        ]);
    });

    it("allows no git dependency, which would bypass the age gate", () => {
        expect(yarnSetting("approvedGitRepositories")).toEqual([]);
    });

    it("runs no install script unless dependenciesMeta lists it", () => {
        expect(yarnSetting("enableScripts")).toBe(false);
        expect(yarnSetting("logFilters")).toContainEqual({
            code: "YN0004",
            level: "error",
        });
    });

    it("lets Dependabot propose no version the age gate would refuse", () => {
        const updates = dependabotUpdates();

        expect(updates.map(({ ecosystem }) => ecosystem)).toEqual([
            "npm",
            "github-actions",
        ]);
        for (const { hasCooldown, cooldownDays } of updates) {
            expect(hasCooldown).toBe(true);
            expect(cooldownDays.length).toBeGreaterThan(0);
            for (const days of cooldownDays) {
                expect(days).toBeGreaterThanOrEqual(MINIMAL_COOLDOWN_IN_DAYS);
            }
        }
    });
});
