// CI rejects a pull request that `yarn format:check` does not pass (ADR
// ENG-2). Formatting each file right after Claude edits it keeps that gate
// from failing on layout alone, and it does not depend on Claude remembering
// to run prettier. The repo's own prettier runs, so the pinned version, the
// config and .prettierignore decide the result.

import { spawnSync } from "node:child_process";
import { existsSync, realpathSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import process from "node:process";
import { text } from "node:stream/consumers";

const PRETTIER_TIMEOUT_MS = 20_000;
const NEVER_FORMATTED_DIRECTORIES = new Set(["node_modules", ".git"]);

const projectDirectory = realpathSync(resolve(import.meta.dirname, "..", ".."));

function note(message) {
    process.stderr.write(`format-edited-file: ${message}\n`);
}

// Read as a stream: importing node:process puts stdin into non-blocking
// mode, and a synchronous read then fails whenever the pipe is empty.
async function readEditedFilePath() {
    try {
        const hookInput = JSON.parse(await text(process.stdin));
        const filePath = hookInput?.tool_input?.file_path;
        return typeof filePath === "string" && filePath !== ""
            ? filePath
            : undefined;
    } catch {
        return undefined;
    }
}

function resolveExistingFile(filePath) {
    try {
        // Symlinks are resolved so that a link inside the project cannot
        // make prettier rewrite a file that lives outside it.
        const realPath = realpathSync(resolve(projectDirectory, filePath));
        return statSync(realPath).isFile() ? realPath : undefined;
    } catch {
        return undefined;
    }
}

function pathInsideProject(realPath) {
    const pathFromProject = relative(projectDirectory, realPath);
    const isInside =
        pathFromProject !== "" &&
        !isAbsolute(pathFromProject) &&
        pathFromProject.split(sep)[0] !== "..";
    return isInside ? pathFromProject : undefined;
}

// Prettier reads .prettierignore from its working directory only. A checkout
// nested in the project, such as a worktree under .claude/worktrees, has its
// own copy, and the project's anchored patterns would not match its files.
function findDirectoryWhoseIgnoreFileApplies(realPath) {
    let directory = dirname(realPath);
    while (directory !== projectDirectory) {
        if (existsSync(join(directory, ".prettierignore"))) return directory;
        directory = dirname(directory);
    }
    return projectDirectory;
}

async function formatEditedFile() {
    const editedFilePath = await readEditedFilePath();
    if (editedFilePath === undefined) return 0;

    const realPath = resolveExistingFile(editedFilePath);
    if (realPath === undefined) return 0;

    const pathFromProject = pathInsideProject(realPath);
    if (pathFromProject === undefined) return 0;
    const isNeverFormatted = pathFromProject
        .split(sep)
        .some((segment) => NEVER_FORMATTED_DIRECTORIES.has(segment));
    if (isNeverFormatted) return 0;

    const prettierBinary = join(
        projectDirectory,
        "node_modules",
        "prettier",
        "bin",
        "prettier.cjs",
    );
    if (!existsSync(prettierBinary)) {
        note(
            "prettier is not installed (run yarn install); nothing formatted.",
        );
        return 0;
    }

    // The path is one element of an argument array and no shell is involved,
    // so spaces and quotes in a file name cannot change the command.
    const prettierRun = spawnSync(
        process.execPath,
        [
            prettierBinary,
            "--write",
            "--ignore-unknown",
            "--log-level",
            "warn",
            realPath,
        ],
        {
            cwd: findDirectoryWhoseIgnoreFileApplies(realPath),
            encoding: "utf8",
            stdio: ["ignore", "pipe", "pipe"],
            timeout: PRETTIER_TIMEOUT_MS,
        },
    );

    if (prettierRun.error !== undefined || prettierRun.status === null) {
        // A formatter that cannot run says nothing about the edit, so the
        // edit stands and CI's format check remains the gate.
        const reason = prettierRun.error?.message ?? prettierRun.signal;
        note(`prettier could not run (${reason}); nothing formatted.`);
        return 0;
    }
    if (prettierRun.status !== 0) {
        // Exit code 2 is the only PostToolUse result whose stderr Claude
        // sees, and a file prettier cannot parse is worth fixing now.
        const prettierMessage =
            `${prettierRun.stderr}${prettierRun.stdout}`.trim();
        process.stderr.write(
            `prettier could not format ${pathFromProject}:\n${prettierMessage}\n`,
        );
        return 2;
    }
    return 0;
}

process.exitCode = await formatEditedFile();
