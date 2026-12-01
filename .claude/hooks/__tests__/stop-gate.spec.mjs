import { constants } from "node:fs";
import {
    chmod,
    copyFile,
    mkdir,
    mkdtemp,
    readFile,
    rm,
    writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import {
    createTemporaryDirectory,
    installHook,
    removeTemporaryDirectories,
    runProcess,
    writeForwardingScript,
} from "./hookSandbox.mjs";

const STOP_INPUT = '{"hook_event_name":"Stop","stop_hook_active":false}';
const CONTINUING_AFTER_GATE_INPUT =
    '{"hook_event_name":"Stop","stop_hook_active":true}';
const ALL_CHECKS = ["typecheck", "lint", "test src/architecture.spec.ts"];
const SILENT_SUCCESS = { exitCode: 0, stdout: "", stderr: "" };
const SOURCE_FILE = "src/model.ts";
const CHANGED_SOURCE = "export const answer = 43;\n";

// Records each call, and fails the check named in FAILING_CHECK the way a
// real check does: with its findings on stdout and a non-zero exit code.
const STUB_YARN = `#!/bin/sh
echo "$*" >> "$YARN_INVOCATION_LOG"
if [ "$1" = "$FAILING_CHECK" ]; then
    echo "$1 reported a problem"
    exit 1
fi
`;

let toolsDirectory;
let nodeOutsideAnyToolDirectory;
let gitOnlyDirectory;
let stubYarnDirectory;

// The gate puts the directory of the node that runs it in front of PATH, and
// on a developer machine corepack's yarn sits in that directory. Run with
// that node, the gate would always find the real yarn, which refuses to run
// scripts in a project that was never installed. A copy of the node binary
// in a directory of its own leaves PATH alone in deciding which yarn the
// gate finds, if any.
beforeAll(async () => {
    toolsDirectory = await mkdtemp(
        join(tmpdir(), "egon-core-stop-gate-tools-"),
    );
    nodeOutsideAnyToolDirectory = join(toolsDirectory, "node", "node");
    await mkdir(dirname(nodeOutsideAnyToolDirectory));
    await copyFile(
        process.execPath,
        nodeOutsideAnyToolDirectory,
        constants.COPYFILE_FICLONE,
    );
    await chmod(nodeOutsideAnyToolDirectory, 0o755);
    // macOS verifies a new binary when it first starts, which takes about
    // a second. Starting it here keeps that out of the first test's time
    // limit, and a copy that cannot start fails with its own message.
    const firstStart = await runProcess(
        nodeOutsideAnyToolDirectory,
        ["--version"],
        { env: {}, input: "" },
    );
    if (firstStart.exitCode !== 0) {
        throw new Error(
            `the copied node binary does not start: ${firstStart.stderr}`,
        );
    }

    gitOnlyDirectory = join(toolsDirectory, "git");
    await writeForwardingScript(gitOnlyDirectory, "git");

    stubYarnDirectory = join(toolsDirectory, "yarn");
    await mkdir(stubYarnDirectory);
    await writeFile(join(stubYarnDirectory, "yarn"), STUB_YARN, {
        mode: 0o755,
    });
});

afterAll(async () => {
    await rm(toolsDirectory, { recursive: true, force: true });
});

afterEach(removeTemporaryDirectories);

describe("stop gate", () => {
    it("runs the type check, the linter and the architecture spec when a file under src/ changed", async () => {
        const checkout = await createCheckout();
        await writeCheckoutFile(checkout, SOURCE_FILE, CHANGED_SOURCE);

        const gateRun = await runStopGate(checkout, STOP_INPUT);

        expect(gateRun).toEqual(SILENT_SUCCESS);
        expect(await readYarnInvocations(checkout)).toEqual(ALL_CHECKS);
    });

    it("checks a change that was committed since the branch left the trunk", async () => {
        const checkout = await createCheckout();
        await git(checkout, ["update-ref", "refs/remotes/origin/main", "HEAD"]);
        await writeCheckoutFile(checkout, SOURCE_FILE, CHANGED_SOURCE);
        await git(checkout, ["commit", "--quiet", "--all", "-m", "change"]);

        const gateRun = await runStopGate(checkout, STOP_INPUT);

        expect(gateRun).toEqual(SILENT_SUCCESS);
        expect(await readYarnInvocations(checkout)).toEqual(ALL_CHECKS);
    });

    it("runs no checks when nothing under src/ differs from the trunk", async () => {
        const checkout = await createCheckout();
        await writeCheckoutFile(checkout, "README.md", "# Renamed project\n");

        const gateRun = await runStopGate(checkout, STOP_INPUT);

        expect(gateRun).toEqual(SILENT_SUCCESS);
        expect(await readYarnInvocations(checkout)).toEqual([]);
    });

    it("runs no checks while Claude is already continuing because of the gate", async () => {
        const checkout = await createCheckout();
        await writeCheckoutFile(checkout, SOURCE_FILE, CHANGED_SOURCE);

        const gateRun = await runStopGate(
            checkout,
            CONTINUING_AFTER_GATE_INPUT,
        );

        expect(gateRun).toEqual(SILENT_SUCCESS);
        expect(await readYarnInvocations(checkout)).toEqual([]);
    });

    it("records a state that passed in the git directory and does not check it again", async () => {
        const checkout = await createCheckout();
        await writeCheckoutFile(checkout, SOURCE_FILE, CHANGED_SOURCE);
        await runStopGate(checkout, STOP_INPUT);

        const secondGateRun = await runStopGate(checkout, STOP_INPUT);

        expect(secondGateRun).toEqual(SILENT_SUCCESS);
        expect(await readYarnInvocations(checkout)).toEqual(ALL_CHECKS);
        expect(await readPassedRecord(checkout)).toMatch(/^[0-9a-f]{64}\n$/);
    });

    it("checks again once the source files changed after a pass", async () => {
        const checkout = await createCheckout();
        await writeCheckoutFile(checkout, SOURCE_FILE, CHANGED_SOURCE);
        await runStopGate(checkout, STOP_INPUT);
        await writeCheckoutFile(
            checkout,
            SOURCE_FILE,
            "export const answer = 44;\n",
        );

        const secondGateRun = await runStopGate(checkout, STOP_INPUT);

        expect(secondGateRun).toEqual(SILENT_SUCCESS);
        expect(await readYarnInvocations(checkout)).toEqual([
            ...ALL_CHECKS,
            ...ALL_CHECKS,
        ]);
    });

    it("hands a failing check back to Claude with exit code 2, its name and its output", async () => {
        const checkout = await createCheckout();
        await writeCheckoutFile(checkout, "src/added.ts", CHANGED_SOURCE);

        const gateRun = await runStopGate(checkout, STOP_INPUT, {
            failingCheck: "lint",
        });

        expect(gateRun.exitCode).toBe(2);
        expect(gateRun.stdout).toBe("");
        expect(gateRun.stderr).toContain(
            "Stop gate: `yarn lint` failed with exit code 1 after files under src/ changed.\n",
        );
        expect(gateRun.stderr).toContain("\nlint reported a problem\n");
        expect(await readYarnInvocations(checkout)).toEqual([
            "typecheck",
            "lint",
        ]);
    });

    it("never records a failing state as passed and hands it back only once", async () => {
        const checkout = await createCheckout();
        await writeCheckoutFile(checkout, SOURCE_FILE, CHANGED_SOURCE);
        await runStopGate(checkout, STOP_INPUT, { failingCheck: "typecheck" });

        const secondGateRun = await runStopGate(checkout, STOP_INPUT);

        expect(secondGateRun).toEqual({
            exitCode: 0,
            stdout: "",
            stderr: "stop-gate: these source files already failed the checks and the failure was reported; the checks did not run again.\n",
        });
        expect(await readYarnInvocations(checkout)).toEqual(["typecheck"]);
        expect(await readPassedRecord(checkout)).toBeUndefined();
    });

    it("lets the session end with a note when yarn cannot be found", async () => {
        const checkout = await createCheckout();
        await writeCheckoutFile(checkout, SOURCE_FILE, CHANGED_SOURCE);

        const gateRun = await runStopGate(checkout, STOP_INPUT, {
            toolDirectories: [gitOnlyDirectory],
        });

        expect(gateRun).toEqual({
            exitCode: 0,
            stdout: "",
            stderr: "stop-gate: yarn typecheck could not run (spawnSync yarn ENOENT).\n",
        });
        expect(await readPassedRecord(checkout)).toBeUndefined();
    });

    it("lets the session end with a note when dependencies are not installed", async () => {
        const checkout = await createCheckout();
        await rm(join(checkout.projectDirectory, "node_modules"), {
            recursive: true,
        });
        await writeCheckoutFile(checkout, SOURCE_FILE, CHANGED_SOURCE);

        const gateRun = await runStopGate(checkout, STOP_INPUT);

        expect(gateRun).toEqual({
            exitCode: 0,
            stdout: "",
            stderr: "stop-gate: dependencies are not installed; the checks did not run.\n",
        });
        expect(await readYarnInvocations(checkout)).toEqual([]);
    });

    it("lets the session end with a note when the hook input cannot be read", async () => {
        const checkout = await createCheckout();
        await writeCheckoutFile(checkout, SOURCE_FILE, CHANGED_SOURCE);

        const gateRun = await runStopGate(checkout, "");

        expect(gateRun).toEqual({
            exitCode: 0,
            stdout: "",
            stderr: "stop-gate: the hook input could not be read; the checks did not run.\n",
        });
        expect(await readYarnInvocations(checkout)).toEqual([]);
    });
});

async function createCheckout() {
    const sandboxDirectory = await createTemporaryDirectory();
    const checkout = {
        projectDirectory: join(sandboxDirectory, "project"),
        // Outside the project, so the record is not itself a change there.
        yarnInvocationLog: join(sandboxDirectory, "yarn-invocations.log"),
    };
    await installHook(checkout.projectDirectory, "stop-gate.mjs");
    await mkdir(join(checkout.projectDirectory, "node_modules"));
    await writeCheckoutFile(checkout, "README.md", "# Project\n");
    await writeCheckoutFile(
        checkout,
        SOURCE_FILE,
        "export const answer = 42;\n",
    );

    await git(checkout, ["init", "--quiet", "--initial-branch=main"]);
    // The developer's identity and signing setup must not decide whether
    // the commits below succeed.
    await git(checkout, ["config", "user.name", "Stop Gate Spec"]);
    await git(checkout, ["config", "user.email", "stop-gate@example.invalid"]);
    await git(checkout, ["config", "commit.gpgsign", "false"]);
    await git(checkout, ["add", "README.md", "src"]);
    await git(checkout, ["commit", "--quiet", "-m", "initial"]);
    return checkout;
}

async function writeCheckoutFile(checkout, pathFromProject, contents) {
    const filePath = join(checkout.projectDirectory, pathFromProject);
    await mkdir(dirname(filePath), { recursive: true });
    await writeFile(filePath, contents);
}

// Every variable is named here, so git settings of the developer, or of a
// git hook this suite may run under, cannot reach the temporary repository.
function hermeticEnvironment(toolDirectories) {
    return {
        PATH: toolDirectories.join(delimiter),
        GIT_CONFIG_GLOBAL: "/dev/null",
        GIT_CONFIG_NOSYSTEM: "1",
    };
}

async function git(checkout, gitArguments) {
    const gitRun = await runProcess(
        join(gitOnlyDirectory, "git"),
        gitArguments,
        {
            cwd: checkout.projectDirectory,
            env: hermeticEnvironment([gitOnlyDirectory]),
            input: "",
        },
    );
    if (gitRun.exitCode !== 0) {
        throw new Error(`git ${gitArguments[0]} failed: ${gitRun.stderr}`);
    }
}

function runStopGate(
    checkout,
    hookInput,
    {
        failingCheck = "",
        toolDirectories = [stubYarnDirectory, gitOnlyDirectory],
    } = {},
) {
    return runProcess(
        nodeOutsideAnyToolDirectory,
        [join(checkout.projectDirectory, ".claude", "hooks", "stop-gate.mjs")],
        {
            cwd: checkout.projectDirectory,
            env: {
                ...hermeticEnvironment(toolDirectories),
                YARN_INVOCATION_LOG: checkout.yarnInvocationLog,
                FAILING_CHECK: failingCheck,
            },
            input: hookInput,
        },
    );
}

async function readYarnInvocations(checkout) {
    const invocationLog = await readFileIfPresent(checkout.yarnInvocationLog);
    return invocationLog === undefined
        ? []
        : invocationLog.trimEnd().split("\n");
}

function readPassedRecord(checkout) {
    return readFileIfPresent(
        join(checkout.projectDirectory, ".git", "claude-stop-gate-passed"),
    );
}

async function readFileIfPresent(filePath) {
    try {
        return await readFile(filePath, "utf8");
    } catch (error) {
        if (error.code === "ENOENT") return undefined;
        throw error;
    }
}
