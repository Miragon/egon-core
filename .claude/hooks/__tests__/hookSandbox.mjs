import { execFile } from "node:child_process";
import { accessSync, constants } from "node:fs";
import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";

const HOOKS_DIRECTORY = join(import.meta.dirname, "..");
const temporaryDirectories = [];

export async function createTemporaryDirectory() {
    const temporaryDirectory = await mkdtemp(
        join(tmpdir(), "egon-core-hook-test-"),
    );
    temporaryDirectories.push(temporaryDirectory);
    return temporaryDirectory;
}

export async function removeTemporaryDirectories() {
    await Promise.all(
        temporaryDirectories
            .splice(0)
            .map((temporaryDirectory) =>
                rm(temporaryDirectory, { recursive: true, force: true }),
            ),
    );
}

// A hook takes the directory two levels above its own file as the project,
// so it runs against a temporary project only as a copy inside that project.
export async function installHook(projectDirectory, hookFileName) {
    const installedHooksDirectory = join(projectDirectory, ".claude", "hooks");
    await mkdir(installedHooksDirectory, { recursive: true });
    const installedHook = join(installedHooksDirectory, hookFileName);
    await copyFile(join(HOOKS_DIRECTORY, hookFileName), installedHook);
    return installedHook;
}

export function findOnPath(toolName) {
    for (const directory of (process.env.PATH ?? "").split(delimiter)) {
        const candidate = join(directory, toolName);
        try {
            accessSync(candidate, constants.X_OK);
            return candidate;
        } catch {
            continue;
        }
    }
    throw new Error(`${toolName} is not on PATH`);
}

// A PATH made of directories that hold only such scripts offers exactly the
// named tools, which lets a spec decide whether node or yarn can be found.
// They forward instead of linking because a tool may look for its own
// helpers next to the path it was started through.
export async function writeForwardingScript(
    directory,
    toolName,
    targetPath = findOnPath(toolName),
) {
    await mkdir(directory, { recursive: true });
    await writeFile(
        join(directory, toolName),
        `#!/bin/sh\nexec '${targetPath}' "$@"\n`,
        { mode: 0o755 },
    );
}

export function runProcess(command, commandArguments, { cwd, env, input }) {
    return new Promise((resolve) => {
        const childProcess = execFile(
            command,
            commandArguments,
            { cwd, env },
            (error, stdout, stderr) => {
                resolve({ exitCode: error ? error.code : 0, stdout, stderr });
            },
        );
        // A hook that ends without reading its input closes the pipe before
        // the input is written, and that must not fail the spec.
        childProcess.stdin.on("error", () => {});
        childProcess.stdin.end(input);
    });
}
