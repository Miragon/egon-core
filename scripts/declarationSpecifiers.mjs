import { existsSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import ts from "typescript";

const SOURCE_EXTENSIONS = [".ts", ".tsx", ".d.ts"];
const RELATIVE_SPECIFIER = /^\.\.?(?:\/|$)/;
const EXPLICIT_EXTENSION = /\.(?:[cm]?js|json|css)$/;
// Bundler resolution reads these as directories only, never as files: a
// trailing slash, and a last segment of "." or "..".
const DIRECTORY_SPECIFIER = /(?:^|\/)\.\.?$|\/$/;

/**
 * Gives every relative specifier of an emitted declaration file the explicit
 * `.js` path that Node16 and NodeNext resolution need, because the package is
 * an ES module and the sources are written for Bundler resolution (ADR
 * ENG-1). A directory becomes its `/index.js`. The specifier resolves against
 * the source the declaration was emitted from, so the build fails on one that
 * names nothing instead of shipping it. Any other file, such as a declaration
 * map, is returned unchanged, since a rewrite would shift its columns.
 */
export function withExplicitExtensions(
    declarationPath,
    content,
    { outDir, sourceRoot },
) {
    if (!declarationPath.endsWith(".d.ts")) return content;
    const sourceDirectory = join(
        sourceRoot,
        relative(outDir, dirname(declarationPath)),
    );
    const specifiers = ts
        .preProcessFile(content, true, true)
        .importedFiles.toSorted((a, b) => a.pos - b.pos);

    let result = "";
    let cursor = 0;
    for (const { fileName, pos } of specifiers) {
        // `pos` is the opening quote.
        const start = pos + 1;
        const end = start + fileName.length;
        // The splice below copies the text between specifiers, so one out of
        // place would silently drop or repeat declaration text.
        if (start < cursor || content.slice(start, end) !== fileName) {
            throw new Error(
                `${declarationPath}: unexpected position of declaration specifier "${fileName}".`,
            );
        }
        if (
            !RELATIVE_SPECIFIER.test(fileName) ||
            EXPLICIT_EXTENSION.test(fileName)
        ) {
            continue;
        }
        result +=
            content.slice(cursor, start) +
            explicitSpecifier(declarationPath, sourceDirectory, fileName);
        cursor = end;
    }
    return result + content.slice(cursor);
}

function explicitSpecifier(declarationPath, sourceDirectory, specifier) {
    const target = resolve(sourceDirectory, specifier);
    if (!DIRECTORY_SPECIFIER.test(specifier) && hasSource(target)) {
        return `${specifier}.js`;
    }
    if (hasSource(join(target, "index"))) {
        return `${specifier.replace(/\/$/, "")}/index.js`;
    }
    throw new Error(
        `${declarationPath}: cannot resolve declaration specifier "${specifier}".`,
    );
}

function hasSource(basePath) {
    return SOURCE_EXTENSIONS.some((extension) =>
        existsSync(basePath + extension),
    );
}
