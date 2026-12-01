import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
    createTemporaryDirectory,
    installHook,
    removeTemporaryDirectories,
    runProcess,
    writeForwardingScript,
} from "./hookSandbox.mjs";

const HOOK_THAT_REPORTS_ITS_INPUT = `import { text } from "node:stream/consumers";

const hookInput = await text(process.stdin);
process.stdout.write(\`\${process.argv.slice(2).join(" ")}|\${hookInput}\`);
process.exitCode = 2;
`;

afterEach(removeTemporaryDirectories);

describe("hook launcher", () => {
    it("runs the named hook with node from PATH, passing arguments and stdin in and the exit code out", async () => {
        const project = await createProject();
        await writeForwardingScript(
            project.toolsDirectory,
            "node",
            process.execPath,
        );

        const launcherRun = await runLauncher(
            project,
            ["report-input.mjs", "first", "second"],
            '{"hook_event_name":"Stop"}',
        );

        expect(launcherRun).toEqual({
            exitCode: 2,
            stdout: 'first second|{"hook_event_name":"Stop"}',
            stderr: "",
        });
    });

    it("falls back to the newest nvm release of the pinned major when node is not on PATH", async () => {
        const project = await createProject();
        await installNodeUnderNvm(project, "v24.9.0");
        await installNodeUnderNvm(project, "v24.21.0");
        await installNodeUnderNvm(project, "v24.3.5");
        await installNodeUnderNvm(project, "v25.30.0");

        const launcherRun = await runLauncher(project, ["report-input.mjs"]);

        expect(launcherRun).toEqual({
            exitCode: 0,
            stdout: "v24.21.0 ran report-input.mjs\n",
            stderr: "",
        });
    });

    it("lets the session continue with a note when node cannot be found", async () => {
        const project = await createProject();

        const launcherRun = await runLauncher(project, ["report-input.mjs"]);

        expect(launcherRun).toEqual({
            exitCode: 0,
            stdout: "",
            stderr: "egon-core hooks: node was not found on PATH or under nvm, so report-input.mjs did not run.\n",
        });
    });
});

async function createProject() {
    const projectDirectory = await createTemporaryDirectory();
    const project = {
        launcher: await installHook(projectDirectory, "run-node.sh"),
        nvmDirectory: join(projectDirectory, "nvm"),
        // Holds the launcher's own tools and nothing else, so node is on
        // PATH only when a spec puts it there.
        toolsDirectory: join(projectDirectory, "tools"),
    };
    await writeFile(join(projectDirectory, ".nvmrc"), "24\n");
    await writeFile(
        join(projectDirectory, ".claude", "hooks", "report-input.mjs"),
        HOOK_THAT_REPORTS_ITS_INPUT,
    );
    await mkdir(project.nvmDirectory);
    await writeForwardingScript(project.toolsDirectory, "dirname");
    await writeForwardingScript(project.toolsDirectory, "sed");
    return project;
}

async function installNodeUnderNvm(project, nodeVersion) {
    const binDirectory = join(
        project.nvmDirectory,
        "versions",
        "node",
        nodeVersion,
        "bin",
    );
    await mkdir(binDirectory, { recursive: true });
    await writeFile(
        join(binDirectory, "node"),
        `#!/bin/sh\necho "${nodeVersion} ran \${1##*/}"\n`,
        { mode: 0o755 },
    );
}

function runLauncher(project, launcherArguments, hookInput = "") {
    return runProcess("/bin/sh", [project.launcher, ...launcherArguments], {
        env: {
            PATH: project.toolsDirectory,
            NVM_DIR: project.nvmDirectory,
        },
        input: hookInput,
    });
}
