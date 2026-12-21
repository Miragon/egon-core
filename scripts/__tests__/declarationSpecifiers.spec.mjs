import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { withExplicitExtensions } from "../declarationSpecifiers.mjs";

const temporaryRoots = [];

afterEach(async () => {
    await Promise.all(
        temporaryRoots
            .splice(0)
            .map((root) => rm(root, { recursive: true, force: true })),
    );
});

/**
 * A source tree with the given files, and a function that rewrites a
 * declaration emitted to `dist/<path>` from it.
 */
async function sourceTree(files) {
    const root = await mkdtemp(join(tmpdir(), "egon-core-declarations-"));
    temporaryRoots.push(root);
    for (const file of files) {
        const path = join(root, "src", file);
        await mkdir(dirname(path), { recursive: true });
        await writeFile(path, "");
    }
    const outDir = join(root, "dist");
    const sourceRoot = join(root, "src");
    return {
        root,
        rewrite: (path, content) =>
            withExplicitExtensions(join(outDir, path), content, {
                outDir,
                sourceRoot,
            }),
    };
}

describe("explicit extensions in emitted declarations", () => {
    it("gives a specifier of a source file the .js extension", async () => {
        const { rewrite } = await sourceTree(["a/x.ts", "a/b.ts"]);

        expect(rewrite("a/x.d.ts", "export { B } from './b';\n")).toBe(
            "export { B } from './b.js';\n",
        );
    });

    it("points a specifier of a directory at its index.js", async () => {
        const { rewrite } = await sourceTree(["x.ts", "dir/index.ts"]);

        expect(rewrite("x.d.ts", 'export * from "./dir";\n')).toBe(
            'export * from "./dir/index.js";\n',
        );
    });

    it("rewrites the specifiers of import() type expressions", async () => {
        const { rewrite } = await sourceTree(["x.ts", "y.ts"]);

        expect(
            rewrite("x.d.ts", "export declare const y: import('./y').Y;\n"),
        ).toBe("export declare const y: import('./y.js').Y;\n");
    });

    it("rewrites export-from and side-effect imports", async () => {
        const { rewrite } = await sourceTree(["x.ts", "a.ts", "b.tsx"]);

        expect(
            rewrite(
                "x.d.ts",
                "import './a';\nexport type { B } from '../src/b';\n",
            ),
        ).toBe("import './a.js';\nexport type { B } from '../src/b.js';\n");
    });

    it("resolves a specifier of a copied declaration source", async () => {
        const { rewrite } = await sourceTree(["x.ts", "ambient.d.ts"]);

        expect(rewrite("x.d.ts", "import './ambient';\n")).toBe(
            "import './ambient.js';\n",
        );
    });

    it("leaves bare specifiers alone", async () => {
        const { rewrite } = await sourceTree(["x.ts"]);
        const content =
            "import type { Diagram } from 'diagram-js/lib/Diagram';\nexport * from '@miragon/modeler-api';\n";

        expect(rewrite("x.d.ts", content)).toBe(content);
    });

    it("leaves specifiers that already carry an extension alone", async () => {
        const { rewrite } = await sourceTree(["x.ts"]);
        const content = [
            "import './a.js';",
            "import './b.mjs';",
            "import './c.cjs';",
            "import './d.json';",
            "import './e.css';",
            "",
        ].join("\n");

        expect(rewrite("x.d.ts", content)).toBe(content);
    });

    it("ignores specifier-like text in comments and strings", async () => {
        const { rewrite } = await sourceTree(["x.ts"]);
        const content = [
            "/** Unlike `import { a } from './missing'`, this is no import. */",
            "// export * from './missing';",
            "export declare const text = \"from './missing'\";",
            "",
        ].join("\n");

        expect(rewrite("x.d.ts", content)).toBe(content);
    });

    it("refuses a specifier that names neither a file nor a directory", async () => {
        const { root, rewrite } = await sourceTree(["x.ts"]);

        expect(() => rewrite("x.d.ts", "export * from './missing';\n")).toThrow(
            `${join(root, "dist", "x.d.ts")}: cannot resolve declaration specifier "./missing".`,
        );
    });

    it("prefers the file over a same-named directory, as Bundler does", async () => {
        const { rewrite } = await sourceTree([
            "a/x.ts",
            "a/c.ts",
            "a/c/index.ts",
        ]);

        expect(rewrite("a/x.d.ts", "export * from './c';\n")).toBe(
            "export * from './c.js';\n",
        );
    });

    it('resolves "." and ".." to their index', async () => {
        const { rewrite } = await sourceTree([
            "index.ts",
            "a/index.ts",
            "a/x.ts",
        ]);

        expect(
            rewrite("a/x.d.ts", "import '.';\nimport '..';\nimport '../';\n"),
        ).toBe(
            "import './index.js';\nimport '../index.js';\nimport '../index.js';\n",
        );
    });

    it('reads "." as its directory even beside a same-named file', async () => {
        const { rewrite } = await sourceTree(["a.ts", "a/index.ts", "a/x.ts"]);

        expect(rewrite("a/x.d.ts", "import '.';\n")).toBe(
            "import './index.js';\n",
        );
    });

    it('reads a path ending in "/.." or "/." as a directory even beside a same-named file', async () => {
        const { rewrite } = await sourceTree([
            "a.ts",
            "a/index.ts",
            "a/b/c.ts",
            "a/b/c/index.ts",
            "a/b/c/x.ts",
        ]);

        expect(
            rewrite("a/b/c/x.d.ts", "import '../..';\nimport '../c/.';\n"),
        ).toBe("import '../../index.js';\nimport '../c/./index.js';\n");
    });

    it("leaves a file that is no declaration, such as a source map, untouched", async () => {
        const { rewrite } = await sourceTree(["a/x.ts", "a/b.ts"]);
        const map = '{"version":3,"sources":["./b"],"mappings":""}';

        expect(rewrite("a/x.d.ts.map", map)).toBe(map);
        expect(rewrite("a/x.js", "import './b';\n")).toBe("import './b';\n");
    });

    it("keeps every byte outside the rewritten specifiers", async () => {
        const { rewrite } = await sourceTree([
            "x.ts",
            "a.ts",
            "b/index.ts",
            "c.ts",
        ]);
        const content = [
            "/**",
            " * Spans lines; `./a` here is prose.",
            " */",
            "import { A } from './a';",
            "export * from './b';",
            "export declare function f(): import('./c').C<import(\"./a\").A>;",
            "export declare const g: A;",
            "",
        ].join("\n");

        expect(rewrite("x.d.ts", content)).toBe(
            [
                "/**",
                " * Spans lines; `./a` here is prose.",
                " */",
                "import { A } from './a.js';",
                "export * from './b/index.js';",
                "export declare function f(): import('./c.js').C<import(\"./a.js\").A>;",
                "export declare const g: A;",
                "",
            ].join("\n"),
        );
    });
});
