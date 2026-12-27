import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
    bundledWorks,
    copiedWorks,
    noticeProblems,
} from "../third-party-notices.mjs";

const RULE = "-".repeat(72);

describe("what the third-party notices must name", () => {
    let root;

    beforeEach(async () => {
        root = await mkdtemp(join(tmpdir(), "egon-notices-"));
    });

    afterEach(async () => {
        await rm(root, { recursive: true, force: true });
    });

    async function write(path, text) {
        const file = join(root, path);
        await mkdir(dirname(file), { recursive: true });
        await writeFile(file, text);
        return file;
    }

    async function install(name, version, at = "node_modules") {
        await write(
            `${at}/${name}/package.json`,
            JSON.stringify({ name, version, license: "MIT" }),
        );
        await write(`${at}/${name}/LICENSE`, `${name} license\n`);
    }

    const chunk = (modules) => ({
        type: "chunk",
        modules: Object.fromEntries(
            Object.entries(modules).map(([id, renderedLength]) => [
                id,
                { renderedLength },
            ]),
        ),
    });

    const namesOf = async (build) =>
        (await bundledWorks({ root, moduleIds: [], bundle: {}, ...build })).map(
            ({ name, version }) => `${name} ${version}`,
        );

    it("names a package whose code is in a chunk, with version, license and license text", async () => {
        await install("@scope/picker", "5.9.0");
        const bundle = {
            "a.js": chunk({
                [join(root, "node_modules/@scope/picker/dist/index.mjs")]: 10,
                [join(root, "src/index.ts")]: 10,
            }),
        };

        await expect(
            bundledWorks({ root, moduleIds: [], bundle }),
        ).resolves.toEqual([
            {
                name: "@scope/picker",
                version: "5.9.0",
                license: "MIT",
                texts: ["@scope/picker license\n"],
            },
        ]);
    });

    it("leaves out a package of which nothing is left in the chunk", async () => {
        await install("shaken", "1.0.0");
        const id = join(root, "node_modules/shaken/index.js");

        await expect(
            namesOf({
                moduleIds: [id],
                bundle: { "a.js": chunk({ [id]: 0 }) },
            }),
        ).resolves.toEqual([]);
    });

    it("names the installed copy a nested package has", async () => {
        await install("color", "1.0.0");
        await install("color", "2.0.0", "node_modules/picker/node_modules");
        const id = "node_modules/picker/node_modules/color/index.js";

        await expect(
            namesOf({ bundle: { "a.js": chunk({ [join(root, id)]: 1 }) } }),
        ).resolves.toEqual(["color 2.0.0"]);
    });

    it("names the bundler, whose runtime helpers a chunk carries", async () => {
        await install("rolldown", "1.5.1");

        await expect(
            namesOf({
                bundle: { "a.js": chunk({ "\0rolldown/runtime.js": 1 }) },
            }),
        ).resolves.toEqual(["rolldown 1.5.1"]);
    });

    it("fails on a virtual module of no installed package", async () => {
        await expect(
            namesOf({ bundle: { "a.js": chunk({ "\0helper@1/x.js": 1 }) } }),
        ).rejects.toThrow(/helper@1/);
    });

    it("names the package an asset file comes from", async () => {
        await install("font", "1.0.0");
        const bundle = {
            "font.woff": {
                type: "asset",
                originalFileNames: ["node_modules/font/font.woff"],
            },
        };

        await expect(namesOf({ bundle })).resolves.toEqual(["font 1.0.0"]);
    });

    it("follows the imports and asset URLs of a stylesheet, also between packages", async () => {
        await install("base", "1.0.0");
        await install("theme", "2.0.0");
        await install("font", "3.0.0");
        await install("sass-kit", "4.0.0");
        await write("node_modules/theme/theme.css", ".theme {}");
        await write("node_modules/font/font.woff2", "");
        await write("node_modules/sass-kit/_mixins.scss", "");
        await write(
            "node_modules/base/base.css",
            '@import url("../theme/theme.css");\n@import "theme/theme.css";',
        );
        const style = await write(
            "src/styles.scss",
            [
                '@import "base/base.css";',
                '@use "sass-kit/_mixins.scss";',
                '/* @import "gone/gone.css"; */',
                "a { src: url(../node_modules/font/font.woff2?v=1#x); }",
                "b { mask: url('data:image/svg+xml;utf8,<svg fill=\"url(#a)\"/>'); }",
                "c { background: url(https://example.org/a.png); }",
            ].join("\n"),
        );

        await expect(namesOf({ moduleIds: [style] })).resolves.toEqual([
            "base 1.0.0",
            "font 3.0.0",
            "sass-kit 4.0.0",
            "theme 2.0.0",
        ]);
    });

    it("fails on a stylesheet import it cannot follow", async () => {
        const style = await write("src/styles.scss", '@import "nowhere";');

        await expect(namesOf({ moduleIds: [style] })).rejects.toThrow(
            /nowhere/,
        );
    });

    it("names a work copied into the sources while its source says so", async () => {
        const work = {
            name: "Icons",
            version: "1.59.0",
            license: "ISC",
            texts: ["(c) Icons"],
            source: "src/styles.scss",
            marker: "icons-static 1.59.0",
        };
        await write("src/styles.scss", "/* from icons-static 1.59.0 */");

        await expect(copiedWorks(root, [work])).resolves.toEqual([
            {
                name: "Icons",
                version: "1.59.0",
                license: "ISC",
                texts: ["(c) Icons"],
            },
        ]);

        await write("src/styles.scss", "/* from icons-static 1.60.0 */");
        await expect(copiedWorks(root, [work])).rejects.toThrow(
            /src\/styles\.scss.*icons-static 1\.59\.0/,
        );
    });
});

describe("the third-party notices", () => {
    const picker = {
        name: "picker",
        version: "5.9.0",
        license: "MIT",
        texts: ["MIT License\n\nCopyright (c) Vlad\n"],
    };
    const section = "picker 5.9.0 (MIT)\n\nMIT License\n\nCopyright (c) Vlad\n";
    const notices = (...sections) =>
        ["egon-core\n", ...sections].join(`\n${RULE}\n`);

    it("are complete when every work has its section", () => {
        expect(noticeProblems(notices(section), [picker])).toEqual([]);
    });

    it("read the same with other line ends and line breaks", () => {
        const reflowed = section
            .replace("Copyright (c) Vlad", "Copyright (c)\n  Vlad")
            .replaceAll("\n", "\r\n");

        expect(noticeProblems(notices(reflowed), [picker])).toEqual([]);
    });

    it.each([
        ["a missing work", notices(), "picker 5.9.0 (MIT) has no section"],
        [
            "another version",
            notices(section.replace("5.9.0", "5.8.1")),
            'the section "picker 5.8.1 (MIT)" must be headed "picker 5.9.0 (MIT)"',
        ],
        [
            "another license",
            notices(section.replace("(MIT)", "(ISC)")),
            'the section "picker 5.9.0 (ISC)" must be headed "picker 5.9.0 (MIT)"',
        ],
        [
            "a changed license text",
            notices(section.replace("Vlad", "Someone")),
            "the section of picker lacks its license text",
        ],
        [
            "a work no longer in the package",
            notices(section, "gone 1.0.0 (MIT)\n\ntext\n"),
            'nothing of "gone 1.0.0 (MIT)" is in the package',
        ],
        ["a section twice", notices(section, section), "picker has 2 sections"],
    ])("name %s", (_case, text, problem) => {
        expect(noticeProblems(text, [picker])).toEqual([problem]);
    });
});
