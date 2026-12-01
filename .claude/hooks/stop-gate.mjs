// The layout rules in src/architecture.spec.ts are regression locks (ADR
// ARC-2), and a violation that only CI reports costs a push and a round
// trip. Before Claude stops, this gate runs the type check, the linter and
// the architecture spec when files under src/ differ from the trunk,
// committed or not, and hands a failure back once for each state of those
// files. It is a hook because a lock must not depend on the model choosing
// to run it (ADR ENG-6).
//
// The gate covers only the checkout this file lives in. A checkout nested
// in the project, such as a worktree under .claude/worktrees, is not gated
// from here, even though the format hook formats files edited there: the
// Stop input names the session's directory, not the checkouts that were
// edited, and the checks need that checkout's own installed dependencies.
// A session whose project directory is that checkout runs its own copy of
// this gate.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
    closeSync,
    existsSync,
    openSync,
    readFileSync,
    realpathSync,
    writeFileSync,
} from "node:fs";
import { delimiter, dirname, join, resolve } from "node:path";
import process from "node:process";
import { text } from "node:stream/consumers";

const SOURCE_DIRECTORY = "src";
const TRUNK_REFERENCE = "origin/main";
const CHECKS = [["typecheck"], ["lint"], ["test", "src/architecture.spec.ts"]];
const CHECK_TIMEOUT_MS = 90_000;
const REPORTED_LINES = 60;
const REPORTED_CHARACTERS = 8_000;
const PASSED_FINGERPRINT_FILE = "claude-stop-gate-passed";
const REPORTED_FINGERPRINT_FILE = "claude-stop-gate-reported";
const CHECK_OUTPUT_FILE = "claude-stop-gate-output.log";

const projectDirectory = realpathSync(resolve(import.meta.dirname, "..", ".."));

function note(message) {
    process.stderr.write(`stop-gate: ${message}\n`);
}

// Read as a stream: importing node:process puts stdin into non-blocking
// mode, and a synchronous read then fails whenever the pipe is empty.
async function readHookInput() {
    try {
        return JSON.parse(await text(process.stdin));
    } catch {
        return undefined;
    }
}

function git(gitArguments) {
    const gitRun = spawnSync("git", gitArguments, {
        cwd: projectDirectory,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
    });
    if (gitRun.error !== undefined || gitRun.status !== 0) {
        throw new Error(
            `git ${gitArguments[0]} failed: ${gitRun.error?.message ?? gitRun.stderr.trim()}`,
        );
    }
    return gitRun.stdout;
}

function findTrunkForkPoint() {
    // A change that was committed before Claude stops is as unchecked as an
    // uncommitted one, so the gate compares with the commit where the
    // branch left the trunk. Without that reference only uncommitted
    // changes can be told apart.
    try {
        return git(["merge-base", "HEAD", TRUNK_REFERENCE]).trim();
    } catch {
        return "HEAD";
    }
}

function listSourcePathsDifferingFrom(comparisonCommit) {
    // Without --no-renames a rename is one entry with two paths, which
    // would hide a path from the fingerprint.
    const trackedPaths = git([
        "diff",
        "--name-only",
        "-z",
        "--no-renames",
        comparisonCommit,
        "--",
        SOURCE_DIRECTORY,
    ]);
    const untrackedPaths = git([
        "ls-files",
        "--others",
        "--exclude-standard",
        "--full-name",
        "-z",
        "--",
        SOURCE_DIRECTORY,
    ]);
    return `${trackedPaths}${untrackedPaths}`
        .split("\0")
        .filter((differingPath) => differingPath !== "")
        .sort();
}

function fingerprintSourceState(differingPaths, repositoryRoot) {
    const fingerprint = createHash("sha256");
    // The checks read the whole tree, so the same working-tree changes on a
    // different commit are a different state.
    fingerprint.update(git(["rev-parse", "HEAD"]));
    for (const differingPath of differingPaths) {
        fingerprint.update(`\0${differingPath}\0`);
        try {
            fingerprint.update(
                readFileSync(join(repositoryRoot, differingPath)),
            );
        } catch {
            fingerprint.update("not a readable file");
        }
    }
    return fingerprint.digest("hex");
}

function readRecordedFingerprint(fingerprintPath) {
    try {
        return readFileSync(fingerprintPath, "utf8").trim();
    } catch {
        return undefined;
    }
}

function runCheck(yarnArguments, checkOutputPath) {
    const childEnvironment = {
        ...process.env,
        // Corepack puts its yarn shim next to node. The hook shell may have
        // a PATH without that directory even when node itself was found.
        PATH: `${dirname(process.execPath)}${delimiter}${process.env.PATH ?? ""}`,
        NO_COLOR: "1",
    };
    delete childEnvironment.FORCE_COLOR;

    // Both streams go to one file so the lines keep the order in which the
    // tool wrote them, which two separate pipes would lose.
    const checkOutput = openSync(checkOutputPath, "w");
    try {
        return spawnSync("yarn", yarnArguments, {
            cwd: projectDirectory,
            env: childEnvironment,
            stdio: ["ignore", checkOutput, checkOutput],
            timeout: CHECK_TIMEOUT_MS,
            // On Windows yarn is a .cmd file, which Node starts only
            // through a shell. The arguments are the constants above.
            shell: process.platform === "win32",
        });
    } finally {
        closeSync(checkOutput);
    }
}

function tailOfCheckOutput(checkOutputPath) {
    const lastLines = readFileSync(checkOutputPath, "utf8")
        .trimEnd()
        .split("\n")
        .slice(-REPORTED_LINES)
        .join("\n");
    return lastLines.slice(-REPORTED_CHARACTERS);
}

async function runStopGate() {
    const hookInput = await readHookInput();
    // Without readable input the gate cannot tell whether Claude is already
    // continuing because of it, and blocking then could repeat.
    if (hookInput === null || typeof hookInput !== "object") {
        note("the hook input could not be read; the checks did not run.");
        return 0;
    }
    if (hookInput.stop_hook_active === true) return 0;

    let gitDirectory;
    let differingPaths;
    let sourceFingerprint;
    try {
        // git reports paths from the repository root, which is where
        // they have to be read from.
        const [absoluteGitDirectory, repositoryRoot] = git([
            "rev-parse",
            "--absolute-git-dir",
            "--show-toplevel",
        ]).split("\n");
        gitDirectory = absoluteGitDirectory;
        differingPaths = listSourcePathsDifferingFrom(findTrunkForkPoint());
        if (differingPaths.length === 0) return 0;
        sourceFingerprint = fingerprintSourceState(
            differingPaths,
            repositoryRoot,
        );
    } catch (error) {
        note(`${error.message}; the checks did not run.`);
        return 0;
    }

    // The state lives in the git directory, which each worktree has for
    // itself, so nothing shows up in the working tree.
    const passedFingerprintPath = join(gitDirectory, PASSED_FINGERPRINT_FILE);
    const checkOutputPath = join(gitDirectory, CHECK_OUTPUT_FILE);
    if (readRecordedFingerprint(passedFingerprintPath) === sourceFingerprint) {
        return 0;
    }

    // A state that already failed was already handed back. Repeating it on
    // every turn would push Claude to change files somebody else left red.
    const reportedFingerprintPath = join(
        gitDirectory,
        REPORTED_FINGERPRINT_FILE,
    );
    if (
        readRecordedFingerprint(reportedFingerprintPath) === sourceFingerprint
    ) {
        note(
            "these source files already failed the checks and the failure was reported; the checks did not run again.",
        );
        return 0;
    }

    if (!existsSync(join(projectDirectory, "node_modules"))) {
        note("dependencies are not installed; the checks did not run.");
        return 0;
    }

    for (const yarnArguments of CHECKS) {
        const checkCommand = `yarn ${yarnArguments.join(" ")}`;
        let checkRun;
        try {
            checkRun = runCheck(yarnArguments, checkOutputPath);
        } catch (error) {
            note(`${error.message}; the checks did not run.`);
            return 0;
        }
        if (checkRun.error !== undefined || checkRun.status === null) {
            // A tool that cannot start or does not finish says nothing
            // about the code, and it must not keep the session from ending.
            const reason = checkRun.error?.message ?? checkRun.signal;
            note(`${checkCommand} could not run (${reason}).`);
            return 0;
        }
        if (checkRun.status !== 0) {
            process.stderr.write(
                [
                    `Stop gate: \`${checkCommand}\` failed with exit code ${checkRun.status} after files under ${SOURCE_DIRECTORY}/ changed.`,
                    "Fix the cause, or tell the user why it cannot be fixed. Do not relax a rule to make it pass (ADR ARC-2).",
                    "If the failure comes from changes you did not make, tell the user and leave those files as they are.",
                    `Last lines of the output (all of it is in ${checkOutputPath}):`,
                    "",
                    tailOfCheckOutput(checkOutputPath),
                    "",
                ].join("\n"),
            );
            try {
                writeFileSync(
                    reportedFingerprintPath,
                    `${sourceFingerprint}\n`,
                );
            } catch (error) {
                note(
                    `could not record the reported failure (${error.message}).`,
                );
            }
            return 2;
        }
    }

    try {
        writeFileSync(passedFingerprintPath, `${sourceFingerprint}\n`);
    } catch (error) {
        note(`could not record the passing state (${error.message}).`);
    }
    return 0;
}

process.exitCode = await runStopGate();
