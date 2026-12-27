import { cp, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
    EXPECTED_PACKAGE_CONTRACT,
    extractCssAssetReferences,
    inspectContractPackageReach,
    inspectDocumentEntryReach,
    inspectPackageContract,
} from "../package-contract.mjs";

const temporaryRoots = [];

describe("CSS asset references", () => {
    it("decodes escaped quotes in embedded SVG without treating it as a file", () => {
        const css = String.raw`.icon { mask: url("data:image/svg+xml;utf8,<svg xmlns=\"http://www.w3.org/2000/svg\"><text>(icon)</text></svg>"); }`;
        expect(extractCssAssetReferences(css)).toEqual([
            'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg"><text>(icon)</text></svg>',
        ]);
    });

    it("retains embedded data and relative paths across URL quoting styles", () => {
        expect(
            extractCssAssetReferences(`
            @font-face { src: url( fonts/bpmn.woff2 ) }
            .a { mask: url('icons/group.svg') }
            .b { background: URL("data:image/png;base64,YQ==") }
        `),
        ).toEqual([
            "fonts/bpmn.woff2",
            "icons/group.svg",
            "data:image/png;base64,YQ==",
        ]);
    });

    it("decodes CSS escapes before validating asset paths", () => {
        expect(
            extractCssAssetReferences(String.raw`
            .a { background: url(icons/a\)b.svg) }
            .b { mask: url("\2e \2e /outside.svg") }
        `),
        ).toEqual(["icons/a)b.svg", "../outside.svg"]);
    });
});

afterEach(async () => {
    await Promise.all(
        temporaryRoots
            .splice(0)
            .map((root) => rm(root, { recursive: true, force: true })),
    );
});

describe("installed package contract", () => {
    it("accepts package identity, license, exports, and every emitted dist file", async () => {
        const fixture = await packageFixture();

        const result = await inspectPackageContract(fixture.options);

        expect(result.emittedFiles).toEqual([
            "chunk.js",
            "collaborative.d.ts",
            "collaborative.js",
            "document.d.ts",
            "document.js",
            "icons.d.ts",
            "icons.js",
            "index.d.ts",
            "index.js",
            "style.css",
        ]);
    });

    it("rejects malformed package metadata", async () => {
        const fixture = await packageFixture({ name: "wrong-package" });

        await expect(inspectPackageContract(fixture.options)).rejects.toThrow(
            'Installed package name must be "egon-core"',
        );
    });

    it("rejects a package missing any emitted dist file", async () => {
        const fixture = await packageFixture();
        await rm(join(fixture.installedPackageRoot, "dist", "chunk.js"));

        await expect(inspectPackageContract(fixture.options)).rejects.toThrow(
            "missing emitted dist file: chunk.js",
        );
    });
});

describe("contract package reach", () => {
    it("accepts a contract package that only the collaborative and the document entry import", async () => {
        const distRoot = await distFixture({
            "index.js":
                'export * from "./shared.js";\nconst load = () => import("./lazy.js");',
            "lazy.js": 'import "./shared.js";',
            "shared.js": 'import { x } from "diagram-js";',
            "icons.js": "export const starterIcons = {};",
            "collaborative.js":
                'import { MergeConflictError } from "@miragon/modeler-api";\nimport "./shared.js";',
            "document.js": 'import "@miragon/modeler-api";',
        });

        await expect(
            inspectContractPackageReach(distRoot),
        ).resolves.toBeUndefined();
    });

    it("rejects a chunk that the main entry loads lazily and that imports the contract package", async () => {
        const distRoot = await distFixture({
            "index.js": 'const load = () => import("./lazy-a1.js");',
            "lazy-a1.js": 'export { x } from "@miragon/modeler-api";',
            "icons.js": "export const starterIcons = {};",
            "collaborative.js": 'import "@miragon/modeler-api";',
            "document.js": 'import "@miragon/modeler-api";',
        });

        await expect(inspectContractPackageReach(distRoot)).rejects.toThrow(
            "index.js reaches @miragon/modeler-api through lazy-a1.js",
        );
    });

    it("rejects a collaborative entry that bundles the contract package instead of importing it", async () => {
        const distRoot = await distFixture({
            "index.js": "export {};",
            "icons.js": "export const starterIcons = {};",
            "collaborative.js":
                "class MergeConflictError extends Error {}\nexport { MergeConflictError };",
            "document.js": 'import "@miragon/modeler-api";',
        });

        await expect(inspectContractPackageReach(distRoot)).rejects.toThrow(
            "collaborative.js does not import @miragon/modeler-api",
        );
    });

    it("rejects a document entry that bundles the contract package instead of importing it", async () => {
        const distRoot = await distFixture({
            "index.js": "export {};",
            "icons.js": "export const starterIcons = {};",
            "collaborative.js": 'import "@miragon/modeler-api";',
            "document.js": "export class MergeConflictError extends Error {}",
        });

        await expect(inspectContractPackageReach(distRoot)).rejects.toThrow(
            "document.js does not import @miragon/modeler-api",
        );
    });
});

describe("document entry reach", () => {
    it("accepts an entry whose chunks import nothing but the contract package", async () => {
        const distRoot = await distFixture({
            "document.js":
                'import { MergeConflictError } from "@miragon/modeler-api";\nimport { a } from "./shared.js";',
            "shared.js": "export const a = 1;",
        });

        await expect(
            inspectDocumentEntryReach(distRoot),
        ).resolves.toBeUndefined();
    });

    it.each([
        ["diagram-js/lib/command/CommandInterceptor"],
        ["preact"],
        ["@miragon/modeler-api/conformance"],
        ["./style.css"],
    ])("rejects an entry with a chunk that imports %s", async (specifier) => {
        const distRoot = await distFixture({
            "document.js": 'import { a } from "./shared.js";',
            "shared.js": `import ${JSON.stringify(specifier)};\nexport const a = 1;`,
            "style.css": "",
        });

        await expect(inspectDocumentEntryReach(distRoot)).rejects.toThrow(
            `document.js reaches ${specifier} through shared.js`,
        );
    });
});

async function distFixture(files) {
    const root = await mkdtemp(join(tmpdir(), "egon-core-reach-test-"));
    temporaryRoots.push(root);
    for (const [file, contents] of Object.entries(files)) {
        await writeFile(join(root, file), contents);
    }
    return root;
}

async function packageFixture(overrides = {}) {
    const root = await mkdtemp(join(tmpdir(), "egon-core-contract-test-"));
    temporaryRoots.push(root);
    const sourceDistRoot = join(root, "source-dist");
    const installedPackageRoot = join(root, "installed");
    const installedDistRoot = join(installedPackageRoot, "dist");
    await Promise.all([
        mkdir(sourceDistRoot, { recursive: true }),
        mkdir(installedDistRoot, { recursive: true }),
    ]);
    for (const [file, contents] of Object.entries({
        "index.js": "export {};",
        "index.d.ts": "export {};",
        "icons.js": "export const starterIcons = {};",
        "icons.d.ts": "export declare const starterIcons: {};",
        "collaborative.js":
            "export const createCollaborativeModeler = () => {};",
        "collaborative.d.ts":
            "export declare const createCollaborativeModeler: () => void;",
        "document.js": "export const mergeDomainStoryText = () => {};",
        "document.d.ts":
            "export declare const mergeDomainStoryText: () => void;",
        "style.css": ".editor {}",
        "chunk.js": "export const chunk = true;",
    })) {
        await writeFile(join(sourceDistRoot, file), contents);
        await cp(join(sourceDistRoot, file), join(installedDistRoot, file));
    }

    const sourceLicensePath = join(root, "source-LICENSE");
    await writeFile(sourceLicensePath, "GPL test license\n");
    await cp(sourceLicensePath, join(installedPackageRoot, "LICENSE"));
    const manifest = {
        ...EXPECTED_PACKAGE_CONTRACT,
        version: "0.1.0",
        ...overrides,
    };
    await writeFile(
        join(installedPackageRoot, "package.json"),
        `${JSON.stringify(manifest)}\n`,
    );

    return {
        installedPackageRoot,
        options: {
            installedPackageRoot,
            sourceDistRoot,
            expectedVersion: "0.1.0",
            sourceLicensePath,
        },
    };
}
