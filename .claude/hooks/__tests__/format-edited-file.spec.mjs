import { mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
    createTemporaryDirectory,
    installHook,
    removeTemporaryDirectories,
    runProcess,
} from "./hookSandbox.mjs";

const INSTALLED_PRETTIER = join(
    import.meta.dirname,
    "..",
    "..",
    "..",
    "node_modules",
    "prettier",
);
const BADLY_FORMATTED = 'function greet(){return "hello"}\n';
const FORMATTED_WITH_PROJECT_CONFIGURATION =
    'function greet() {\n    return "hello";\n}\n';
const SILENT_SUCCESS = { exitCode: 0, stdout: "", stderr: "" };

afterEach(removeTemporaryDirectories);

describe("format hook", () => {
    it("formats an edited file in place with the project's prettier configuration", async () => {
        const projectDirectory = await createProject();
        const editedFile = await writeProjectFile(
            projectDirectory,
            "src/greeting.ts",
            BADLY_FORMATTED,
        );

        const hookRun = await runFormatHook(
            projectDirectory,
            editOf(editedFile),
        );

        expect(hookRun).toEqual(SILENT_SUCCESS);
        expect(await readFile(editedFile, "utf8")).toBe(
            FORMATTED_WITH_PROJECT_CONFIGURATION,
        );
    });

    it("formats a file whose path contains a space", async () => {
        const projectDirectory = await createProject();
        const editedFile = await writeProjectFile(
            projectDirectory,
            "src/shared helpers/my greeting.ts",
            BADLY_FORMATTED,
        );

        const hookRun = await runFormatHook(
            projectDirectory,
            editOf(editedFile),
        );

        expect(hookRun).toEqual(SILENT_SUCCESS);
        expect(await readFile(editedFile, "utf8")).toBe(
            FORMATTED_WITH_PROJECT_CONFIGURATION,
        );
    });

    it("leaves a file listed in .prettierignore untouched", async () => {
        const projectDirectory = await createProject();
        await writeProjectFile(projectDirectory, ".prettierignore", "vendor\n");
        const editedFile = await writeProjectFile(
            projectDirectory,
            "vendor/greeting.ts",
            BADLY_FORMATTED,
        );

        const hookRun = await runFormatHook(
            projectDirectory,
            editOf(editedFile),
        );

        expect(hookRun).toEqual(SILENT_SUCCESS);
        expect(await readFile(editedFile, "utf8")).toBe(BADLY_FORMATTED);
    });

    it("applies the .prettierignore of a checkout nested in the project to that checkout's files", async () => {
        const projectDirectory = await createProject();
        await writeProjectFile(
            projectDirectory,
            ".claude/worktrees/feature/.prettierignore",
            "vendor\n",
        );
        const editedFile = await writeProjectFile(
            projectDirectory,
            ".claude/worktrees/feature/vendor/greeting.ts",
            BADLY_FORMATTED,
        );

        const hookRun = await runFormatHook(
            projectDirectory,
            editOf(editedFile),
        );

        expect(hookRun).toEqual(SILENT_SUCCESS);
        expect(await readFile(editedFile, "utf8")).toBe(BADLY_FORMATTED);
    });

    it("leaves a file of a type prettier does not know untouched", async () => {
        const projectDirectory = await createProject();
        const editedFile = await writeProjectFile(
            projectDirectory,
            "notes.unknown-type",
            BADLY_FORMATTED,
        );

        const hookRun = await runFormatHook(
            projectDirectory,
            editOf(editedFile),
        );

        expect(hookRun).toEqual(SILENT_SUCCESS);
        expect(await readFile(editedFile, "utf8")).toBe(BADLY_FORMATTED);
    });

    it("leaves a file outside the project untouched", async () => {
        const projectDirectory = await createProject();
        const outsideFile = await writeProjectFile(
            await createTemporaryDirectory(),
            "greeting.ts",
            BADLY_FORMATTED,
        );

        const hookRun = await runFormatHook(
            projectDirectory,
            editOf(outsideFile),
        );

        expect(hookRun).toEqual(SILENT_SUCCESS);
        expect(await readFile(outsideFile, "utf8")).toBe(BADLY_FORMATTED);
    });

    it("leaves a file outside the project untouched when a link inside the project points to it", async () => {
        const projectDirectory = await createProject();
        const outsideFile = await writeProjectFile(
            await createTemporaryDirectory(),
            "greeting.ts",
            BADLY_FORMATTED,
        );
        const linkInsideProject = join(projectDirectory, "linked-greeting.ts");
        await symlink(outsideFile, linkInsideProject);

        const hookRun = await runFormatHook(
            projectDirectory,
            editOf(linkInsideProject),
        );

        expect(hookRun).toEqual(SILENT_SUCCESS);
        expect(await readFile(outsideFile, "utf8")).toBe(BADLY_FORMATTED);
    });

    it("ignores a file that does not exist", async () => {
        const projectDirectory = await createProject();

        const hookRun = await runFormatHook(
            projectDirectory,
            editOf(join(projectDirectory, "src", "deleted.ts")),
        );

        expect(hookRun).toEqual(SILENT_SUCCESS);
    });

    it("ignores a directory", async () => {
        const projectDirectory = await createProject();
        const fileInDirectory = await writeProjectFile(
            projectDirectory,
            "src/greeting.ts",
            BADLY_FORMATTED,
        );

        const hookRun = await runFormatHook(
            projectDirectory,
            editOf(dirname(fileInDirectory)),
        );

        expect(hookRun).toEqual(SILENT_SUCCESS);
        expect(await readFile(fileInDirectory, "utf8")).toBe(BADLY_FORMATTED);
    });

    it.each([
        ["is empty", ""],
        ["is not JSON", "{not json"],
        ["names no file", '{"tool_name":"Edit","tool_input":{}}'],
    ])("ignores hook input that %s", async (_description, hookInput) => {
        const projectDirectory = await createProject();

        const hookRun = await runFormatHook(projectDirectory, hookInput);

        expect(hookRun).toEqual(SILENT_SUCCESS);
    });

    it("hands a file prettier cannot parse back to Claude with exit code 2", async () => {
        const projectDirectory = await createProject();
        const editedFile = await writeProjectFile(
            projectDirectory,
            "src/broken.ts",
            "const = ;\n",
        );

        const hookRun = await runFormatHook(
            projectDirectory,
            editOf(editedFile),
        );

        expect(hookRun.exitCode).toBe(2);
        expect(hookRun.stdout).toBe("");
        expect(hookRun.stderr).toContain(
            "prettier could not format src/broken.ts:\n",
        );
        expect(hookRun.stderr).toContain("SyntaxError");
        expect(await readFile(editedFile, "utf8")).toBe("const = ;\n");
    });

    it("lets the edit stand with a note when prettier is not installed", async () => {
        const projectDirectory = await createProject();
        await rm(join(projectDirectory, "node_modules"), { recursive: true });
        const editedFile = await writeProjectFile(
            projectDirectory,
            "src/greeting.ts",
            BADLY_FORMATTED,
        );

        const hookRun = await runFormatHook(
            projectDirectory,
            editOf(editedFile),
        );

        expect(hookRun).toEqual({
            exitCode: 0,
            stdout: "",
            stderr: "format-edited-file: prettier is not installed (run yarn install); nothing formatted.\n",
        });
        expect(await readFile(editedFile, "utf8")).toBe(BADLY_FORMATTED);
    });
});

async function createProject() {
    const projectDirectory = await createTemporaryDirectory();
    await installHook(projectDirectory, "format-edited-file.mjs");
    await writeProjectFile(
        projectDirectory,
        ".prettierrc.json",
        '{ "tabWidth": 4 }\n',
    );
    // The hook runs the prettier under the project's node_modules, so the
    // temporary project links to the one this repository installed.
    await mkdir(join(projectDirectory, "node_modules"));
    await symlink(
        INSTALLED_PRETTIER,
        join(projectDirectory, "node_modules", "prettier"),
        "dir",
    );
    return projectDirectory;
}

async function writeProjectFile(projectDirectory, pathFromProject, contents) {
    const filePath = join(projectDirectory, pathFromProject);
    await mkdir(dirname(filePath), { recursive: true });
    await writeFile(filePath, contents);
    return filePath;
}

function editOf(filePath) {
    return JSON.stringify({
        hook_event_name: "PostToolUse",
        tool_name: "Edit",
        tool_input: { file_path: filePath },
    });
}

// The environment is empty because the hook has to work from a desktop
// launcher's PATH, on which neither node nor yarn can be found.
function runFormatHook(projectDirectory, hookInput) {
    return runProcess(
        process.execPath,
        [join(projectDirectory, ".claude", "hooks", "format-edited-file.mjs")],
        { cwd: projectDirectory, env: {}, input: hookInput },
    );
}
