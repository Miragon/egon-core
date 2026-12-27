import { access, lstat, readFile, readdir } from "node:fs/promises";
import { join, relative } from "node:path";

/** Read asset URLs from emitted CSS, including quoted SVG data URLs. */
export function extractCssAssetReferences(stylesheet) {
    return Array.from(
        stylesheet.matchAll(
            /url\(\s*(?:"((?:\\[\s\S]|[^"\\])*)"|'((?:\\[\s\S]|[^'\\])*)'|((?:\\[\s\S]|[^)\\])*))\s*\)/gi,
        ),
        (match) => {
            const value = match[1] ?? match[2] ?? match[3].trim();
            return value.replace(
                /\\(?:([a-f\d]{1,6})(?:\r\n|[\t\n\f\r ])?|(\r\n|[\n\f\r])|([\s\S]))/gi,
                (_escape, hex, newline, character) => {
                    if (hex) {
                        const code = Number.parseInt(hex, 16);
                        return String.fromCodePoint(
                            code === 0 ||
                                code > 0x10ffff ||
                                (code >= 0xd800 && code <= 0xdfff)
                                ? 0xfffd
                                : code,
                        );
                    }
                    return newline ? "" : character;
                },
            );
        },
    );
}

export const EXPECTED_PACKAGE_CONTRACT = Object.freeze({
    name: "egon-core",
    license: "GPL-3.0-or-later",
    main: "./dist/index.js",
    module: "./dist/index.js",
    types: "./dist/index.d.ts",
    style: "./dist/style.css",
    exports: {
        ".": {
            types: "./dist/index.d.ts",
            import: "./dist/index.js",
        },
        "./icons": {
            types: "./dist/icons.d.ts",
            import: "./dist/icons.js",
        },
        "./collaborative": {
            types: "./dist/collaborative.d.ts",
            import: "./dist/collaborative.js",
        },
        "./document": {
            types: "./dist/document.d.ts",
            import: "./dist/document.js",
        },
        "./style.css": "./dist/style.css",
        "./package.json": "./package.json",
    },
});

export async function inspectPackageContract({
    installedPackageRoot,
    sourceDistRoot,
    expectedVersion,
    sourceLicensePath,
}) {
    const manifestPath = join(installedPackageRoot, "package.json");
    const manifest = JSON.parse(await readFile(manifestPath, "utf8"));

    for (const field of [
        "name",
        "license",
        "main",
        "module",
        "types",
        "style",
    ]) {
        const expected =
            field === "name"
                ? EXPECTED_PACKAGE_CONTRACT.name
                : field === "license"
                  ? EXPECTED_PACKAGE_CONTRACT.license
                  : EXPECTED_PACKAGE_CONTRACT[field];
        if (manifest[field] !== expected) {
            throw new Error(
                `Installed package ${field} must be ${JSON.stringify(expected)} (received ${JSON.stringify(manifest[field])}).`,
            );
        }
    }

    if (manifest.version !== expectedVersion) {
        throw new Error(
            `Installed package version ${manifest.version} does not match source version ${expectedVersion}.`,
        );
    }
    if (!isStableSemver(manifest.version)) {
        throw new Error(
            `Installed package version is not a stable semantic version: ${manifest.version}.`,
        );
    }
    if (
        JSON.stringify(manifest.exports) !==
        JSON.stringify(EXPECTED_PACKAGE_CONTRACT.exports)
    ) {
        throw new Error(
            "Installed package exports do not match the public contract.",
        );
    }

    for (const target of exportTargets(manifest)) {
        if (!target.startsWith("./")) {
            throw new Error(
                `Package export target is not relative: ${target}.`,
            );
        }
        await access(join(installedPackageRoot, target));
    }

    const installedLicensePath = join(installedPackageRoot, "LICENSE");
    const [sourceLicense, installedLicense] = await Promise.all([
        readFile(sourceLicensePath),
        readFile(installedLicensePath),
    ]);
    if (!sourceLicense.equals(installedLicense)) {
        throw new Error(
            "Installed LICENSE does not match the repository license.",
        );
    }

    const emittedFiles = await listFiles(sourceDistRoot);
    if (emittedFiles.length === 0) {
        throw new Error(
            "Source dist is empty; there are no emitted files to validate.",
        );
    }
    for (const emittedFile of emittedFiles) {
        const sourcePath = join(sourceDistRoot, emittedFile);
        const installedPath = join(installedPackageRoot, "dist", emittedFile);
        let installedContents;
        try {
            installedContents = await readFile(installedPath);
        } catch (error) {
            if (error?.code === "ENOENT") {
                throw new Error(
                    `Installed package is missing emitted dist file: ${emittedFile}.`,
                    { cause: error },
                );
            }
            throw error;
        }
        const sourceContents = await readFile(sourcePath);
        if (!sourceContents.equals(installedContents)) {
            throw new Error(
                `Installed dist file differs from the emitted file: ${emittedFile}.`,
            );
        }
    }

    return { manifest, emittedFiles };
}

const CONTRACT_PACKAGE = "@miragon/modeler-api";

/** The specifiers an emitted file imports, statically and dynamically. */
async function importsOf(distRoot, file) {
    return Array.from(
        (await readFile(join(distRoot, file), "utf8")).matchAll(
            /\b(?:from|import)\s*\(?\s*["']([^"']+)["']/g,
        ),
        (match) => match[1],
    );
}

/** The emitted files an entry loads, dynamically imported ones included. */
async function reachedFiles(distRoot, entry) {
    const files = [];
    const pending = [entry];
    while (pending.length > 0) {
        const file = pending.pop();
        if (files.includes(file)) continue;
        files.push(file);
        for (const specifier of await importsOf(distRoot, file)) {
            if (isEmittedModule(specifier)) pending.push(specifier.slice(2));
        }
    }
    return files;
}

function isEmittedModule(specifier) {
    return specifier.startsWith("./") && specifier.endsWith(".js");
}

/**
 * Only the collaborative and the document entry may import the contract
 * package, and they import it rather than bundling it (ADRs API-4, REL-1).
 * Follows static and dynamic imports between the emitted chunks, so a lazily
 * loaded chunk of the main entry counts too.
 */
export async function inspectContractPackageReach(distRoot) {
    const importsContractPackage = async (file) =>
        (await importsOf(distRoot, file)).some(
            (specifier) =>
                specifier === CONTRACT_PACKAGE ||
                specifier.startsWith(`${CONTRACT_PACKAGE}/`),
        );

    for (const entry of ["index.js", "icons.js"]) {
        for (const file of await reachedFiles(distRoot, entry)) {
            if (await importsContractPackage(file)) {
                throw new Error(
                    `${entry} reaches ${CONTRACT_PACKAGE} through ${file}.`,
                );
            }
        }
    }
    for (const entry of ["collaborative.js", "document.js"]) {
        let importsIt = false;
        for (const file of await reachedFiles(distRoot, entry)) {
            importsIt ||= await importsContractPackage(file);
        }
        if (!importsIt) {
            throw new Error(
                `${entry} does not import ${CONTRACT_PACKAGE}; it must stay an external dependency.`,
            );
        }
    }
}

/**
 * The document entry loads in plain Node, so its chunks import nothing but
 * each other and the contract package (ADRs API-1, REL-1): the bundler may
 * share a chunk between entries, and one that also holds editor code would
 * bring diagram-js along.
 */
export async function inspectDocumentEntryReach(distRoot) {
    const entry = "document.js";
    for (const file of await reachedFiles(distRoot, entry)) {
        for (const specifier of await importsOf(distRoot, file)) {
            if (isEmittedModule(specifier) || specifier === CONTRACT_PACKAGE) {
                continue;
            }
            throw new Error(`${entry} reaches ${specifier} through ${file}.`);
        }
    }
}

function exportTargets(manifest) {
    return [
        manifest.main,
        manifest.module,
        manifest.types,
        manifest.style,
        manifest.exports["."].types,
        manifest.exports["."].import,
        manifest.exports["./icons"].types,
        manifest.exports["./icons"].import,
        manifest.exports["./collaborative"].types,
        manifest.exports["./collaborative"].import,
        manifest.exports["./document"].types,
        manifest.exports["./document"].import,
        manifest.exports["./style.css"],
        manifest.exports["./package.json"],
    ];
}

async function listFiles(root) {
    const files = [];
    await visit(root);
    return files.sort();

    async function visit(directory) {
        for (const entry of await readdir(directory, { withFileTypes: true })) {
            const absolute = join(directory, entry.name);
            if (entry.isDirectory()) {
                await visit(absolute);
            } else {
                const metadata = await lstat(absolute);
                if (!metadata.isFile()) {
                    throw new Error(
                        `Emitted dist entry is not a regular file: ${relative(root, absolute)}.`,
                    );
                }
                files.push(relative(root, absolute));
            }
        }
    }
}

function isStableSemver(version) {
    return /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/.test(version);
}
