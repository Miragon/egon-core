import { existsSync, statSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";

import { extractCssAssetReferences } from "./package-contract.mjs";

/**
 * The build's check of `public/THIRD_PARTY_NOTICES.txt` (ADR REL-1). The
 * works the notices must name come from the build itself, so a new bundled
 * package, a version bump and a package that is gone each fail the build:
 *
 * - every package whose code is in a chunk, the bundler's own helpers
 *   included;
 * - every package a stylesheet of the build imports or takes an asset from;
 * - every work copied into the sources (`COPIED_WORKS`), which no build can
 *   find.
 */

export const NOTICES_PATH = "public/THIRD_PARTY_NOTICES.txt";

/**
 * Works copied into the sources by hand. `marker` is what the source says of
 * the copy, so a changed or removed copy cannot leave its entry behind.
 * diagram-js, whose code `BendpointHandles.ts` ports, is named through its
 * stylesheet and held to its license by architecture rule AH.
 */
export const COPIED_WORKS = Object.freeze([
    {
        name: "lucide-static",
        version: "1.59.0",
        license: "ISC",
        texts: [
            "Copyright (c) 2026 Lucide Icons and Contributors Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted",
            "Copyright (c) 2013-present Cole Bemis Permission is hereby granted, free of charge, to any person obtaining a copy",
        ],
        source: "src/styles.scss",
        marker: "lucide-static 1.59.0",
    },
]);

const STYLESHEET = /\.(?:css|scss|sass|less)$/;
const SECTION_RULE = /^-{72}$/m;

/** Fails the build with every problem of the notices at once. */
export async function checkThirdPartyNotices({ root, moduleIds, bundle }) {
    const works = [
        ...(await bundledWorks({ root, moduleIds, bundle })),
        ...(await copiedWorks(root)),
    ];
    const problems = noticeProblems(
        await readFile(join(root, NOTICES_PATH), "utf8"),
        works,
    );
    if (problems.length > 0) {
        throw new Error(
            `${NOTICES_PATH} does not match what the package contains (ADR REL-1):\n` +
                problems.map((problem) => `- ${problem}`).join("\n"),
        );
    }
}

/** The installed packages of which the build puts something into `dist`. */
export async function bundledWorks({ root, moduleIds, bundle }) {
    const directories = new Set();
    const add = (file) => {
        const directory = packageDirectoryOf(root, file);
        if (directory) directories.add(directory);
    };
    for (const output of Object.values(bundle)) {
        if (output.type === "chunk") {
            Object.entries(output.modules)
                .filter(([, { renderedLength }]) => renderedLength > 0)
                .forEach(([id]) => add(id));
        } else {
            (output.originalFileNames ?? []).forEach((file) =>
                add(resolve(root, file)),
            );
        }
    }
    const stylesheets = moduleIds.map(withoutQuery).filter(isStylesheet);
    (await filesOfStylesheets(root, stylesheets)).forEach(add);

    const works = await Promise.all([...directories].map(installedWork));
    return works.sort((a, b) => (a.name < b.name ? -1 : 1));
}

/** The copied works, once each source still says it holds the copy. */
export async function copiedWorks(root, works = COPIED_WORKS) {
    return Promise.all(
        works.map(async ({ source, marker, ...work }) => {
            if (
                !(await readFile(join(root, source), "utf8")).includes(marker)
            ) {
                throw new Error(
                    `${source} no longer names ${marker}; update COPIED_WORKS and ${NOTICES_PATH} together.`,
                );
            }
            return work;
        }),
    );
}

/**
 * Every way in which the notices differ from the works. A section follows a
 * line of 72 dashes and is headed `<name> <version> (<license>)`.
 */
export function noticeProblems(notices, works) {
    const sections = notices
        .replaceAll("\r\n", "\n")
        .split(SECTION_RULE)
        .slice(1)
        .map((section) => {
            const [heading, ...text] = section.trim().split("\n");
            return {
                heading,
                name: heading.split(" ")[0],
                text: oneLine(text.join("\n")),
            };
        });
    const problems = works.flatMap((work) => {
        const heading = `${work.name} ${work.version} (${work.license})`;
        const named = sections.filter(({ name }) => name === work.name);
        if (named.length === 0) return [`${heading} has no section`];
        if (named.length > 1) {
            return [`${work.name} has ${named.length} sections`];
        }
        const [section] = named;
        return [
            ...(section.heading === heading
                ? []
                : [
                      `the section "${section.heading}" must be headed "${heading}"`,
                  ]),
            ...(work.texts.every((text) => section.text.includes(oneLine(text)))
                ? []
                : [`the section of ${work.name} lacks its license text`]),
        ];
    });
    const stale = sections
        .filter(({ name }) => works.every((work) => work.name !== name))
        .map(({ heading }) => `nothing of "${heading}" is in the package`);
    return [...problems, ...stale];
}

function oneLine(text) {
    return text.replace(/\s+/g, " ").trim();
}

function withoutQuery(reference) {
    return reference.replace(/[?#].*$/, "");
}

function isStylesheet(file) {
    return STYLESHEET.test(file);
}

/** `undefined` for the repository's own files. */
function packageDirectoryOf(root, id) {
    // The bundler's own modules, such as `\0rolldown/runtime.js`.
    if (id.startsWith("\0")) {
        const [, name] = /^\0((?:@[^/]+\/)?[^/]+)\//.exec(id) ?? [];
        const directory = join(root, "node_modules", name ?? "");
        if (!name || !existsSync(join(directory, "package.json"))) {
            throw new Error(
                `The build contains the virtual module ${JSON.stringify(id)}, whose package is unknown.`,
            );
        }
        return directory;
    }
    const segments = withoutQuery(id).split(/[\\/]/);
    const at = segments.lastIndexOf("node_modules");
    if (at < 0) return undefined;
    const depth = segments[at + 1].startsWith("@") ? 3 : 2;
    return segments.slice(0, at + depth).join(sep);
}

async function installedWork(directory) {
    const { name, version, license } = JSON.parse(
        await readFile(join(directory, "package.json"), "utf8"),
    );
    const licenseFile = (await readdir(directory)).find((file) =>
        /^licen[cs]e(?:\.(?:md|txt))?$/i.test(file),
    );
    if (!licenseFile) throw new Error(`${name} ships no license file.`);
    const text = await readFile(join(directory, licenseFile), "utf8");
    return { name, version, license, texts: [text] };
}

/** The stylesheets and every file they import or refer to, transitively. */
async function filesOfStylesheets(root, stylesheets) {
    const files = new Set(stylesheets);
    // A set yields what is added while it is walked.
    for (const file of files) {
        if (!isStylesheet(file)) continue;
        for (const reference of referencesIn(await readFile(file, "utf8"))) {
            files.add(resolveReference(root, file, reference));
        }
    }
    return files;
}

function referencesIn(stylesheet) {
    const css = stylesheet.replace(/\/\*[\s\S]*?\*\//g, "");
    const imports = [
        ...css.matchAll(
            /(?:^|[;{}])\s*@(?:import|use|forward)\s+((?:"[^"]*"|'[^']*'|\s|,)+)/gm,
        ),
    ].flatMap(([, list]) =>
        [...list.matchAll(/["']([^"']+)["']/g)].map(([, file]) => file),
    );
    return [...imports, ...extractCssAssetReferences(css)].filter(
        (reference) => !/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(reference),
    );
}

/** An import the check cannot follow fails, or a package could slip past. */
function resolveReference(root, stylesheet, reference) {
    const path = withoutQuery(reference);
    const candidates = [resolve(dirname(stylesheet), path)];
    for (
        let directory = dirname(stylesheet);
        directory !== dirname(directory);
        directory = dirname(directory)
    ) {
        candidates.push(join(directory, "node_modules", path));
    }
    const file = candidates.find((candidate) =>
        statSync(candidate, { throwIfNoEntry: false })?.isFile(),
    );
    if (!file) {
        throw new Error(
            `${relative(root, stylesheet)} refers to ${JSON.stringify(reference)}, which the check of ${NOTICES_PATH} cannot find. Name the file with its path and extension.`,
        );
    }
    return file;
}
