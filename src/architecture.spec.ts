import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { extractGraph, projectFiles } from "archunit";
import { html } from "diagram-js/lib/ui";
import ts from "typescript";

/**
 * Executable layout rules (ADRs ARC-1 to ARC-5, API-1). They are regression
 * locks: fix the code, never relax a rule. archunit's graph covers internal
 * imports; raw-source scans cover what it drops under this tsconfig, namely
 * package imports and dynamic `import()`.
 */
// Vitest injects __dirname even though this file is ESM.
const REPO_ROOT = resolve(__dirname, "..");
const TSCONFIG = resolve(REPO_ROOT, "tsconfig.lib.json");

type Edge = Awaited<ReturnType<typeof extractGraph>>[number];

/**
 * Each pattern needs its keyword next to a quoted specifier, so prose in
 * comments doesn't match. A commented-out import still does: nothing strips
 * comments.
 */
const SPECIFIER_PATTERNS: readonly RegExp[] = [
    /\bfrom\s*["']([^"']+)["']/g, // import … from "x";  export … from "x"
    /\bimport\s+["']([^"']+)["']/g, // import "x";  (side-effect)
    /\bimport\s*\(\s*["']([^"']+)["']/g, // import("x")  (dynamic)
    /\brequire\s*\(\s*["']([^"']+)["']/g, // require("x")
];

function importedModules(content: string): string[] {
    return SPECIFIER_PATTERNS.flatMap((pattern) =>
        [...content.matchAll(pattern)].map((match) => match[1]),
    );
}

/** Non-test `.ts`/`.tsx` files under `src/`, as repo-relative POSIX paths. */
function listSourceFiles(): string[] {
    const srcRoot = resolve(REPO_ROOT, "src");
    const files: string[] = [];
    const walk = (absoluteDir: string): void => {
        for (const entry of readdirSync(absoluteDir)) {
            const absolutePath = join(absoluteDir, entry);
            if (statSync(absolutePath).isDirectory()) {
                if (entry !== "__tests__") {
                    walk(absolutePath);
                }
            } else if (
                /\.tsx?$/.test(entry) &&
                !/\.(spec|test)\.tsx?$/.test(entry)
            ) {
                files.push(
                    `src/${absolutePath
                        .slice(srcRoot.length + 1)
                        .split("\\")
                        .join("/")}`,
                );
            }
        }
    };
    walk(srcRoot);
    return files;
}

const SKIPPED_DIRECTORIES = new Set(["node_modules", "dist", "coverage"]);

/** Repo-relative paths under `roots` whose file name matches, tests included. */
function listFilesUnder(roots: readonly string[], fileName: RegExp): string[] {
    const files: string[] = [];
    const walk = (repoRelativeDir: string): void => {
        for (const entry of readdirSync(resolve(REPO_ROOT, repoRelativeDir))) {
            const repoRelativePath = `${repoRelativeDir}/${entry}`;
            if (statSync(resolve(REPO_ROOT, repoRelativePath)).isDirectory()) {
                if (!SKIPPED_DIRECTORIES.has(entry)) {
                    walk(repoRelativePath);
                }
            } else if (fileName.test(entry)) {
                files.push(repoRelativePath);
            }
        }
    };
    roots.forEach(walk);
    return files;
}

function listCommentScanFiles(): string[] {
    return [
        "eslint.config.mjs",
        "playwright.config.ts",
        "vite.config.mts",
        ...listFilesUnder(
            [".claude/hooks", "src", "demo", "scripts"],
            /\.(tsx?|mts|mjs)$/,
        ),
    ];
}

/** `CHANGELOG.md` is exempt: Release Please writes its PR links. */
function listDocumentationFiles(): string[] {
    return [
        "AGENTS.md",
        "GLOSSARY.md",
        "README.md",
        ...listFilesUnder(
            [".agents", ".claude/rules", ".github", "docs", "src"],
            /\.md$/,
        ),
    ];
}

interface SourceComment {
    readonly line: number;
    readonly text: string;
}

/**
 * Parsed rather than matched by regex, so `//` inside a string or a colour
 * literal in code is never mistaken for a comment.
 */
function commentsIn(repoRelativePath: string): SourceComment[] {
    const content = readSource(repoRelativePath);
    const sourceFile = ts.createSourceFile(
        repoRelativePath,
        content,
        ts.ScriptTarget.Latest,
        true,
    );
    const commentsByStart = new Map<number, SourceComment>();
    const collect = (ranges: readonly ts.CommentRange[] | undefined): void => {
        for (const range of ranges ?? []) {
            commentsByStart.set(range.pos, {
                line:
                    sourceFile.getLineAndCharacterOfPosition(range.pos).line +
                    1,
                text: content.slice(range.pos, range.end),
            });
        }
    };
    const visit = (node: ts.Node): void => {
        collect(ts.getLeadingCommentRanges(content, node.pos));
        collect(ts.getTrailingCommentRanges(content, node.end));
        node.getChildren(sourceFile).forEach(visit);
    };
    visit(sourceFile);
    return [...commentsByStart.values()];
}

/**
 * The names an entry re-exports as types only, parsed so that comments
 * between the specifiers and the `type` modifier are read as TypeScript does.
 */
function typeOnlyExports(repoRelativePath: string): string[] {
    const sourceFile = ts.createSourceFile(
        repoRelativePath,
        readSource(repoRelativePath),
        ts.ScriptTarget.Latest,
        true,
    );
    return sourceFile.statements
        .filter(ts.isExportDeclaration)
        .flatMap((declaration) => {
            const clause = declaration.exportClause;
            if (!clause || !ts.isNamedExports(clause)) return [];
            return clause.elements
                .filter(
                    (element) => declaration.isTypeOnly || element.isTypeOnly,
                )
                .map((element) => element.name.text);
        });
}

/**
 * The specifiers of `export *` and `export * as`, whose names no list of
 * named exports can see.
 */
function starExports(repoRelativePath: string): string[] {
    const sourceFile = ts.createSourceFile(
        repoRelativePath,
        readSource(repoRelativePath),
        ts.ScriptTarget.Latest,
        true,
    );
    return sourceFile.statements
        .filter(ts.isExportDeclaration)
        .filter(
            (declaration) =>
                !declaration.exportClause ||
                !ts.isNamedExports(declaration.exportClause),
        )
        .map((declaration) => declaration.getText(sourceFile));
}

function readSource(repoRelativePath: string): string {
    return readFileSync(resolve(REPO_ROOT, repoRelativePath), "utf8");
}

function isDomainFile(repoRelativePath: string): boolean {
    return repoRelativePath.includes("/domain/");
}

function isServiceFile(repoRelativePath: string): boolean {
    return /^src\/[^/]+\/service\//.test(repoRelativePath);
}

function featureOf(repoRelativePath: string): string {
    return repoRelativePath.split("/")[1] ?? "";
}

/**
 * Strips a trailing `/index` so both barrel spellings compare equal. Package
 * specifiers return `null`: rules C and D cover them, not the boundary scans.
 */
function resolveSpecifier(fromFile: string, specifier: string): string | null {
    if (!specifier.startsWith(".")) {
        return null;
    }
    const fromDir = fromFile.split("/").slice(0, -1);
    const segments = [...fromDir, ...specifier.split("/")];
    const resolved: string[] = [];
    for (const segment of segments) {
        if (segment === "" || segment === ".") {
            continue;
        }
        if (segment === "..") {
            resolved.pop();
        } else {
            resolved.push(segment);
        }
    }
    return resolved.join("/").replace(/\/index$/, "");
}

/** Composition roots: the only service files that may wire adapters. */
const COMPOSITION_ROOT_ALLOWLIST: readonly string[] = [
    "src/modeler/service/EgonClient.ts", // dynamic import() of the diagram-js adapters
    "src/iconSet/service/index.ts", // wires IconCssInjector (IconStyleSheetPort)
    "src/story/service/importModule.ts", // wires VersionBoxBanner (VersionBannerPort)
];

/** Origins for rule F. `src/index.ts`, `types` and `assets` are not origins. */
const FEATURE_ROOTS: readonly string[] = [
    "modeler",
    "story",
    "iconSet",
    "labelDictionary",
    "shared",
];

/** Rules G1–G3. Changing the public API means editing these and ADR API-1. */
const FROZEN_INDEX_SPECIFIERS: readonly string[] = [
    "./iconSet/domain/IconTypes",
    "./labelDictionary/domain/LabelDictionary",
    "./modeler/domain/export/VisualExport",
    "./modeler/domain/model/TextRendererConfig",
    "./modeler/domain/model/Viewport",
    "./modeler/domain/ports/IconPort",
    "./modeler/domain/ports/ModelerPort",
    "./modeler/service/ColorPickerProvider",
    "./modeler/service/EgonClient",
    "./modeler/service/EgonClientConfig",
    "./story/domain/DomainStoryDocument",
    "./story/domain/iconSet",
    "./story/domain/replay",
    "./story/domain/scope",
];

const FROZEN_INDEX_RUNTIME_EXPORTS: readonly string[] = [
    "DomainPurity",
    "EgonClient",
    "Granularity_Goal",
    "Granularity_Grain",
    "PointInTime",
];

/**
 * Rule G3. Every type name the main entry re-exports. Adding one, even on a
 * frozen specifier, is a widening; the color-picker bridge stays off this
 * list because it is internal (ADR API-1).
 */
const FROZEN_INDEX_TYPE_EXPORTS: readonly string[] = [
    "ColorPickerAnchor",
    "ColorPickerHandle",
    "ColorPickerProvider",
    "ColorPickerRequest",
    "DomainStoryContent",
    "DomainStoryDocument",
    "DomainStoryElement",
    "DomainStoryTextRendererConfig",
    "DomainStoryTextRendererStyle",
    "EgonClientConfig",
    "EgonClientPorts",
    "EgonEventMap",
    "EgonEventName",
    "IconCategory",
    "IconConfiguration",
    "IconMap",
    "IconNamesByCategory",
    "IconPort",
    "IconSet",
    "IconSetData",
    "IconSetExportConfiguration",
    "ImportRepairData",
    "LabelCategory",
    "LabelDictionary",
    "LabelDictionaryPort",
    "LabelEntry",
    "LabelRename",
    "LabelRenameBatch",
    "ModelerPort",
    "PngExportOptions",
    "PngExportResult",
    "ReplayPort",
    "ReplayStartOptions",
    "ReplayState",
    "Scope",
    "StoryDocumentPort",
    "SvgExportOptions",
    "SvgExportResult",
    "ViewportData",
    "ViewportPort",
    "VisualExportOptions",
    "VisualExportPort",
    "WorkObjectLabelEntry",
];

/** The deliberately narrow, data-only secondary entry (ADRs API-1, ICO-5). */
const FROZEN_ICONS_SPECIFIERS: readonly string[] = [
    "./iconSet/domain/starterIcons",
];

const FROZEN_ICONS_RUNTIME_EXPORTS: readonly string[] = ["starterIcons"];

/**
 * The collaborative-modeler facade's entry (ADRs API-1, API-4). The factory
 * lives in infrastructure, so this entry may name it; the main entry may not.
 */
const FROZEN_COLLABORATIVE_SPECIFIERS: readonly string[] = [
    "./modeler/infrastructure/collaborative/createCollaborativeModeler",
    "./modeler/infrastructure/collaborative/mergeDomainStoryText",
    "./modeler/service/CollaborativeExtensions",
];

const FROZEN_COLLABORATIVE_RUNTIME_EXPORTS: readonly string[] = [
    "DOMAIN_STORY_NOTATION",
    "createCollaborativeModeler",
    "createCollaborativeViewer",
    "mergeDomainStoryText",
];

const FROZEN_COLLABORATIVE_TYPE_EXPORTS: readonly string[] = [
    "CollaborativeClientOptions",
    "CollaborativeClientWithExtensions",
    "CollaborativeExtensions",
];

/** The entry for hosts without a canvas (ADRs API-1, REL-1). */
const DOCUMENT_ENTRY = "src/document.ts";

const FROZEN_DOCUMENT_SPECIFIERS: readonly string[] = [
    "./iconSet/domain/IconTypes",
    "./modeler/infrastructure/collaborative/mergeDomainStoryText",
    "./story/domain/newStoryDocumentText",
    "./story/domain/storyDocumentCheck",
    "./story/domain/storyDocumentRefusal",
];

const FROZEN_DOCUMENT_RUNTIME_EXPORTS: readonly string[] = [
    "StoryDocumentRefusal",
    "checkStoryDocumentText",
    "mergeDomainStoryText",
    "newStoryDocumentText",
];

const FROZEN_DOCUMENT_TYPE_EXPORTS: readonly string[] = [
    "IconSetData",
    "StoryDocumentPath",
    "StoryDocumentPathStep",
    "StoryDocumentRefusalReason",
];

/**
 * The contract package that only the collaborative and the document entry may
 * reach (ADR API-4).
 */
const CONTRACT_PACKAGE = "@miragon/modeler-api";

/**
 * Source files an entry reaches through relative imports, `import type` and
 * dynamic `import()` included: archunit's graph has no edge for a dynamic
 * `import()`, which is how `EgonClient` loads its adapters.
 */
function reachableSourceFiles(entry: string): Set<string> {
    const reachable = new Set<string>();
    const pending = [entry];
    while (pending.length > 0) {
        const file = pending.pop() as string;
        if (reachable.has(file)) continue;
        reachable.add(file);
        for (const specifier of importedModules(readSource(file))) {
            const target = resolveSpecifier(file, specifier);
            if (target === null) continue;
            const targetFile = [
                `${target}.ts`,
                `${target}.tsx`,
                `${target}/index.ts`,
            ].find((candidate) => {
                try {
                    return statSync(resolve(REPO_ROOT, candidate)).isFile();
                } catch {
                    return false;
                }
            });
            if (targetFile) pending.push(targetFile);
        }
    }
    return reachable;
}

function importsContractPackage(file: string): boolean {
    return importedModules(readSource(file)).some(
        (specifier) =>
            specifier === CONTRACT_PACKAGE ||
            specifier.startsWith(`${CONTRACT_PACKAGE}/`),
    );
}

/**
 * The only file outside the domain layers that the document entry reaches:
 * it throws the contract package's error, which no domain file may import.
 */
const DOCUMENT_ENTRY_ADAPTER =
    "src/modeler/infrastructure/collaborative/mergeDomainStoryText.ts";

/**
 * Rule G. The imports of `file` that would load more into a host without a
 * canvas than domain files and the contract package: another package, a
 * stylesheet or another asset, or a file of an outer layer.
 */
function importsBeyondTheDocumentEntry(file: string, source: string): string[] {
    return importedModules(source)
        .filter((specifier) => {
            const target = resolveSpecifier(file, specifier);
            if (target === null) return specifier !== CONTRACT_PACKAGE;
            if (/\.(?:css|scss|svg|json|egn)$|\?/.test(target)) return true;
            return (
                !isDomainFile(target) &&
                `${target}.ts` !== DOCUMENT_ENTRY_ADAPTER
            );
        })
        .map((specifier) => `${file} → ${specifier}`);
}

/**
 * Rule G. The compiler's options for a host with nothing but the language: no
 * DOM library and no ambient types, so every name of the page is unknown.
 */
const WITHOUT_A_PAGE: ts.CompilerOptions = {
    lib: ["lib.es2021.d.ts"],
    types: [],
};

/**
 * Rule G. What the scanned files name that the language alone does not have,
 * such as `document`, `HTMLElement` or a timer.
 */
function namesOfAPage(
    program: ts.Program,
    isScanned: (fileName: string) => boolean,
): string[] {
    return program
        .getSourceFiles()
        .filter((sourceFile) => isScanned(sourceFile.fileName))
        .flatMap((sourceFile) =>
            program.getSemanticDiagnostics(sourceFile).map((diagnostic) => {
                const { line } = sourceFile.getLineAndCharacterOfPosition(
                    diagnostic.start ?? 0,
                );
                const name = sourceFile.text.slice(
                    diagnostic.start ?? 0,
                    (diagnostic.start ?? 0) + (diagnostic.length ?? 0),
                );
                return `${line + 1} → ${name}`;
            }),
        );
}

/**
 * Anchored at column 0 because class members are indented. Non-empty literal
 * config and `export const` arrow functions deliberately don't match.
 */
const MODULE_STATE_PATTERNS: readonly RegExp[] = [
    /^(?:export\s+)?(?:let|var)\s/, // reassignable binding
    /^(?:export\s+)?const\s+[\w$]+(?:\s*:[^=]+)?\s*=\s*new\s/, // stateful instance
    /^(?:export\s+)?const\s+[\w$]+(?:\s*:[^=]+)?\s*=\s*\[\s*\]/, // empty-array accumulator
];

/** Empty by design: any entry is a reviewed exception to rule H. */
const MODULE_STATE_ALLOWLIST: readonly string[] = [];

/**
 * A frozen baseline, not an endorsement: ADR ARC-3 requires it to shrink as
 * policy leaves adapters, and forbids new entries.
 */
const INFRASTRUCTURE_PREDICATE_IMPORT_ALLOWLIST: readonly string[] = [
    "src/modeler/infrastructure/context-pad/DomainStoryContextPadProvider.ts",
    "src/modeler/infrastructure/labeling/DomainStoryLabelEditingPreview.ts",
    "src/modeler/infrastructure/labeling/DomainStoryLabelEditingProvider.ts",
    "src/modeler/infrastructure/renderer/DomainStoryRenderer.ts",
    "src/modeler/infrastructure/replace/DomainStoryReplaceMenuProvider.ts",
    "src/modeler/infrastructure/rules/DomainStoryRules.ts",
];

/**
 * Rule I write shapes:
 * 1. An assignment through `businessObject`/`semantic`.
 * 2. `assign(` whose first argument is not a literal: min-dash mutates it.
 *    The `\s*` sits inside the lookaheads: before them, the engine backtracks
 *    off the spaces and every call matches. `(?!\s*$)` leaves a
 *    Prettier-wrapped `assign(` to the joined-line check in rule I.
 */
const RENDERER_WRITE_PATTERNS: readonly RegExp[] = [
    /\b(?:businessObject|semantic)(?:\.\w+|\[[^\]]*\])+\s*(?:\+|-|\*|\/|\?\?|\|\||&&)?=(?!=)/,
    /\bassign\((?!\s*[{[])(?!\s*$)/,
];

/** Matches `renderer/` folders but not `text-renderer/`. */
function isRendererFile(repoRelativePath: string): boolean {
    return /(^|\/)renderer\//.test(repoRelativePath);
}

function infrastructurePredicateImporters(): string[] {
    const predicateModule = "src/story/domain/elementPredicates";
    return listSourceFiles()
        .filter((file) => file.includes("/infrastructure/"))
        .filter((file) =>
            importedModules(readSource(file)).some(
                (specifier) =>
                    resolveSpecifier(file, specifier) === predicateModule,
            ),
        )
        .sort();
}

/**
 * Rules N–R are semantic ratchets (ADR ARC-9): each freezes the offenders
 * of its day, file by file with the number of sites, and may only shrink.
 * Line-free, so an unrelated edit to a listed file breaks nothing.
 */
type FrozenSites = Readonly<Record<string, number>>;

function tally(entries: readonly string[]): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const entry of entries) {
        counts[entry] = (counts[entry] ?? 0) + 1;
    }
    return counts;
}

function sitesPerFile(
    files: readonly string[],
    sitesIn: (source: string) => number,
): Record<string, number> {
    return Object.fromEntries(
        files
            .map((file) => [file, sitesIn(readSource(file))] as const)
            .filter(([, sites]) => sites > 0),
    );
}

/** An unlisted file counts as frozen at zero sites. */
function grownOffenders(
    found: Readonly<Record<string, number>>,
    frozen: FrozenSites,
): string[] {
    return Object.entries(found)
        .filter(([file, sites]) => sites > (frozen[file] ?? 0))
        .map(
            ([file, sites]) =>
                `${file}: ${sites} (frozen at ${frozen[file] ?? 0})`,
        )
        .sort();
}

function shrunkOffenders(
    found: Readonly<Record<string, number>>,
    frozen: FrozenSites,
): string[] {
    return Object.entries(frozen)
        .filter(([file, sites]) => (found[file] ?? 0) < sites)
        .map(
            ([file, sites]) =>
                `${file}: ${found[file] ?? 0} (frozen at ${sites})`,
        )
        .sort();
}

/** Rule N. Parsed, so `any` in a comment, a string or a name never counts. */
function anyTypeSites(source: string): number {
    const sourceFile = ts.createSourceFile(
        "scanned.ts",
        source,
        ts.ScriptTarget.Latest,
        true,
    );
    let sites = 0;
    const visit = (node: ts.Node): void => {
        if (node.kind === ts.SyntaxKind.AnyKeyword) {
            sites += 1;
        }
        ts.forEachChild(node, visit);
    };
    visit(sourceFile);
    return sites;
}

/** Rule O. The file that declares the enum of element types. */
const ELEMENT_TYPE_ENUM_FILE = "src/story/domain/elementTypes.ts";

function declaredEnumName(source: string): string {
    const name = /export enum (\w+)/.exec(source)?.[1];
    if (name === undefined) {
        throw new Error("the source declares no exported enum");
    }
    return name;
}

/**
 * Rule O. Read from its declaring file rather than written into the
 * patterns, so renaming the enum cannot silently disarm them.
 */
const ELEMENT_TYPE_ENUM = declaredEnumName(readSource(ELEMENT_TYPE_ENUM_FILE));

/**
 * Rule O. Raw scans of the forms in which element types are built and taken
 * apart by hand, so an alias slips past. A template that starts with the
 * element type composes one; a regular expression that names the prefix or
 * a `:`-led element type takes one apart; a call of `is()` that is not a
 * method or its declaration compares a whole type. The words after `:` are
 * the prefixes of the file format, not the enum's member names.
 */
function handBuiltElementTypePatterns(enumName: string): readonly RegExp[] {
    const member = `${enumName}\\.\\w+`;
    return [
        new RegExp(`\`\\$\\{\\s*(?:${member}|elementType)\\s*\\}`, "g"),
        /`domainStory:[^`]*\$\{/g,
        new RegExp(`${member}\\s*\\+(?![+=])|(?<!\\+)\\+\\s*${member}`, "g"),
        /["']domainStory:[^"'\n]*["']\s*\+(?![+=])/g,
        new RegExp(
            `\\.(?:startsWith|endsWith|replace|replaceAll|split|indexOf|lastIndexOf|includes|match|matchAll|search)\\(\\s*(?:${member}|\\/[^/\\n]*?(?:domainStory:|:(?:activity|connection|actor|workObject|group|textAnnotation)\\b)|["'\`]domainStory:)`,
            "g",
        ),
        /\/[^/\n]*?(?:domainStory:|:(?:activity|connection|actor|workObject|group|textAnnotation)\b)[^/\n]*\/[a-z]*\s*\.\s*(?:test|exec)\(/g,
        new RegExp(
            `(?:${member}|["'\`]domainStory:[^"'\`\\n]*["'\`])\\.length\\b`,
            "g",
        ),
        /(?<![\w$.])(?<!function\s+)is\(/g,
    ];
}

const HAND_BUILT_ELEMENT_TYPE_PATTERNS =
    handBuiltElementTypePatterns(ELEMENT_TYPE_ENUM);

function handBuiltElementTypeSites(source: string): number {
    return HAND_BUILT_ELEMENT_TYPE_PATTERNS.reduce(
        (sites, pattern) => sites + [...source.matchAll(pattern)].length,
        0,
    );
}

/**
 * Rule O, type-aware half. The files that say what an element is; they
 * alone may hold an element type against a whole string.
 */
const ELEMENT_TYPE_MODULE: readonly string[] = [
    ELEMENT_TYPE_ENUM_FILE,
    "src/story/domain/elementPredicates.ts",
];

/** The namespace of the file format's element types. */
const ELEMENT_TYPE_NAMESPACE = "domainStory:";

const EQUALITY_OPERATORS: ReadonlySet<ts.SyntaxKind> = new Set([
    ts.SyntaxKind.EqualsEqualsEqualsToken,
    ts.SyntaxKind.ExclamationEqualsEqualsToken,
    ts.SyntaxKind.EqualsEqualsToken,
    ts.SyntaxKind.ExclamationEqualsToken,
]);

/** Types that may hold any string, a suffixed element type included. */
const UNTYPED_OR_STRING =
    ts.TypeFlags.String | ts.TypeFlags.Any | ts.TypeFlags.Unknown;

/** Methods that find a value among a collection's members. */
const LOOKUP_METHODS: ReadonlySet<string> = new Set([
    "includes",
    "indexOf",
    "lastIndexOf",
    "has",
    "get",
]);

/** Methods that find one string inside another. */
const SUBSTRING_METHODS: ReadonlySet<string> = new Set([
    "includes",
    "startsWith",
    "endsWith",
    "indexOf",
    "lastIndexOf",
]);

/**
 * Rule O, type-aware half. Each site at which a whole element type meets a
 * plain string, as `file:line form`. Such a test misses a type that carries
 * a suffix, which every actor and work object does and the import accepts
 * on the other element types too. An element type value is a member of the
 * enum declared in the element type file, found by its declaration so a
 * rename cannot disarm the rule, or a string literal type in the file
 * format's namespace. A plain string is `string` or a template literal type,
 * an element record's `domainStory:actor${string}` included, since either
 * may carry a suffix. Only a template whose head is an element type left
 * open, as in `composeType`'s `${E}${string}`, is none. `any` and `unknown`
 * count as plain strings too: a diagram-js element types its `type` and its
 * `businessObject` as `any`, and the infrastructure reads both.
 */
function wholeElementTypeComparisons(
    program: ts.Program,
    root: string,
    isScanned: (repoRelativePath: string) => boolean,
): string[] {
    const checker = program.getTypeChecker();
    const pathOf = (sourceFile: ts.SourceFile): string =>
        relative(root, sourceFile.fileName).split("\\").join("/");
    const declaresElementType = (declaration: ts.Declaration): boolean =>
        (ts.isEnumDeclaration(declaration) || ts.isEnumMember(declaration)) &&
        pathOf(declaration.getSourceFile()) === ELEMENT_TYPE_ENUM_FILE;

    const isElementTypeValue = (type: ts.Type): boolean => {
        const present = checker.getNonNullableType(type);
        if (present.isUnion()) return present.types.every(isElementTypeValue);
        if (present.getSymbol()?.declarations?.some(declaresElementType)) {
            return true;
        }
        return (
            present.isStringLiteral() &&
            present.value.startsWith(ELEMENT_TYPE_NAMESPACE)
        );
    };
    const startsWithElementType = (type: ts.Type): boolean => {
        if (!(type.flags & ts.TypeFlags.TemplateLiteral)) return false;
        const { texts, types } = type as ts.TemplateLiteralType;
        if (texts[0] !== "") return false;
        const head = types[0];
        const constraint =
            head && head.flags & ts.TypeFlags.TypeParameter
                ? checker.getBaseConstraintOfType(head)
                : head;
        return constraint !== undefined && isElementTypeValue(constraint);
    };
    const isPlainString = (type: ts.Type): boolean => {
        if (type.isUnion()) return type.types.some(isPlainString);
        if (type.flags & UNTYPED_OR_STRING) return true;
        return (
            (type.flags & ts.TypeFlags.TemplateLiteral) !== 0 &&
            !startsWithElementType(type)
        );
    };
    const typeOf = (node: ts.Node): ts.Type => checker.getTypeAtLocation(node);
    const holdsElementTypes = (collection: ts.Type): boolean => {
        const present = checker.getNonNullableType(collection);
        if (checker.isTupleType(present)) {
            return checker
                .getTypeArguments(present as ts.TypeReference)
                .every(isElementTypeValue);
        }
        const reference =
            present.flags & ts.TypeFlags.Object &&
            (present as ts.ObjectType).objectFlags & ts.ObjectFlags.Reference
                ? checker.getTypeArguments(present as ts.TypeReference)[0]
                : undefined;
        return reference !== undefined && isElementTypeValue(reference);
    };
    const hasElementTypeProperty = (type: ts.Type): boolean =>
        checker
            .getPropertiesOfType(
                checker.getApparentType(checker.getNonNullableType(type)),
            )
            .some((property) =>
                property.name.startsWith(ELEMENT_TYPE_NAMESPACE),
            );
    const keyedByAnyString = (table: ts.ObjectLiteralExpression): boolean => {
        const contextual = checker.getContextualType(table);
        return (
            contextual === undefined ||
            checker.getIndexInfoOfType(
                checker.getNonNullableType(contextual),
                ts.IndexKind.String,
            ) !== undefined
        );
    };

    const formAt = (node: ts.Node): string | undefined => {
        if (
            ts.isBinaryExpression(node) &&
            EQUALITY_OPERATORS.has(node.operatorToken.kind)
        ) {
            const left = typeOf(node.left);
            const right = typeOf(node.right);
            return (isElementTypeValue(left) && isPlainString(right)) ||
                (isElementTypeValue(right) && isPlainString(left))
                ? "compare"
                : undefined;
        }
        if (ts.isCaseClause(node)) {
            const switched = node.parent.parent.expression;
            return isPlainString(typeOf(switched)) &&
                isElementTypeValue(typeOf(node.expression))
                ? "case"
                : undefined;
        }
        if (
            ts.isCallExpression(node) &&
            ts.isPropertyAccessExpression(node.expression) &&
            node.arguments[0] !== undefined
        ) {
            const method = node.expression.name.text;
            const receiver = typeOf(node.expression.expression);
            const argument = typeOf(node.arguments[0]);
            if (
                LOOKUP_METHODS.has(method) &&
                holdsElementTypes(receiver) &&
                isPlainString(argument)
            ) {
                return "lookup";
            }
            return SUBSTRING_METHODS.has(method) &&
                isPlainString(checker.getNonNullableType(receiver)) &&
                isElementTypeValue(argument)
                ? "substring"
                : undefined;
        }
        if (ts.isElementAccessExpression(node)) {
            return hasElementTypeProperty(typeOf(node.expression)) &&
                isPlainString(typeOf(node.argumentExpression))
                ? "index"
                : undefined;
        }
        if (ts.isObjectLiteralExpression(node)) {
            return node.properties.some(
                (property) =>
                    property.name !== undefined &&
                    ts.isComputedPropertyName(property.name) &&
                    isElementTypeValue(typeOf(property.name.expression)),
            ) && keyedByAnyString(node)
                ? "table"
                : undefined;
        }
        return undefined;
    };

    const sites: string[] = [];
    for (const sourceFile of program.getSourceFiles()) {
        const path = pathOf(sourceFile);
        if (!isScanned(path) || ELEMENT_TYPE_MODULE.includes(path)) continue;
        const visit = (node: ts.Node): void => {
            const form = formAt(node);
            if (form !== undefined) {
                const { line } = sourceFile.getLineAndCharacterOfPosition(
                    node.getStart(sourceFile),
                );
                sites.push(`${path}:${line + 1} ${form}`);
            }
            ts.forEachChild(node, visit);
        };
        visit(sourceFile);
    }
    return sites;
}

/**
 * Rule P. A raw scan of the global `document` (not a property of the same
 * name) and its `body`. Creating or listening is no lookup and passes.
 */
const GLOBAL_DOCUMENT_LOOKUP =
    /(?<![\w$.])(?:(?:window|globalThis)\s*\.\s*)?document\s*\.\s*(?:body\s*\.\s*)?(?:getElementById|getElementsBy\w+|querySelector(?:All)?|dispatchEvent)\s*\(/g;

function globalDocumentLookups(source: string): number {
    return [...source.matchAll(GLOBAL_DOCUMENT_LOOKUP)].length;
}

/** Rule Q. */
function packageImports(source: string): string[] {
    return importedModules(source).filter(
        (specifier) => !specifier.startsWith("."),
    );
}

/** Rule R. Counts as `wc -l` does: a trailing newline ends the last line. */
function lineCount(source: string): number {
    return (source.match(/\n/g) ?? []).length + (/[^\n]$/.test(source) ? 1 : 0);
}

/**
 * Rule V. The fields by which diagram-js links its elements to each other.
 * `parent` is left out: it is the field by which an element record names
 * its group (ADR DOC-1). `children` too: the parser still reads it from
 * older story documents to check it before group nesting drops it.
 */
const ELEMENT_GRAPH_FIELDS: ReadonlySet<string> = new Set([
    "attachers",
    "host",
    "incoming",
    "outgoing",
    "labelTarget",
]);

/**
 * Rule V. Parsed, so a variable, a plain parameter, an object literal or a
 * property access of the same name never counts; only a field a type
 * declares does: in an interface, a type literal or a class, a constructor
 * parameter property included.
 */
function elementGraphFields(source: string): string[] {
    const sourceFile = ts.createSourceFile(
        "scanned.ts",
        source,
        ts.ScriptTarget.Latest,
        true,
    );
    const fields: string[] = [];
    const visit = (node: ts.Node): void => {
        const declaresField =
            ts.isPropertySignature(node) ||
            ts.isPropertyDeclaration(node) ||
            (ts.isParameter(node) &&
                ts.isConstructorDeclaration(node.parent) &&
                (ts.getModifiers(node) ?? []).length > 0);
        if (declaresField) {
            const name = node.name;
            const text =
                ts.isIdentifier(name) || ts.isStringLiteral(name)
                    ? name.text
                    : undefined;
            if (text !== undefined && ELEMENT_GRAPH_FIELDS.has(text)) {
                const { line } = sourceFile.getLineAndCharacterOfPosition(
                    name.getStart(),
                );
                fields.push(`${line + 1} → ${text}`);
            }
        }
        ts.forEachChild(node, visit);
    };
    visit(sourceFile);
    return fields;
}

/** Empty: no domain file holds an any, and a new one fails as an unlisted file. */
const ANY_IN_DOMAIN_RATCHET: FrozenSites = {};

/**
 * Empty: no element type is composed or parsed by hand outside story/domain
 * any more, and a new one fails as an unlisted file.
 */
const HAND_BUILT_ELEMENT_TYPE_RATCHET: FrozenSites = {};

/** Empty: every lookup is gone, and a new one fails as an unlisted file. */
const GLOBAL_DOCUMENT_LOOKUP_RATCHET: FrozenSites = {};

/**
 * Empty: no service layer imports a package any more, and a new import fails
 * as an unlisted entry. `EgonClient`'s didi types are rule D's exception.
 */
const SERVICE_PACKAGE_IMPORT_RATCHET: readonly string[] = [];

const SERVICE_PACKAGE_IMPORT_EXCEPTIONS: readonly string[] = [
    "src/modeler/service/EgonClient.ts → didi",
];

const LONG_FILE_LIMIT = 450;

/** Each file's line count on the day it was frozen; it may not grow. */
const LONG_FILE_RATCHET: FrozenSites = {
    "src/iconSet/infrastructure/DomPurifyIconSanitizer.ts": 665,
    "src/modeler/infrastructure/renderer/DomainStoryRenderer.ts": 789,
    "src/story/domain/storyDocumentMerge.ts": 473,
};

/**
 * Rule W. The fields of an element record that the canvas holds, and the
 * names infrastructure gives the record a canvas element holds.
 */
const CANVAS_HELD_FIELD = "(?:x|y|width|height|parent|source|target|waypoints)";
const LIVE_RECORD = "(?:businessObject|semantic)";
const QUOTED_CANVAS_HELD_FIELD = `["'\`]${CANVAS_HELD_FIELD}["'\`]`;
const CANVAS_HELD_ACCESS = `(?:\\.${CANVAS_HELD_FIELD}\\b|\\[\\s*${QUOTED_CANVAS_HELD_FIELD}\\s*\\])`;

/** Rule W. Each way a command could write such a field into the record. */
const CANVAS_HELD_WRITES: readonly { what: string; pattern: RegExp }[] = [
    {
        what: "an assignment",
        pattern: new RegExp(
            `\\b${LIVE_RECORD}${CANVAS_HELD_ACCESS}\\s*(?:\\?\\?|\\|\\||&&)?=(?!=)`,
            "g",
        ),
    },
    {
        what: "a delete",
        pattern: new RegExp(
            `\\bdelete\\s+[\\w$.]*\\b${LIVE_RECORD}${CANVAS_HELD_ACCESS}`,
            "g",
        ),
    },
    {
        what: "an assign",
        pattern: new RegExp(
            `\\bassign\\(\\s*[\\w$.]*\\b${LIVE_RECORD}\\s*,\\s*` +
                `(?:\\{(?:[^}]*?,)?\\s*["'\`]?${CANVAS_HELD_FIELD}["'\`]?\\s*[:,}]` +
                `|pick\\([^)]*${QUOTED_CANVAS_HELD_FIELD})`,
            "g",
        ),
    },
];

/** Rule W. Whole source, so a Prettier-wrapped write is caught too. */
function canvasHeldWrites(source: string): string[] {
    return CANVAS_HELD_WRITES.flatMap(({ what, pattern }) =>
        [...source.matchAll(pattern)].map(
            (match) =>
                `${source.slice(0, match.index).split("\n").length} → ${what}`,
        ),
    );
}

/** Rule X. The one module that registers on the event bus (ADR ARC-10). */
const EVENT_BUS_LISTENERS = "src/shared/infrastructure/eventBusListeners.ts";
const COMMAND_INTERCEPTOR = "diagram-js/lib/command/CommandInterceptor";
/**
 * `eventBus`, `this.eventBus`, `session.eventBus`, the bus an accessor
 * returns, `this.eventBus(diagram)`, and the bus fetched from an injector,
 * `get("eventBus")` or `get<EventBus>("eventBus")`.
 */
function isEventBusReceiver(receiver: ts.Expression): boolean {
    if (ts.isCallExpression(receiver)) {
        const [first] = receiver.arguments;
        return (
            /eventBus$/i.test(receiver.expression.getText()) ||
            (ts.isPropertyAccessExpression(receiver.expression) &&
                receiver.expression.name.text === "get" &&
                first !== undefined &&
                ts.isStringLiteralLike(first) &&
                first.text === "eventBus")
        );
    }
    return /eventBus$/i.test(receiver.getText());
}

/**
 * Rule X. Parsed, so a comment, a string or another emitter's `on` never
 * counts, and a Prettier-wrapped call or a type argument does not hide one.
 */
function directBusRegistrations(source: string): string[] {
    const sourceFile = ts.createSourceFile(
        "scanned.ts",
        source,
        ts.ScriptTarget.Latest,
        true,
    );
    const sites: string[] = [];
    const record = (node: ts.Node, what: string): void => {
        const { line } = sourceFile.getLineAndCharacterOfPosition(
            node.getStart(),
        );
        sites.push(`${line + 1} → ${what}`);
    };
    const visit = (node: ts.Node): void => {
        if (
            ts.isCallExpression(node) &&
            ts.isPropertyAccessExpression(node.expression) &&
            ["on", "once"].includes(node.expression.name.text) &&
            isEventBusReceiver(node.expression.expression)
        ) {
            record(node, `eventBus.${node.expression.name.text}`);
        }
        if (
            ts.isHeritageClause(node) &&
            node.token === ts.SyntaxKind.ExtendsKeyword &&
            node.types.some(
                (type) => type.expression.getText() === "CommandInterceptor",
            )
        ) {
            record(node, "extends CommandInterceptor");
        }
        if (
            ts.isImportDeclaration(node) &&
            ts.isStringLiteral(node.moduleSpecifier) &&
            node.moduleSpecifier.text === COMMAND_INTERCEPTOR
        ) {
            record(node, "imports CommandInterceptor");
        }
        ts.forEachChild(node, visit);
    };
    visit(sourceFile);
    return sites;
}

/** Rule Y. The module that resolves the references of an element record. */
const ELEMENT_REFERENCES = "src/story/domain/elementReferences";

/**
 * Rule Y. The story/domain files that name `parent` without deciding
 * whether it resolves. Allowlists only shrink (ADR ARC-2).
 */
const PARENT_FIELD_ALLOWLIST: readonly string[] = [
    `${ELEMENT_REFERENCES}.ts`, // resolves it
    "src/story/domain/elementRecordValidation.ts", // validates it as a string
    "src/story/domain/groupNesting.ts", // writes the resolved group onto copies
    "src/story/domain/savedElementRecord.ts", // writes the group from the canvas
    "src/story/domain/unknownFields.ts", // keeps its place in canonical order
];

/**
 * Rule Y. Parsed, so a comment, a longer name or a template that only
 * contains the word never counts. A field a type declares and a field an
 * object literal writes do not count either: neither decides what the
 * field names. The quoted name counts wherever it stands, because a list of
 * reference fields read through `record[field]` is the shape a second set
 * of rules took.
 */
function parentFieldSites(source: string): string[] {
    const sourceFile = ts.createSourceFile(
        "scanned.ts",
        source,
        ts.ScriptTarget.Latest,
        true,
    );
    const sites: string[] = [];
    const record = (node: ts.Node, what: string): void => {
        const { line } = sourceFile.getLineAndCharacterOfPosition(
            node.getStart(),
        );
        sites.push(`${line + 1} → ${what}`);
    };
    const visit = (node: ts.Node): void => {
        if (ts.isStringLiteralLike(node) && node.text === "parent") {
            record(node, "the quoted name");
        }
        if (
            ts.isPropertyAccessExpression(node) &&
            node.name.text === "parent"
        ) {
            record(node.name, "a read of .parent");
        }
        if (
            ts.isBindingElement(node) &&
            ts.isObjectBindingPattern(node.parent) &&
            (node.propertyName ?? node.name).getText() === "parent"
        ) {
            record(node, "a destructured parent");
        }
        ts.forEachChild(node, visit);
    };
    visit(sourceFile);
    return sites;
}

/**
 * Rule AA. Spellings a rename retired, each with the name that replaced it.
 * The list only grows, and only by a spelling that a rename has removed from
 * the scanned files: an avoided word the code still uses waits for the
 * refactor that renames it (ADR FND-4).
 */
const RETIRED_NAMES: readonly { pattern: RegExp; instead: string }[] = [
    { pattern: /\bElementTypes\b/, instead: "ElementType" },
    { pattern: /WORKOBJECT/, instead: "WORK_OBJECT" },
    { pattern: /[Ww]orkobject/, instead: "workObject or 'work object'" },
    { pattern: /TEXTANNOTATION/, instead: "ANNOTATION" },
    { pattern: /TextAnnotation/, instead: "Annotation" },
    { pattern: /(?<!domainStory:)\btextAnnotation/, instead: "annotation" },
    { pattern: /\btextannotation\b/, instead: "annotation" },
    { pattern: /dstElementType/, instead: "elementType" },
    {
        pattern: /unsupported element family/,
        instead: "'unsupported element type'",
    },
    { pattern: /\bactivityNumber\b/, instead: "sequenceNumber" },
    { pattern: /\bdefaultIcons\b/, instead: "starterIcons or initialIconSet" },
    { pattern: /\boriginalName\b/, instead: "originalLabel" },
    {
        pattern: /\b(?:is|setIs)Multiple\b/,
        instead: "allowsParallelActivities",
    },
    { pattern: /"Multiple:"/, instead: "'Parallel activities:'" },
    { pattern: /Change type/, instead: "'Change icon'" },
    { pattern: /[Cc]hange ?[Oo]f ?[Tt]ype/, instead: "change of icon" },
    { pattern: /Child-Elements/, instead: "members" },
    {
        pattern: /ForbiddenAnnotationEdge/,
        instead: "ForbiddenConnectionAtAnnotation",
    },
    {
        pattern: /[Aa]nnotation[ -]?[Cc]onnection/,
        instead: "annotationLink or 'annotation link'",
    },
    { pattern: /\b[Ss]tory[ -]step/, instead: "'numbered activity'" },
    {
        // Ids and artwork of fixtures stay: quoted, tagged or after a hyphen.
        pattern: /(?<!-)\b[Ww]ork-object(?!["<])/,
        instead: "'work object'",
    },
    {
        // The ids of the context pad entry and of bpmn-font's glyph stay.
        pattern: /(?<![.-])\b[Tt]ext[ -]annotation/,
        instead: "annotation",
    },
    { pattern: /[Ss]tatic[ -]image[ -]export/, instead: "'visual export'" },
    { pattern: /[Cc]olour/, instead: "color" },
];

/**
 * Rule AA. Every text file a contributor or a host reads for the code's
 * names, the code beside the fixtures included. The ADRs are left out
 * because their history quotes the old names, and story documents (`.egn`,
 * `.json`) because the file format keeps its type strings for good
 * (ADR DOC-1).
 */
function listRetiredNameScanFiles(): string[] {
    return [
        "README.md",
        "docs/Client.md",
        ...listFilesUnder(
            ["src", "demo", "scripts"],
            /\.(?:tsx?|mts|mjs|js|css|scss|html|md|snap)$/,
        ).filter((file) => file !== "src/architecture.spec.ts"),
    ];
}

function retiredNameSites(source: string): string[] {
    return source.split("\n").flatMap((line, index) =>
        RETIRED_NAMES.flatMap(({ pattern, instead }) => {
            const found = pattern.exec(line);
            return found ? [`${index + 1}: ${found[0]} → ${instead}`] : [];
        }),
    );
}

/**
 * Rule Z (ADR ARC-11). One TypeScript Program over the production files of
 * `tsconfig.lib.json`, built once, for the rules that need the checker.
 */
let builtProductionProgram: ts.Program | undefined;

function productionProgram(): ts.Program {
    if (!builtProductionProgram) {
        const { config } = ts.readConfigFile(TSCONFIG, ts.sys.readFile);
        const parsed = ts.parseJsonConfigFileContent(config, ts.sys, REPO_ROOT);
        builtProductionProgram = ts.createProgram(
            parsed.fileNames,
            parsed.options,
        );
    }
    return builtProductionProgram;
}

/** Where a canary Program serves its files from. */
const CANARY_ROOT = "/canary/";

/**
 * Builds an in-memory Program, so canaries need no file on disk. Only the
 * default library, if `options` asks for it, is read from disk.
 */
function canaryProgram(
    files: Record<string, string>,
    options: ts.CompilerOptions,
    ambient: readonly string[] = [],
): ts.Program {
    const compilerOptions: ts.CompilerOptions = {
        noResolve: false,
        module: ts.ModuleKind.ESNext,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
        target: ts.ScriptTarget.ES2022,
        ...options,
    };
    const host = ts.createCompilerHost(compilerOptions);
    const defaultLibrary = {
        getSourceFile: host.getSourceFile.bind(host),
        fileExists: host.fileExists.bind(host),
        readFile: host.readFile.bind(host),
    };
    const isCanary = (fileName: string): boolean =>
        fileName.startsWith(CANARY_ROOT);
    const sourceOf = (fileName: string): string | undefined =>
        isCanary(fileName)
            ? files[fileName.slice(CANARY_ROOT.length)]
            : undefined;
    host.getSourceFile = (fileName, languageVersion, ...rest) => {
        if (!isCanary(fileName)) {
            return defaultLibrary.getSourceFile(
                fileName,
                languageVersion,
                ...rest,
            );
        }
        const source = sourceOf(fileName);
        return source === undefined
            ? undefined
            : ts.createSourceFile(fileName, source, languageVersion);
    };
    host.fileExists = (fileName) =>
        isCanary(fileName)
            ? sourceOf(fileName) !== undefined
            : defaultLibrary.fileExists(fileName);
    host.directoryExists = (directory) =>
        `${directory}/`.startsWith(CANARY_ROOT);
    host.realpath = (path) => path;
    host.readFile = (fileName) =>
        isCanary(fileName)
            ? sourceOf(fileName)
            : defaultLibrary.readFile(fileName);
    host.getCurrentDirectory = () => CANARY_ROOT;
    return ts.createProgram(
        [...ambient, ...Object.keys(files).map((file) => CANARY_ROOT + file)],
        compilerOptions,
        host,
    );
}

/** A recursive call cycle: the repo-relative files it runs through, and its functions. */
interface RecursiveComponent {
    readonly files: readonly string[];
    readonly functions: readonly string[];
}

/**
 * Rule Z. The methods of an array, and of a Map or a Set, that call the
 * function they are handed before they return.
 */
const SYNCHRONOUS_ARRAY_METHODS: ReadonlySet<string> = new Set([
    "map",
    "flatMap",
    "forEach",
    "filter",
    "reduce",
    "reduceRight",
    "some",
    "every",
    "find",
    "findIndex",
    "findLast",
    "findLastIndex",
    "sort",
    "toSorted",
]);

/**
 * Rule Z. The methods of a function that call it before they return; `bind`
 * only makes a new function, which runs later if at all.
 */
const FORWARDING_CALLS: ReadonlySet<string> = new Set(["call", "apply"]);

/** A function, method, constructor, arrow function or function expression with a body. */
type FunctionNode =
    | ts.FunctionDeclaration
    | ts.MethodDeclaration
    | ts.ConstructorDeclaration
    | ts.ArrowFunction
    | ts.FunctionExpression;

function isFunctionNode(node: ts.Node): node is FunctionNode {
    return (
        (ts.isFunctionDeclaration(node) ||
            ts.isMethodDeclaration(node) ||
            ts.isConstructorDeclaration(node) ||
            ts.isArrowFunction(node) ||
            ts.isFunctionExpression(node)) &&
        node.body !== undefined
    );
}

/** The function a declaration declares: itself, its initializer, or a class's constructor. */
function functionsDeclaredBy(declaration: ts.Declaration): FunctionNode[] {
    if (isFunctionNode(declaration)) return [declaration];
    if (
        (ts.isVariableDeclaration(declaration) ||
            ts.isPropertyAssignment(declaration) ||
            ts.isPropertyDeclaration(declaration)) &&
        declaration.initializer !== undefined &&
        isFunctionNode(declaration.initializer)
    ) {
        return [declaration.initializer];
    }
    if (ts.isClassDeclaration(declaration)) {
        return declaration.members.filter(
            (member): member is ts.ConstructorDeclaration =>
                ts.isConstructorDeclaration(member) && isFunctionNode(member),
        );
    }
    return [];
}

/** What the checker resolves `expression` to, if it is a function. */
function resolvedFunctions(
    checker: ts.TypeChecker,
    expression: ts.Expression,
): FunctionNode[] {
    let symbol = checker.getSymbolAtLocation(
        ts.isPropertyAccessExpression(expression)
            ? expression.name
            : expression,
    );
    if (symbol && symbol.flags & ts.SymbolFlags.Alias) {
        symbol = checker.getAliasedSymbol(symbol);
    }
    return (symbol?.declarations ?? []).flatMap(functionsDeclaredBy);
}

function enclosingFunction(node: ts.Node): FunctionNode | undefined {
    for (let at = node.parent; at !== undefined; at = at.parent) {
        if (isFunctionNode(at)) return at;
    }
    return undefined;
}

function functionName(node: FunctionNode): string {
    const owner = node.parent;
    const className = (at: ts.Node) =>
        ts.isClassLike(at) && at.name ? at.name.text : "(class)";
    if (ts.isConstructorDeclaration(node)) {
        return `${className(owner)}.constructor`;
    }
    if (ts.isMethodDeclaration(node)) {
        return ts.isClassLike(owner)
            ? `${className(owner)}.${node.name.getText()}`
            : node.name.getText();
    }
    if (ts.isFunctionDeclaration(node) && node.name) return node.name.text;
    if (ts.isVariableDeclaration(owner) || ts.isPropertyAssignment(owner)) {
        return owner.name.getText();
    }
    if (ts.isPropertyDeclaration(owner)) {
        return `${className(owner.parent)}.${owner.name.getText()}`;
    }
    return "(callback)";
}

/**
 * Rule Z. The call graph of the scanned files: an edge runs from the
 * innermost function around a call to the function the checker resolves its
 * callee to, or whose `call` or `apply` the callee is, and from the function
 * around a synchronous array method's call
 * to the function or inline callback handed to it. Tarjan's algorithm finds
 * the strongly connected components; one with two functions or more, or
 * with a function that calls itself, is recursive.
 */
function recursiveComponents(
    program: ts.Program,
    isScanned: (repoRelativePath: string) => boolean,
): RecursiveComponent[] {
    const checker = program.getTypeChecker();
    const pathOf = (node: ts.Node): string =>
        relative(REPO_ROOT, node.getSourceFile().fileName)
            .split("\\")
            .join("/");
    const calls = new Map<FunctionNode, Set<FunctionNode>>();
    const addCall = (from: FunctionNode | undefined, to: FunctionNode) => {
        if (from === undefined || !isScanned(pathOf(to))) return;
        const callees = calls.get(from) ?? new Set<FunctionNode>();
        callees.add(to);
        calls.set(from, callees);
    };

    const visit = (node: ts.Node): void => {
        if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
            const caller = enclosingFunction(node);
            const callees = resolvedFunctions(checker, node.expression);
            // `visit.call(…)` and `visit.apply(…)` call `visit` at once;
            // a method of that name with a body of its own resolves above.
            if (
                callees.length === 0 &&
                ts.isPropertyAccessExpression(node.expression) &&
                FORWARDING_CALLS.has(node.expression.name.text)
            ) {
                callees.push(
                    ...resolvedFunctions(checker, node.expression.expression),
                );
            }
            callees.forEach((callee) => addCall(caller, callee));
            if (
                ts.isCallExpression(node) &&
                ts.isPropertyAccessExpression(node.expression) &&
                SYNCHRONOUS_ARRAY_METHODS.has(node.expression.name.text)
            ) {
                node.arguments.forEach((argument) =>
                    (isFunctionNode(argument)
                        ? [argument]
                        : resolvedFunctions(checker, argument)
                    ).forEach((callee) => addCall(caller, callee)),
                );
            }
        }
        ts.forEachChild(node, visit);
    };
    program
        .getSourceFiles()
        .filter(
            (sourceFile) =>
                !sourceFile.isDeclarationFile && isScanned(pathOf(sourceFile)),
        )
        .forEach(visit);

    const components: FunctionNode[][] = [];
    const indexOf = new Map<FunctionNode, number>();
    const lowLinkOf = new Map<FunctionNode, number>();
    const stack: FunctionNode[] = [];
    const onStack = new Set<FunctionNode>();
    const connect = (node: FunctionNode): void => {
        indexOf.set(node, indexOf.size);
        lowLinkOf.set(node, indexOf.get(node)!);
        stack.push(node);
        onStack.add(node);
        for (const callee of calls.get(node) ?? []) {
            if (!indexOf.has(callee)) {
                connect(callee);
                lowLinkOf.set(
                    node,
                    Math.min(lowLinkOf.get(node)!, lowLinkOf.get(callee)!),
                );
            } else if (onStack.has(callee)) {
                lowLinkOf.set(
                    node,
                    Math.min(lowLinkOf.get(node)!, indexOf.get(callee)!),
                );
            }
        }
        if (lowLinkOf.get(node) === indexOf.get(node)) {
            const component: FunctionNode[] = [];
            let member: FunctionNode;
            do {
                member = stack.pop()!;
                onStack.delete(member);
                component.push(member);
            } while (member !== node);
            components.push(component);
        }
    };
    calls.forEach((_, node) => {
        if (!indexOf.has(node)) connect(node);
    });

    const inSourceOrder = (left: FunctionNode, right: FunctionNode) =>
        pathOf(left).localeCompare(pathOf(right)) || left.pos - right.pos;
    return components
        .filter(
            (component) =>
                component.length > 1 ||
                calls.get(component[0])?.has(component[0]) === true,
        )
        .map((component) => component.sort(inSourceOrder))
        .sort(([left], [right]) => inSourceOrder(left, right))
        .map((component) => ({
            files: [...new Set(component.map(pathOf))],
            functions: component.map(functionName),
        }));
}

/**
 * Each file with the number of recursive components that run through it, a
 * component counted once per file.
 */
function recursionPerFile(
    components: readonly RecursiveComponent[],
): Record<string, number> {
    return tally(components.flatMap(({ files }) => files));
}

/**
 * Rule Z. Recursion outside the domain that has a bound in the input it
 * recurses over, each with its bound as ADR ARC-11 names it.
 */
const BOUNDED_RECURSION: Readonly<Record<string, string>> = {
    "src/iconSet/infrastructure/DomPurifyIconSanitizer.ts":
        "data URLs nested more than 3 deep are dropped",
};

/** Rule AB. The modules that fire on the event bus without the type check. */
const RAW_BUS_FIRE_MODULES: readonly string[] = [
    EVENT_BUS_LISTENERS,
    "src/shared/infrastructure/completingEvents.ts",
];

/** Rule AB. The one module that owns a diagram's lifecycle (ADR ARC-6). */
const DIAGRAM_LIFECYCLE_OWNER =
    "src/modeler/infrastructure/EditorSessionOwner.ts";

/** Rule AB. Every call site in the source that `found` names. */
function callSites(
    source: string,
    found: (node: ts.Node) => string | undefined,
): string[] {
    const sourceFile = ts.createSourceFile(
        "scanned.ts",
        source,
        ts.ScriptTarget.Latest,
        true,
    );
    const sites: string[] = [];
    const visit = (node: ts.Node): void => {
        const what = found(node);
        if (what !== undefined) {
            const { line } = sourceFile.getLineAndCharacterOfPosition(
                node.getStart(),
            );
            sites.push(`${line + 1} → ${what}`);
        }
        ts.forEachChild(node, visit);
    };
    visit(sourceFile);
    return sites;
}

/** Rule AB. The method a call names on its receiver, `a?.b()` included. */
function calledMethod(
    node: ts.Node,
): { receiver: ts.Expression; method: string } | undefined {
    if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression)
    ) {
        return {
            receiver: node.expression.expression,
            method: node.expression.name.text,
        };
    }
    return undefined;
}

/**
 * Rule AB. Parsed, as rule X is, with its receivers: a bus held under
 * another name slips past, as ADR ARC-2 accepts for its scans.
 */
function rawBusFires(source: string): string[] {
    return callSites(source, (node) => {
        const call = calledMethod(node);
        return call !== undefined &&
            ["fire", "createEvent"].includes(call.method) &&
            isEventBusReceiver(call.receiver)
            ? `eventBus.${call.method}`
            : undefined;
    });
}

/**
 * Rule AB. `diagram`, `session.diagram`, and the diagram an accessor
 * returns, `this.diagram()` or `this.getDiagram()`.
 */
function isDiagramReceiver(receiver: ts.Expression): boolean {
    const named = ts.isCallExpression(receiver)
        ? receiver.expression
        : receiver;
    return /diagram$/i.test(named.getText());
}

/** Rule AB. `new Diagram(`, and `clear()` or `destroy()` on a diagram. */
function diagramLifecycleCalls(source: string): string[] {
    return callSites(source, (node) => {
        if (
            ts.isNewExpression(node) &&
            node.expression.getText() === "Diagram"
        ) {
            return "new Diagram";
        }
        const call = calledMethod(node);
        return call !== undefined &&
            ["clear", "destroy"].includes(call.method) &&
            isDiagramReceiver(call.receiver)
            ? `diagram.${call.method}`
            : undefined;
    });
}

/** Rule AD (ADR ARC-12). The one module that makes a derived identifier. */
const DERIVED_IDENTIFIER_MODULE = "src/shared/domain/derivedIdentifier.ts";

/** Rule AD. The one module that names the prefix of the icon classes. */
const ICON_CSS_CLASS_MODULE = "src/iconSet/domain/iconCssClass.ts";

const ICON_CSS_CLASS_PREFIX_PATTERN = /(?<![\w-])egon-icon\b/g;

const CASE_FOLDS: ReadonlySet<string> = new Set([
    "toLowerCase",
    "toUpperCase",
    "toLocaleLowerCase",
    "toLocaleUpperCase",
]);

/**
 * Rule AD. A separator between two texts: no letter or digit, so it joins
 * them rather than writing prose. Whitespace separates too.
 */
const SEPARATOR_SPAN = /^[^\p{L}\p{N}]+$/u;

function isSum(node: ts.Node): node is ts.BinaryExpression {
    return (
        ts.isBinaryExpression(node) &&
        [ts.SyntaxKind.PlusToken, ts.SyntaxKind.PlusEqualsToken].includes(
            node.operatorToken.kind,
        )
    );
}

/** Rule AD. An `html` template writes markup: the tag reads its parts apart. */
function isMarkup(template: ts.TemplateExpression): boolean {
    const { parent } = template;
    return (
        ts.isTaggedTemplateExpression(parent) && parent.tag.getText() === "html"
    );
}

/** Rule AD. The operands of a `+` chain, its parentheses opened. */
function summed(node: ts.Expression): readonly ts.Expression[] {
    if (ts.isParenthesizedExpression(node)) return summed(node.expression);
    return ts.isBinaryExpression(node) &&
        node.operatorToken.kind === ts.SyntaxKind.PlusToken
        ? [...summed(node.left), ...summed(node.right)]
        : [node];
}

/** Rule AD. Whether a separator stands between two texts that are not fixed. */
function separatorBetween(texts: readonly ts.Expression[]): boolean {
    let started = false;
    let separated = false;
    for (const text of texts) {
        if (!ts.isStringLiteralLike(text)) {
            if (separated) return true;
            started = true;
        } else if (started && SEPARATOR_SPAN.test(text.text)) {
            separated = true;
        }
    }
    return false;
}

/**
 * Rule AD. A whole `+` chain or `+=` that joins two texts by a separator; the
 * chains inside it are part of it.
 */
function isSeparatorSum(node: ts.Node): boolean {
    if (!isSum(node)) return false;
    let outer = node.parent;
    while (ts.isParenthesizedExpression(outer)) outer = outer.parent;
    if (isSum(outer)) return false;
    return separatorBetween(
        node.operatorToken.kind === ts.SyntaxKind.PlusEqualsToken
            ? [node.left, ...summed(node.right)]
            : summed(node),
    );
}

/**
 * Rule AD. Every fold of text in production code: a change of case, a
 * replacement of what a pattern or a literal matches with a fixed string, a
 * split joined again, such as whitespace to hyphens, or texts joined by a
 * separator, in a template, with `+`, `concat` or `join`, which a text may
 * hold itself. Each one makes several texts into one, so none may derive an
 * identifier.
 */
function textFolds(source: string): string[] {
    return callSites(source, (node) => {
        if (ts.isTemplateExpression(node) && !isMarkup(node)) {
            const joinsBySeparator = node.templateSpans
                .slice(0, -1)
                .some((span) => SEPARATOR_SPAN.test(span.literal.text));
            return joinsBySeparator ? "separator-join" : undefined;
        }
        if (isSeparatorSum(node)) return "separator-join";
        const call = calledMethod(node);
        if (call === undefined || !ts.isCallExpression(node)) return undefined;
        if (CASE_FOLDS.has(call.method)) return call.method;
        if (
            call.method === "concat" &&
            separatorBetween([call.receiver, ...node.arguments])
        ) {
            return "separator-join";
        }
        if (call.method === "join") {
            return calledMethod(call.receiver)?.method === "split"
                ? "split-join"
                : "join";
        }
        const [pattern, replacement] = node.arguments;
        return ["replace", "replaceAll"].includes(call.method) &&
            pattern !== undefined &&
            replacement !== undefined &&
            (ts.isStringLiteralLike(replacement) ||
                ts.isTemplateExpression(replacement))
            ? call.method
            : undefined;
    });
}

/**
 * Rule AD. The folds that derive no identifier, per file, with their count:
 * each compares or cleans text whose case or characters do not matter there.
 * A new fold is either such a one, added here with its reason, or an
 * identifier, which `derivedIdentifier` spells instead.
 */
const FOLDS_THAT_DERIVE_NO_IDENTIFIER: Readonly<
    Record<string, { readonly sites: number; readonly why: string }>
> = {
    "src/iconSet/infrastructure/DomPurifyIconSanitizer.ts": {
        sites: 8,
        why: "URL schemes, element, attribute and property names and MIME types compare without case, and markup is stripped of whitespace and a DOCTYPE before it is checked",
    },
    "src/iconSet/infrastructure/IconCssInjector.ts": {
        sites: 3,
        why: "an icon's SVG loses its width and height, so the mask scales, and the stylesheet writes each rule in CSS syntax and joins them, one per line",
    },
    "src/modeler/infrastructure/collaborative/mergeDomainStoryText.ts": {
        sites: 1,
        why: "the conflict's message lists the conflict names for a person; the host keys on `conflictingIds`",
    },
    "src/modeler/infrastructure/export/StaticSvgExporter.ts": {
        sites: 10,
        why: "a character XML forbids becomes U+FFFD in the visual export, the embedded story document and the markup write the characters a reader could misread as escapes that read back as the same text, and the viewBox joins four numbers",
    },
    "src/modeler/infrastructure/labeling/utils.ts": {
        sites: 2,
        why: "the label suggestions match the typed text without case",
    },
    "src/modeler/infrastructure/renderer/DomainStoryRenderer.ts": {
        sites: 1,
        why: "an SVG path joins numbers by its own syntax",
    },
    "src/shared/domain/colorConverter.ts": {
        sites: 5,
        why: "CSS function names and hex digits carry no case, so two spellings of one color compare equal, and a color is written in CSS syntax from its numbers",
    },
    "src/shared/domain/derivedIdentifier.ts": {
        sites: 1,
        why: "the module that spells derived identifiers: no spelled part holds the hyphen that joins them",
    },
    "src/story/domain/color.ts": {
        sites: 1,
        why: "the literals of the default color compare without case",
    },
    "src/story/domain/egnParser.ts": {
        sites: 1,
        why: "the refusal of an icon names it by its icon name in quotes, for a person to read",
    },
    "src/story/domain/elementId.ts": {
        sites: 1,
        why: "a new element id joins a prefix of letters and a suffix of letters and digits with the one underscore it holds (ADR DOC-6)",
    },
    "src/story/domain/importRepair.ts": {
        sites: 1,
        why: "an older story document's spaced icon reference finds the hyphenated icon only when its exact name is missing (ADR ICO-1)",
    },
    "src/story/domain/storyDocumentField.ts": {
        sites: 3,
        why: "a refusal names the refused field by a path for a person to read, and hands hosts the path as data beside it",
    },
    "src/story/domain/storyDocumentText.ts": {
        sites: 1,
        why: "the canonical writer concatenates the text it wrote",
    },
};

/**
 * Rule AD. Every assertion to a derived identifier type, `as` or `<…>`: it
 * would make a string pass for one that `derivedIdentifier` never spelled.
 */
function derivedIdentifierAssertions(
    program: ts.Program,
    root: string,
    isScanned: (repoRelativePath: string) => boolean,
): string[] {
    const checker = program.getTypeChecker();
    const isBrand = (type: ts.Type): boolean =>
        checker
            .getPropertiesOfType(type)
            .some((property) =>
                property.escapedName.toString().startsWith("__@derivedFrom"),
            );
    // A list, a set or a map of a kind passes its strings off just as well.
    // `seen` ends a type that holds itself.
    const isDerivedIdentifier = (
        type: ts.Type,
        seen = new Set<ts.Type>(),
    ): boolean => {
        if (seen.has(type)) return false;
        seen.add(type);
        const parts = type.isUnion()
            ? type.types
            : checker.getTypeArguments(type as ts.TypeReference);
        return (
            isBrand(type) ||
            parts.some((part) => isDerivedIdentifier(part, seen))
        );
    };
    const sites: string[] = [];
    for (const sourceFile of program.getSourceFiles()) {
        const file = relative(root, sourceFile.fileName).split("\\").join("/");
        if (!isScanned(file) || file === DERIVED_IDENTIFIER_MODULE) continue;
        const visit = (node: ts.Node): void => {
            if (
                (ts.isAsExpression(node) ||
                    ts.isTypeAssertionExpression(node)) &&
                isDerivedIdentifier(checker.getTypeFromTypeNode(node.type))
            ) {
                const { line } = sourceFile.getLineAndCharacterOfPosition(
                    node.getStart(),
                );
                sites.push(`${file}:${line + 1} → ${node.type.getText()}`);
            }
            ts.forEachChild(node, visit);
        };
        visit(sourceFile);
    }
    return sites;
}

/**
 * Rule AE. The page: the global document or window, their body and root
 * element, and a document or window reached through `ownerDocument` or
 * `defaultView`. A page held under another name slips past this scan;
 * `pageLifetimeSites`, its type-aware half, finds it.
 */
const PAGE_RECEIVER =
    /(?:^|\.)(?:document|window|globalThis|self|ownerDocument|defaultView)(?:\.(?:body|documentElement))?$/;

function isPageReceiver(receiver: ts.Expression): boolean {
    const path = receiver
        .getText()
        .replace(/\s+/g, "")
        .replace(/\?\./g, ".")
        .replace(/!/g, "");
    return PAGE_RECEIVER.test(path);
}

/** Rule AE. Only an options literal shows the signal it passes. */
function namesASignal(options: ts.Expression | undefined): boolean {
    return (
        options !== undefined &&
        ts.isObjectLiteralExpression(options) &&
        options.properties.some(
            (property) =>
                (ts.isPropertyAssignment(property) ||
                    ts.isShorthandPropertyAssignment(property)) &&
                property.name.getText() === "signal",
        )
    );
}

/**
 * Rule AE. min-dom's `event.bind(target, type, listener)`, the way diagram-js
 * listens on the document: a page as its target and an event type as its
 * second argument, which tells it from `Function.prototype.bind`.
 */
function isEventBindOnThePage(node: ts.CallExpression): boolean {
    const [target, type] = node.arguments;
    return (
        target !== undefined &&
        type !== undefined &&
        isPageReceiver(target) &&
        (ts.isStringLiteral(type) || ts.isNoSubstitutionTemplateLiteral(type))
    );
}

/** Rule AE. `document.onclick = …`: a handler that takes no signal at all. */
function isOnHandlerOnThePage(node: ts.Node): boolean {
    return (
        ts.isBinaryExpression(node) &&
        node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
        ts.isPropertyAccessExpression(node.left) &&
        /^on[a-z]+$/.test(node.left.name.text) &&
        isPageReceiver(node.left.expression)
    );
}

/** Rule AE. A listener added to the page without a signal that ends it. */
function pageListenersWithoutSignal(source: string): string[] {
    return callSites(source, (node) => {
        if (isOnHandlerOnThePage(node)) return "on… handler on the page";
        const call = calledMethod(node);
        if (call === undefined) return undefined;
        const { arguments: args } = node as ts.CallExpression;
        if (
            call.method === "addEventListener" &&
            isPageReceiver(call.receiver) &&
            !namesASignal(args[2])
        ) {
            return "addEventListener on the page";
        }
        return call.method === "bind" &&
            isEventBindOnThePage(node as ts.CallExpression)
            ? "event.bind on the page"
            : undefined;
    });
}

/**
 * Rule AE. The one module that observes the page, and ends each observation
 * with the signal it is handed (ADR ARC-6).
 */
const PAGE_LISTENERS_MODULE = "src/shared/infrastructure/pageListeners.ts";

/**
 * Rule AE, its type-aware half. What the page keeps alive, found by what it
 * is rather than by what it is called: a listener without a signal on a
 * document, a window, the global object, a media query list, another target
 * that lives as long as the window, or the body, head or root element of a
 * document, under any name; on a target typed too widely to rule the page
 * out; an observer constructed outside `pageListeners.ts`; and a timer that
 * repeats until it is cleared or schedules itself again.
 */
function pageLifetimeSites(
    program: ts.Program,
    root: string,
    isScanned: (repoRelativePath: string) => boolean,
): string[] {
    const checker = program.getTypeChecker();
    // Not every declaration: Node's types declare the platform's timers
    // once more.
    const fromTheLibrary = (node: ts.Node): boolean =>
        checker
            .getSymbolAtLocation(node)
            ?.declarations?.some((declaration) =>
                program.isSourceFileDefaultLibrary(declaration.getSourceFile()),
            ) ?? false;
    const repoRelative = (sourceFile: ts.SourceFile): string =>
        relative(root, sourceFile.fileName).split("\\").join("/");
    const declaredInScanned = (declaration: ts.Declaration): boolean =>
        isScanned(repoRelative(declaration.getSourceFile()));
    const sites: string[] = [];
    for (const sourceFile of program.getSourceFiles()) {
        const file = repoRelative(sourceFile);
        if (!isScanned(file)) continue;
        const found = (node: ts.Node): string | undefined => {
            if (ts.isNewExpression(node)) {
                const observer = observerName(
                    checker,
                    checker.getTypeAtLocation(node),
                    declaredInScanned,
                );
                return observer !== undefined && file !== PAGE_LISTENERS_MODULE
                    ? `new ${observer}`
                    : undefined;
            }
            if (
                ts.isBinaryExpression(node) &&
                ASSIGNMENTS.has(node.operatorToken.kind)
            ) {
                const { left } = node;
                if (
                    ts.isIdentifier(left) &&
                    /^on[a-z]+$/.test(left.text) &&
                    fromTheLibrary(left)
                ) {
                    return "on… handler on the page";
                }
                if (
                    ts.isPropertyAccessExpression(left) &&
                    /^on[a-z]+$/.test(left.name.text)
                ) {
                    const target = pageTarget(checker, left.expression);
                    return target && `on… handler on ${target}`;
                }
                return undefined;
            }
            if (!ts.isCallExpression(node)) return undefined;
            const callee = node.expression;
            const name = ts.isIdentifier(callee)
                ? callee
                : ts.isPropertyAccessExpression(callee)
                  ? callee.name
                  : undefined;
            if (name === undefined) return undefined;
            if (name.text === "setInterval" && fromTheLibrary(name)) {
                return "setInterval";
            }
            if (
                ONE_SHOT_TIMERS.has(name.text) &&
                fromTheLibrary(name) &&
                runsItsCaller(checker, node)
            ) {
                return "a timer that schedules itself again";
            }
            if (ts.isIdentifier(callee)) {
                return callee.text === "addEventListener" &&
                    fromTheLibrary(callee) &&
                    !namesASignal(node.arguments[2])
                    ? "addEventListener on the page"
                    : undefined;
            }
            const receiver = (callee as ts.PropertyAccessExpression).expression;
            if (name.text === "addEventListener") {
                const target = pageTarget(checker, receiver);
                return target !== undefined && !namesASignal(node.arguments[2])
                    ? `addEventListener on ${target}`
                    : undefined;
            }
            if (name.text === "addListener") {
                const target = pageTarget(checker, receiver);
                return target === "a media query list"
                    ? `addListener on ${target}`
                    : undefined;
            }
            if (name.text === "bind") {
                const [bound, type] = node.arguments;
                const target =
                    bound !== undefined &&
                    type !== undefined &&
                    (ts.isStringLiteral(type) ||
                        ts.isNoSubstitutionTemplateLiteral(type))
                        ? pageTarget(checker, bound)
                        : undefined;
                return target && `event.bind on ${target}`;
            }
            return undefined;
        };
        const visit = (node: ts.Node): void => {
            const what = found(node);
            if (what !== undefined) {
                const { line } = sourceFile.getLineAndCharacterOfPosition(
                    node.getStart(),
                );
                sites.push(`${file}:${line + 1} → ${what}`);
            }
            ts.forEachChild(node, visit);
        };
        visit(sourceFile);
    }
    return sites;
}

/** Rule AE. The types whose listeners live as long as the page. */
const PAGE_TYPES: Readonly<Record<string, string>> = {
    Document: "the page",
    Window: "the page",
    globalThis: "the page",
    MediaQueryList: "a media query list",
    VisualViewport: "the page",
    FontFaceSet: "the page",
    ScreenOrientation: "the page",
    MediaDevices: "the page",
    ServiceWorkerContainer: "the page",
};

/**
 * Rule AE. Types a document or a window passes as, so a listener on a target
 * declared as one of them may be one on the page. Only the type itself: every
 * element is an `EventTarget` by its base types too.
 */
const MAYBE_PAGE_TYPES: ReadonlySet<string> = new Set(["EventTarget", "Node"]);

/** Rule AE. The elements of a document that live as long as it does. */
const PAGE_ELEMENTS: ReadonlySet<string> = new Set([
    "body",
    "head",
    "documentElement",
    "scrollingElement",
]);

/** Rule AE. The operators that can put a handler into an `on…` property. */
const ASSIGNMENTS: ReadonlySet<ts.SyntaxKind> = new Set([
    ts.SyntaxKind.EqualsToken,
    ts.SyntaxKind.QuestionQuestionEqualsToken,
    ts.SyntaxKind.BarBarEqualsToken,
    ts.SyntaxKind.AmpersandAmpersandEqualsToken,
]);

/**
 * Rule AE. The timers that run once, and so repeat only when what they run
 * schedules them again.
 */
const ONE_SHOT_TIMERS: ReadonlySet<string> = new Set([
    "setTimeout",
    "requestAnimationFrame",
    "requestIdleCallback",
    "queueMicrotask",
]);

/** Rule AE. What a type is to the page, through its unions and bases. */
function pageTypeOf(
    checker: ts.TypeChecker,
    type: ts.Type,
): string | undefined {
    if (type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) {
        return undefined;
    }
    if (type.flags & ts.TypeFlags.TypeParameter) {
        const constraint = checker.getBaseConstraintOfType(type);
        return constraint && pageTypeOf(checker, constraint);
    }
    if (type.isUnionOrIntersection()) {
        for (const part of type.types) {
            const target = pageTypeOf(checker, part);
            if (target !== undefined) return target;
        }
        return undefined;
    }
    const symbol = type.getSymbol();
    const named = symbol && PAGE_TYPES[symbol.escapedName.toString()];
    if (named !== undefined) return named;
    if (type.isClassOrInterface()) {
        for (const base of checker.getBaseTypes(type)) {
            const target = pageTypeOf(checker, base);
            if (target !== undefined) return target;
        }
    }
    return undefined;
}

/**
 * Rule AE. What an expression is to the page: by its type, or, for the body,
 * the head and the root element, which are typed as any element, by where it
 * came from, also under another name. One of them handed in as a parameter,
 * or kept in a field assigned later, slips past.
 */
function pageTarget(
    checker: ts.TypeChecker,
    expression: ts.Expression,
    seen: Set<ts.Node> = new Set(),
): string | undefined {
    let node: ts.Expression = expression;
    while (
        ts.isParenthesizedExpression(node) ||
        ts.isNonNullExpression(node) ||
        ts.isAsExpression(node) ||
        ts.isTypeAssertionExpression(node) ||
        ts.isSatisfiesExpression(node)
    ) {
        node = node.expression;
    }
    if (seen.has(node)) return undefined;
    seen.add(node);
    const byType = pageTypeOf(checker, checker.getTypeAtLocation(node));
    if (byType !== undefined) return byType;
    if (
        ts.isPropertyAccessExpression(node) &&
        PAGE_ELEMENTS.has(node.name.text) &&
        pageTarget(checker, node.expression, seen) === "the page"
    ) {
        return "the page";
    }
    const named = ts.isPropertyAccessExpression(node) ? node.name : node;
    for (const declaration of checker.getSymbolAtLocation(named)
        ?.declarations ?? []) {
        if (
            (ts.isVariableDeclaration(declaration) ||
                ts.isPropertyDeclaration(declaration)) &&
            declaration.initializer !== undefined
        ) {
            const target = pageTarget(checker, declaration.initializer, seen);
            if (target !== undefined) return target;
        }
        if (
            ts.isBindingElement(declaration) &&
            ts.isObjectBindingPattern(declaration.parent) &&
            PAGE_ELEMENTS.has(
                (declaration.propertyName ?? declaration.name).getText(),
            )
        ) {
            // The pattern's type, whether it takes apart an initializer, a
            // parameter or a property of an outer pattern.
            const source = checker.getTypeAtLocation(declaration.parent);
            if (pageTypeOf(checker, source) === "the page") return "the page";
        }
    }
    const type = checker.getTypeAtLocation(node);
    return (type.isUnion() ? type.types : [type]).some((part) =>
        MAYBE_PAGE_TYPES.has(part.getSymbol()?.escapedName.toString() ?? ""),
    )
        ? "a target that may be the page"
        : undefined;
}

/**
 * Rule AE. The platform observer a type is or extends: one whose name ends in
 * `Observer`, with a `disconnect`, declared outside the scanned source. A
 * class of the core's own with such a name observes nothing by itself.
 */
function observerName(
    checker: ts.TypeChecker,
    type: ts.Type,
    declaredInScanned: (declaration: ts.Declaration) => boolean,
): string | undefined {
    const symbol = type.getSymbol();
    const name = symbol?.escapedName.toString();
    if (
        name?.endsWith("Observer") &&
        type.getProperty("disconnect") !== undefined &&
        !symbol?.declarations?.every(declaredInScanned)
    ) {
        return name;
    }
    if (type.isClassOrInterface()) {
        for (const base of checker.getBaseTypes(type)) {
            const observer = observerName(checker, base, declaredInScanned);
            if (observer !== undefined) return observer;
        }
    }
    return undefined;
}

/**
 * Rule AE. Whether what a timer runs names a function the timer is started
 * in: `setTimeout(poll, …)` inside `poll`. A cycle through a second function
 * slips past.
 */
function runsItsCaller(
    checker: ts.TypeChecker,
    timer: ts.CallExpression,
): boolean {
    const callers = new Set<ts.Node>();
    for (let node: ts.Node = timer; !ts.isSourceFile(node);) {
        const { parent }: { parent: ts.Node } = node;
        if (ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node)) {
            callers.add(node);
        }
        if (ts.isFunctionExpression(node) || ts.isArrowFunction(node)) {
            callers.add(node);
            if (
                ts.isVariableDeclaration(parent) ||
                ts.isPropertyDeclaration(parent) ||
                ts.isPropertyAssignment(parent)
            ) {
                callers.add(parent);
            }
        }
        node = parent;
    }
    const namesACaller = (node: ts.Node): boolean =>
        (ts.isIdentifier(node) &&
            (checker
                .getSymbolAtLocation(node)
                ?.declarations?.some((declaration) =>
                    callers.has(declaration),
                ) ??
                false)) ||
        (ts.forEachChild(node, namesACaller) ?? false);
    const [callback] = timer.arguments;
    return callback !== undefined && namesACaller(callback);
}

/**
 * Rule AF (ADR TST-6). The runner's own timeout per test. A spec that sets
 * one at or below it can only mean it as a budget for the code under test.
 */
const DEFAULT_TEST_TIMEOUT = 5_000;

/** Rule AF. The clocks a spec could time the code under test with. */
const CLOCK_READS: ReadonlySet<string> = new Set([
    "Date.now",
    "performance.now",
    "process.cpuUsage",
    "process.hrtime",
    "process.hrtime.bigint",
    "process.threadCpuUsage",
]);

/**
 * Rule AF. The functions of the test runner that take a timeout, its hooks
 * included: a hook's timeout bounds the code it sets up as well.
 */
const TIMED_TEST_FUNCTIONS: ReadonlySet<string> = new Set([
    "describe",
    "it",
    "test",
    "beforeAll",
    "beforeEach",
    "afterAll",
    "afterEach",
]);

/** Rule AF. The options of `vi.setConfig` that set the timeouts of a file. */
const CONFIGURED_TIMEOUTS: ReadonlySet<string> = new Set([
    "testTimeout",
    "hookTimeout",
]);

/**
 * Rule AF. Every spec outside the growth harness, which alone reads a clock
 * and judges how a pass's time grows (ADR ARC-11).
 */
function listTimingScanFiles(): string[] {
    return [
        ...listFilesUnder(
            ["src", "demo", "scripts", ".claude/hooks"],
            /\.(?:spec|test)\.(?:tsx?|mts|mjs)$/,
        ).filter((file) => !file.startsWith("src/__tests__/growth/")),
        // It declares the tests of the canvas growth specs, so it is scanned
        // as they are, although it lies beside the harness.
        "src/__tests__/growth/canvasGrowth.ts",
    ];
}

/** Rule AF. `it.each(table)` and `it.skip` name `it`. */
function testFunctionOf(callee: ts.Expression): string {
    let named = callee;
    while (ts.isCallExpression(named) || ts.isPropertyAccessExpression(named)) {
        named = named.expression;
    }
    return named.getText();
}

/**
 * Rule AF. The milliseconds an expression spells: a numeric literal as
 * written, `5_000` included, a sum or product of such, or a `const` of the
 * same file that holds one, so a budget under a name still counts. Anything
 * else, such as a test's function, spells none.
 */
function millisecondsOf(node: ts.Node | undefined): number | undefined {
    if (node === undefined) return undefined;
    if (ts.isNumericLiteral(node)) return Number(node.text.replaceAll("_", ""));
    if (ts.isParenthesizedExpression(node)) {
        return millisecondsOf(node.expression);
    }
    if (ts.isBinaryExpression(node)) {
        const left = millisecondsOf(node.left);
        const right = millisecondsOf(node.right);
        if (left === undefined || right === undefined) return undefined;
        if (node.operatorToken.kind === ts.SyntaxKind.AsteriskToken) {
            return left * right;
        }
        return node.operatorToken.kind === ts.SyntaxKind.PlusToken
            ? left + right
            : undefined;
    }
    if (!ts.isIdentifier(node)) return undefined;
    let value: number | undefined;
    const find = (candidate: ts.Node): void => {
        if (
            value === undefined &&
            ts.isVariableDeclaration(candidate) &&
            ts.isIdentifier(candidate.name) &&
            candidate.name.text === node.text &&
            (candidate.parent.flags & ts.NodeFlags.Const) !== 0
        ) {
            value = millisecondsOf(candidate.initializer);
        }
        ts.forEachChild(candidate, find);
    };
    find(node.getSourceFile());
    return value;
}

/** Rule AF. The value of the option `names` in an object literal. */
function optionOf(
    argument: ts.Expression,
    names: ReadonlySet<string>,
): number | undefined {
    if (!ts.isObjectLiteralExpression(argument)) return undefined;
    for (const property of argument.properties) {
        if (ts.isPropertyAssignment(property)) {
            if (names.has(property.name.getText())) {
                return millisecondsOf(property.initializer);
            }
        } else if (
            ts.isShorthandPropertyAssignment(property) &&
            names.has(property.name.text)
        ) {
            return millisecondsOf(property.name);
        }
    }
    return undefined;
}

/** Rule AF. The option of a test or a suite that sets its timeout. */
const TIMEOUT_OPTION: ReadonlySet<string> = new Set(["timeout"]);

/** Rule AF. The timeout a test call sets, as an argument or an option. */
function timeoutOf(call: ts.CallExpression): number | undefined {
    // A test takes its name first, a hook its function.
    for (const argument of call.arguments.slice(1)) {
        const timeout =
            millisecondsOf(argument) ?? optionOf(argument, TIMEOUT_OPTION);
        if (timeout !== undefined) return timeout;
    }
    return undefined;
}

/**
 * Rule AF. Parsed, so a clock named in a string or a comment, a timeout
 * handed to `vi.waitFor`, and a number in a test's data never count.
 */
function timingBudgetSites(source: string): string[] {
    const clockOf = (node: ts.Node): string | undefined => {
        if (!ts.isPropertyAccessExpression(node)) return undefined;
        const name = node
            .getText()
            .replace(/^globalThis\./, "")
            .replace(/\s/g, "");
        return CLOCK_READS.has(name) ? name : undefined;
    };
    return callSites(source, (node) => {
        const clock = clockOf(node);
        // `process.hrtime` inside `process.hrtime.bigint` is one read.
        if (clock !== undefined && clockOf(node.parent) === undefined) {
            return ts.isCallExpression(node.parent) &&
                node.parent.expression === node
                ? `${clock}()`
                : clock;
        }
        if (
            ts.isNewExpression(node) &&
            node.expression.getText() === "Date" &&
            (node.arguments ?? []).length === 0
        ) {
            return "new Date()";
        }
        if (!ts.isCallExpression(node)) return undefined;
        const timeout =
            node.expression.getText() === "vi.setConfig"
                ? optionOf(node.arguments[0], CONFIGURED_TIMEOUTS)
                : TIMED_TEST_FUNCTIONS.has(testFunctionOf(node.expression))
                  ? timeoutOf(node)
                  : undefined;
        return timeout !== undefined && timeout <= DEFAULT_TEST_TIMEOUT
            ? `timeout ${timeout} ms`
            : undefined;
    });
}

describe("architecture", () => {
    let edges: Edge[] = [];

    // archunit caches the graph per tsconfig; building it here gives the cold
    // build a long timeout instead of the per-test default.
    beforeAll(async () => {
        edges = await extractGraph(TSCONFIG);
    }, 60_000);

    // ─── A. Graph sanity (ADR ARC-2) ────────────────────────────────────────
    // A failing resolver yields an edge-less graph, and every graph rule below
    // would then pass vacuously.
    describe("graph sanity", () => {
        it("resolves cross-file dependencies", () => {
            const crossFileEdges = edges.filter(
                (edge) => !edge.external && edge.source !== edge.target,
            );
            expect(crossFileEdges.length).toBeGreaterThan(0);
        });
    });

    // ─── B. No import cycles (ADR ARC-1) ────────────────────────────────────
    describe("no cycles", () => {
        it("the source tree is free of import cycles", async () => {
            const violations = await projectFiles(TSCONFIG)
                .inFolder("src/**")
                .should()
                .haveNoCycles()
                .check();
            expect(violations).toEqual([]);
        });
    });

    // ─── C. Domain purity (ADR ARC-1) ───────────────────────────────────────
    // Framework access goes through ports in `domain/`, implemented outside.
    describe("domain purity", () => {
        it("domain layers import only relative modules", () => {
            const offenders = listSourceFiles()
                .filter(isDomainFile)
                .flatMap((file) =>
                    importedModules(readSource(file))
                        .filter((specifier) => !specifier.startsWith("."))
                        .map((specifier) => `${file} → ${specifier}`),
                );
            expect(
                offenders,
                `domain layers must not import packages or platform modules — ` +
                    `define a port instead`,
            ).toEqual([]);
        });

        it("domain layers depend only on domain files", () => {
            const offenders = edges
                .filter(
                    (edge) =>
                        !edge.external &&
                        edge.source !== edge.target &&
                        isDomainFile(edge.source) &&
                        !isDomainFile(edge.target),
                )
                .map((edge) => `${edge.source} → ${edge.target}`);
            expect(
                offenders,
                `domain layers must not reach outward into application, ` +
                    `infrastructure, or feature code`,
            ).toEqual([]);
        });

        // The story builder serves the node `domain` project too (ADR TST-1),
        // so it is held to the same purity as the domain it builds for.
        it("the story builder imports only domain files and itself", () => {
            const builderRoot = "src/__tests__/builders";
            const offenders = listFilesUnder([builderRoot], /\.ts$/)
                .filter(
                    (file) => !file.includes("/__tests__/builders/__tests__/"),
                )
                .flatMap((file) =>
                    importedModules(readSource(file))
                        .filter((specifier) => {
                            const resolved = resolveSpecifier(file, specifier);
                            return (
                                resolved === null ||
                                !(
                                    isDomainFile(resolved) ||
                                    resolved.startsWith(`${builderRoot}/`)
                                )
                            );
                        })
                        .map((specifier) => `${file} → ${specifier}`),
                );
            expect(
                offenders,
                `the story builder must stay usable without a DOM or canvas`,
            ).toEqual([]);
        });
    });

    // ─── D. Modeler service is framework-free (ADR ARC-1) ───────────────────
    // Modeler's service is the pure use-case surface behind EgonClient; rule Q
    // holds every other service layer to the same.
    describe("modeler service is framework-free", () => {
        it("service imports no framework module except didi types in the composition root", () => {
            const offenders = listSourceFiles()
                .filter((file) => file.startsWith("src/modeler/service/"))
                .flatMap((file) => {
                    const allowed = file.endsWith("/EgonClient.ts")
                        ? ["didi"] // type-only DI surface of EgonClientConfig's additionalModules
                        : [];
                    return importedModules(readSource(file))
                        .filter(
                            (specifier) =>
                                !specifier.startsWith(".") &&
                                !allowed.includes(specifier),
                        )
                        .map((specifier) => `${file} → ${specifier}`);
                });
            expect(offenders).toEqual([]);
        });
    });

    // ─── E. Generalized hexagon (ADR ARC-1) ─────────────────────────────────
    // Services reach the outside only through `domain/ports`; only composition
    // roots wire the adapters.
    describe("generalized hexagon", () => {
        it("no service layer statically depends on infrastructure outside its composition root", () => {
            const offenders = edges
                .filter(
                    (edge) =>
                        !edge.external &&
                        edge.source !== edge.target &&
                        isServiceFile(edge.source) &&
                        edge.target.includes("/infrastructure/") &&
                        !COMPOSITION_ROOT_ALLOWLIST.includes(edge.source),
                )
                .map((edge) => `${edge.source} → ${edge.target}`);
            expect(offenders).toEqual([]);
        });

        // Raw scan: a dynamic `import()` produces no graph edge, so it would
        // slip past the graph rule above.
        it("no service file outside a composition root names an infrastructure specifier", () => {
            const offenders = listSourceFiles()
                .filter(
                    (file) =>
                        isServiceFile(file) &&
                        !COMPOSITION_ROOT_ALLOWLIST.includes(file),
                )
                .flatMap((file) =>
                    importedModules(readSource(file))
                        .filter((specifier) =>
                            specifier.includes("infrastructure"),
                        )
                        .map((specifier) => `${file} → ${specifier}`),
                );
            expect(offenders).toEqual([]);
        });
    });

    // ─── F. Sibling isolation (ADR ARC-1) ───────────────────────────────────
    // A feature's public surface is its `domain/**` plus its `service` barrel.
    // A raw scan, so archunit's re-export edges can't hide a deep import.
    describe("sibling isolation", () => {
        it("features import siblings only via domain or the service barrel", () => {
            const offenders = listSourceFiles()
                .filter((file) => FEATURE_ROOTS.includes(featureOf(file)))
                .flatMap((file) => {
                    const owningFeature = featureOf(file);
                    const fromInfrastructure =
                        file.includes("/infrastructure/");
                    return importedModules(readSource(file))
                        .map((specifier) => ({
                            specifier,
                            target: resolveSpecifier(file, specifier),
                        }))
                        .filter(
                            ({ target }) =>
                                target !== null &&
                                featureOf(target) !== owningFeature,
                        )
                        .filter(
                            ({ target }) =>
                                !isAllowedCrossFeatureTarget(
                                    target as string,
                                    fromInfrastructure,
                                ),
                        )
                        .map(({ specifier }) => `${file} → ${specifier}`);
                });
            expect(offenders).toEqual([]);
        });
    });

    // ─── G. Public surface freeze (ADRs API-1, API-4, ICO-5) ────────────────
    // Widening `src/index.ts`, `src/icons.ts`, `src/collaborative.ts` or
    // `src/document.ts` must be a deliberate edit to the frozen lists.
    describe("public surface freeze", () => {
        // G1: an infrastructure path would pull a didi module into the package
        // entry and defeat EgonClient's lazy adapter loading.
        it("imports exactly the frozen specifiers with no infrastructure path", () => {
            const specifiers = [
                ...new Set(importedModules(readSource("src/index.ts"))),
            ].sort();
            expect(specifiers).toEqual([...FROZEN_INDEX_SPECIFIERS]);
            expect(
                specifiers.filter((specifier) =>
                    specifier.includes("infrastructure"),
                ),
            ).toEqual([]);
        });

        // G2: every other export is a type, erased at build time.
        it("re-exports exactly the frozen runtime values", async () => {
            const module = await import("./index");
            const runtimeExports = Object.keys(module)
                .filter((name) => name !== "__esModule")
                .sort();
            expect(runtimeExports).toEqual([...FROZEN_INDEX_RUNTIME_EXPORTS]);
        });

        // G3: a type added on a specifier that is already frozen still widens
        // what hosts can name, so it is a deliberate edit too.
        it("re-exports exactly the frozen types", () => {
            const typeExports = typeOnlyExports("src/index.ts").sort();
            expect(typeExports).toEqual([...FROZEN_INDEX_TYPE_EXPORTS]);
        });

        // G3: a star re-export would add names that the list above cannot
        // see, so every export of the main entry names what it exports.
        it("re-exports no module wholesale", () => {
            expect(starExports("src/index.ts")).toEqual([]);
        });

        it("keeps the icons entry data-only and exactly frozen", async () => {
            const specifiers = [
                ...new Set(importedModules(readSource("src/icons.ts"))),
            ].sort();
            expect(specifiers).toEqual([...FROZEN_ICONS_SPECIFIERS]);
            expect(
                specifiers.filter(
                    (specifier) =>
                        specifier.endsWith(".css") ||
                        specifier.endsWith(".scss") ||
                        !specifier.startsWith("."),
                ),
            ).toEqual([]);

            const module = await import("./icons");
            const runtimeExports = Object.keys(module)
                .filter((name) => name !== "__esModule")
                .sort();
            expect(runtimeExports).toEqual([...FROZEN_ICONS_RUNTIME_EXPORTS]);

            const iconFiles = [
                "src/icons.ts",
                "src/iconSet/domain/starterIcons.ts",
            ];
            const forbiddenRuntimeReferences = iconFiles.flatMap((file) => {
                const content = readSource(file);
                return [
                    ...importedModules(content)
                        .filter(
                            (specifier) =>
                                !specifier.startsWith(".") ||
                                /\.(?:css|scss)$/.test(specifier),
                        )
                        .map((specifier) => `${file} → ${specifier}`),
                    ...(/\b(?:document|window|customElements|HTMLElement|SVGElement)\b/.test(
                        content,
                    )
                        ? [`${file} → DOM global/type`]
                        : []),
                ];
            });
            expect(forbiddenRuntimeReferences).toEqual([]);
        });

        it("the main entry cannot reach the optional icon pack", () => {
            const reachable = new Set(["src/index.ts"]);
            let changed = true;
            while (changed) {
                changed = false;
                for (const edge of edges) {
                    if (
                        edge.external ||
                        !reachable.has(edge.source) ||
                        reachable.has(edge.target)
                    ) {
                        continue;
                    }
                    reachable.add(edge.target);
                    changed = true;
                }
            }

            expect(
                [...reachable].filter((file) =>
                    file.endsWith("/starterIcons.ts"),
                ),
            ).toEqual([]);
        });

        // G1–G3 for the collaborative entry: its specifiers, runtime values
        // and type names are frozen like the main entry's. Importing the
        // entry transforms the facade's whole module graph, which overran
        // the per-test default under coverage on a loaded CI runner, so it
        // gets the same timeout as the graph build.
        it("keeps the collaborative entry exactly frozen", async () => {
            const specifiers = [
                ...new Set(importedModules(readSource("src/collaborative.ts"))),
            ].sort();
            expect(specifiers).toEqual([...FROZEN_COLLABORATIVE_SPECIFIERS]);

            const module = await import("./collaborative");
            const runtimeExports = Object.keys(module)
                .filter((name) => name !== "__esModule")
                .sort();
            expect(runtimeExports).toEqual([
                ...FROZEN_COLLABORATIVE_RUNTIME_EXPORTS,
            ]);

            expect(typeOnlyExports("src/collaborative.ts").sort()).toEqual([
                ...FROZEN_COLLABORATIVE_TYPE_EXPORTS,
            ]);
            expect(starExports("src/collaborative.ts")).toEqual([]);
        }, 60_000);

        // G1–G3 for the document entry, and the one merge both entries hand out.
        it("keeps the document entry exactly frozen", async () => {
            const specifiers = [
                ...new Set(importedModules(readSource(DOCUMENT_ENTRY))),
            ].sort();
            expect(specifiers).toEqual([...FROZEN_DOCUMENT_SPECIFIERS]);

            const module = await import("./document");
            const runtimeExports = Object.keys(module)
                .filter((name) => name !== "__esModule")
                .sort();
            expect(runtimeExports).toEqual([
                ...FROZEN_DOCUMENT_RUNTIME_EXPORTS,
            ]);
            expect(typeOnlyExports(DOCUMENT_ENTRY).sort()).toEqual([
                ...FROZEN_DOCUMENT_TYPE_EXPORTS,
            ]);
            expect(starExports(DOCUMENT_ENTRY)).toEqual([]);

            const collaborative = await import("./collaborative");
            expect(collaborative.mergeDomainStoryText).toBe(
                module.mergeDomainStoryText,
            );
        }, 60_000);

        // A host without a canvas, such as an extension or a server, loads
        // the document entry in plain Node, where diagram-js, Preact and a
        // stylesheet do not even resolve and the page does not exist
        // (ADRs API-1, REL-1).
        describe("the document entry loads without diagram-js, Preact, a page or a stylesheet", () => {
            it.each([
                'import { html } from "diagram-js/lib/ui";',
                'import type { Shape } from "diagram-js/lib/model/Types";',
                'import { h } from "preact";',
                'const load = () => import("didi");',
                'import { x } from "@miragon/modeler-api/conformance";',
                'import "./styles.scss";',
                'import text from "./story/domain/story.egn?raw";',
                'import { y } from "./story/service";',
                'import { z } from "./shared/infrastructure/reportError";',
                'import { c } from "./modeler/infrastructure/collaborative/createCollaborativeModeler";',
            ])("finds %s", (source) => {
                expect(
                    importsBeyondTheDocumentEntry(DOCUMENT_ENTRY, source),
                ).toHaveLength(1);
            });

            it("lets domain files, the merge's adapter and the contract package pass", () => {
                expect(
                    importsBeyondTheDocumentEntry(
                        DOCUMENT_ENTRY,
                        [
                            'import { a } from "./story/domain/storyDocumentText";',
                            'import { b } from "./modeler/infrastructure/collaborative/mergeDomainStoryText";',
                            'import { c } from "@miragon/modeler-api";',
                        ].join("\n"),
                    ),
                ).toEqual([]);
            });

            it("finds a name only a page has, and nothing in the language itself", () => {
                const program = canaryProgram(
                    {
                        "page.ts": [
                            "export const kept = new Map([[1, structuredClone]]);",
                            "export const root = document.body;",
                            "export function isShown(node: HTMLElement) {",
                            "    return node === globalThis.window;",
                            "}",
                        ].join("\n"),
                        "plain.ts":
                            "export const keys = Object.keys({}).map((key) => JSON.stringify(key));",
                    },
                    { ...WITHOUT_A_PAGE, strict: true },
                );
                const namesIn = (file: string) =>
                    namesOfAPage(program, (name) => name.endsWith(file));

                expect(namesIn("/page.ts")).toEqual([
                    "1 → structuredClone",
                    "2 → document",
                    "3 → HTMLElement",
                    "4 → window",
                ]);
                expect(namesIn("/plain.ts")).toEqual([]);
            });

            it("imports only domain files, the merge's adapter and the contract package", () => {
                const closure = [...reachableSourceFiles(DOCUMENT_ENTRY)];
                // Guards against a vacuous pass: the walk reaches the domain
                // through the adapter.
                expect(closure).toContain(DOCUMENT_ENTRY_ADAPTER);
                expect(closure).toContain(
                    "src/story/domain/storyDocumentMerge.ts",
                );
                expect(
                    closure.flatMap((file) =>
                        importsBeyondTheDocumentEntry(file, readSource(file)),
                    ),
                    `the document entry loads in plain Node: import domain ` +
                        `files only (ADRs API-1, REL-1)`,
                ).toEqual([]);
            });

            it("names nothing that only a page has", () => {
                const { config } = ts.readConfigFile(TSCONFIG, ts.sys.readFile);
                const { options } = ts.parseJsonConfigFileContent(
                    config,
                    ts.sys,
                    REPO_ROOT,
                );
                const program = ts.createProgram(
                    [resolve(REPO_ROOT, DOCUMENT_ENTRY)],
                    { ...options, ...WITHOUT_A_PAGE },
                );
                const closure = [...reachableSourceFiles(DOCUMENT_ENTRY)];
                expect(
                    closure.flatMap((file) =>
                        namesOfAPage(
                            program,
                            (name) => name === resolve(REPO_ROOT, file),
                        ).map((name) => `${file}:${name}`),
                    ),
                    `the document entry runs without a page (ADRs API-1, ` +
                        `REL-1)`,
                ).toEqual([]);
            }, 60_000);
        });

        // Every EgonClient host would otherwise pull in the contract
        // package (ADR API-4); the icons entry is data only anyway.
        it("only the collaborative and the document entry reach the contract package", () => {
            const fromMainEntry = reachableSourceFiles("src/index.ts");
            // Guards against a vacuous pass: the walk must follow the
            // dynamic import() of EgonClient's adapters.
            expect(fromMainEntry).toContain(
                "src/modeler/infrastructure/DiagramJsModelerAdapter.ts",
            );
            const offenders = [
                ...fromMainEntry,
                ...reachableSourceFiles("src/icons.ts"),
            ].filter(importsContractPackage);
            expect(offenders).toEqual([]);

            for (const entry of ["src/collaborative.ts", DOCUMENT_ENTRY]) {
                expect(
                    [...reachableSourceFiles(entry)].some(
                        importsContractPackage,
                    ),
                    entry,
                ).toBe(true);
            }
        });

        it("package.json exports and files stay locked to public entries", () => {
            const packageJson = JSON.parse(readSource("package.json"));
            expect(Object.keys(packageJson.exports).sort()).toEqual([
                ".",
                "./collaborative",
                "./document",
                "./icons",
                "./package.json",
                "./style.css",
            ]);
            expect(packageJson.files).toEqual(["dist"]);
        });

        // The contract package is a runtime dependency of the collaborative
        // and the document entry only, pinned exactly like every dependency
        // (ADRs API-4, ENG-1).
        it("declares the contract package as an exact runtime dependency", () => {
            const packageJson = JSON.parse(readSource("package.json"));
            expect(packageJson.dependencies[CONTRACT_PACKAGE]).toMatch(
                /^\d+\.\d+\.\d+$/,
            );
            expect(packageJson.devDependencies[CONTRACT_PACKAGE]).toBe(
                undefined,
            );
        });
    });

    // ─── H. No module-level mutable state (ADR ARC-5) ───────────────────────
    // Module state would be shared by every EgonClient on a page. A raw line
    // scan, because archunit's graph cannot see state.
    describe("no module-level mutable state", () => {
        it("declares no reassignable or stateful binding at module scope", () => {
            const offenders = listSourceFiles()
                .filter((file) => !MODULE_STATE_ALLOWLIST.includes(file))
                .flatMap((file) =>
                    readSource(file)
                        .split("\n")
                        .flatMap((line, index) =>
                            MODULE_STATE_PATTERNS.some((pattern) =>
                                pattern.test(line),
                            )
                                ? [`${file}:${index + 1} → ${line.trim()}`]
                                : [],
                        ),
                );
            expect(
                offenders,
                `module scope must hold only pure functions and frozen ` +
                    `config — move mutable state onto a didi-instantiated class`,
            ).toEqual([]);
        });
    });

    // ─── I. Rendering is read-only (ADR ARC-4) ──────────────────────────────
    // Repaints run unboundedly and share business objects with the file, so a
    // draw-path write silently corrupts saved stories. A raw line scan, because
    // archunit sees imports, not assignments. Syntactic, so an alias slips
    // past: `RendererModelPurity.browser.spec.ts` is the real proof.
    describe("rendering is read-only", () => {
        it("no renderer file writes to a business object or an element", () => {
            const offenders = listSourceFiles()
                .filter(isRendererFile)
                .flatMap((file) => {
                    const lines = readSource(file).split("\n");
                    const writes = (text: string): boolean =>
                        RENDERER_WRITE_PATTERNS.some((pattern) =>
                            pattern.test(text),
                        );
                    return lines.flatMap((line, index) => {
                        const nextLine = lines[index + 1] ?? "";
                        const offence = `${file}:${index + 1} → ${line.trim()}`;
                        if (writes(line)) {
                            return [offence];
                        }
                        // Join with the next line to catch Prettier-wrapped
                        // writes, unless the next line offends on its own and
                        // would be reported twice.
                        return writes(`${line} ${nextLine}`) &&
                            !writes(nextLine)
                            ? [offence]
                            : [];
                    });
                });
            expect(
                offenders,
                `drawing is a read (ADR ARC-4) — move the write onto a command ` +
                    `handler, an import repair, or the export pass`,
            ).toEqual([]);
        });
    });

    // ─── J. Infrastructure predicate-import ratchet (ADR ARC-3) ─────────────
    // A predicate import marks an adapter that may make notation decisions.
    // Two tests, so a new importer and a stale entry fail separately.
    describe("infrastructure predicate-import ratchet", () => {
        it("rejects infrastructure importers outside the frozen allowlist", () => {
            const importers = infrastructurePredicateImporters();
            const unlisted = importers.filter(
                (file) =>
                    !INFRASTRUCTURE_PREDICATE_IMPORT_ALLOWLIST.includes(file),
            );

            expect(
                unlisted,
                `infrastructure must not add direct elementPredicates imports ` +
                    `(ADR ARC-3); move notation decisions into domain code`,
            ).toEqual([]);
        });

        it("requires stale allowlist entries to be removed", () => {
            const importers = infrastructurePredicateImporters();
            const stale = INFRASTRUCTURE_PREDICATE_IMPORT_ALLOWLIST.filter(
                (file) => !importers.includes(file),
            );

            expect(
                stale,
                `the predicate-import allowlist may only shrink through review; ` +
                    `remove entries whose direct dependency disappeared`,
            ).toEqual([]);
        });
    });

    // ─── K. Comments carry no issue or PR references (ADR ENG-5) ────────────
    // `#` plus up to five digits, so six-digit colours and `&#…;` entities pass.
    describe("comments carry no issue or PR references", () => {
        const ticketReference =
            /(?<!&)#\d{1,5}\b|github\.com\/[^\s/]+\/[^\s/]+\/(?:issues|pull)\//;

        // Parsing every source file is slow on a loaded CI runner, so this
        // scan gets the same timeout as the graph build above.
        it("no code comment cites an issue or pull request", () => {
            const offenders = listCommentScanFiles().flatMap((file) =>
                commentsIn(file)
                    .filter((comment) => ticketReference.test(comment.text))
                    .map((comment) => `${file}:${comment.line}`),
            );
            expect(
                offenders,
                `comments explain why, not which ticket; git history links ` +
                    `the PR (ADR ENG-5)`,
            ).toEqual([]);
        }, 60_000);

        it("no documentation file cites an issue or pull request", () => {
            const offenders = listDocumentationFiles().flatMap((file) =>
                readSource(file)
                    .split("\n")
                    .flatMap((line, index) =>
                        ticketReference.test(line)
                            ? [`${file}:${index + 1}`]
                            : [],
                    ),
            );
            expect(
                offenders,
                `state the substance instead of the ticket (ADR ENG-5)`,
            ).toEqual([]);
        });
    });

    // ─── L. Domain code disables a mutant per line, mutator and reason (ADR TST-4)
    describe("domain code disables Stryker only per line, with mutators and a reason", () => {
        const strykerDirective = /\bStryker\s+(?:disable|restore)\b/i;
        const allowedDirective =
            /^\/\/ Stryker disable next-line ([A-Z][A-Za-z]*(?:,[A-Z][A-Za-z]*)*): \S/;

        // Stryker lowercases mutator names, so "All" disables every mutator.
        function isAllowed(comment: string): boolean {
            if (!strykerDirective.test(comment)) {
                return true;
            }
            const mutators = allowedDirective.exec(comment)?.[1];
            return (
                mutators !== undefined &&
                !mutators
                    .split(",")
                    .some((mutator) => mutator.toLowerCase() === "all")
            );
        }

        it.each([
            "// Stryker disable next-line EqualityOperator: <= and < agree at 0",
            "// Stryker disable next-line ConditionalExpression,BlockStatement: the guard only skips work",
            "// the gate counts every mutant Stryker reports",
        ])("allows %j", (comment) => {
            expect(isAllowed(comment)).toBe(true);
        });

        it.each([
            "// Stryker disable all",
            "// Stryker disable next-line all: too noisy",
            "// Stryker disable EqualityOperator: until the restore below",
            "// Stryker restore all",
            "// Stryker disable next-line EqualityOperator",
            "// Stryker disable next-line EqualityOperator:",
            "// Stryker disable next-line EqualityOperator: ",
            "/* Stryker disable next-line EqualityOperator: block comment */",
            "// stryker disable next-line EqualityOperator: lower case",
            "// Stryker disable next-line All: Stryker reads mutator names in any case",
            "// Stryker disable next-line EqualityOperator,ALL: hidden in a list",
        ])("rejects %j", (comment) => {
            expect(isAllowed(comment)).toBe(false);
        });

        // Parses every domain file, so it gets the timeout of the scan above.
        it("no domain file disables Stryker in another form", () => {
            const offenders = listSourceFiles()
                .filter(isDomainFile)
                .flatMap((file) =>
                    commentsIn(file)
                        .filter((comment) => !isAllowed(comment.text))
                        .map((comment) => `${file}:${comment.line}`),
                );
            expect(
                offenders,
                `write "// Stryker disable next-line <Mutator>[,<Mutator>]: <reason>"; ` +
                    `block-wide, file-wide and "all" disables are not allowed (ADR TST-4)`,
            ).toEqual([]);
        }, 60_000);
    });

    // ─── M. "Numbered when it starts at an actor" is written once (ADR ARC-7)
    // `ActivitySequence` asks `isNumberedActivity(sourceType)`; a second site
    // that asks whether an activity's source is an actor restates the rule.
    // A raw scan, so an alias slips past; it catches the form in which the
    // rule used to be restated. A bare `isActor(source)`, as in the modeling
    // rules, judges an element, not an activity, and passes.
    describe("the numbered-activity rule is written once", () => {
        const sourceIsActor =
            /isActor\(\s*[^)]*(\.source\b|\[\s*["']source["']\s*\])/;

        it.each([
            "isActor(activity.source)",
            "isActor(element.source as Shape)",
            'isActor(activity["source"])',
            "isActor( connection.source )",
            "isActor(\n    activity.source,\n)",
        ])("rejects %j", (code) => {
            expect(sourceIsActor.test(code)).toBe(true);
        });

        it.each([
            "isActor(source)",
            "isActor({ type: sourceType })",
            "isActor(activity.sourceRef)",
            "isActor(target) && activity.source",
        ])("allows %j", (code) => {
            expect(sourceIsActor.test(code)).toBe(false);
        });

        // The whole file, not line by line, so a Prettier-wrapped call is
        // caught too.
        it("no source file asks whether an activity's source is an actor", () => {
            const offenders = listSourceFiles().flatMap((file) => {
                const source = readSource(file);
                return [...source.matchAll(new RegExp(sourceIsActor, "g"))].map(
                    (match) =>
                        `${file}:${source.slice(0, match.index).split("\n").length} → ${match[0]}`,
                );
            });
            expect(
                offenders,
                `ask isNumberedActivity(sourceType) or shownSequenceNumber ` +
                    `from story/domain/activitySequence instead (ADR ARC-7)`,
            ).toEqual([]);
        });
    });

    // ─── N. No `any` in domain code (ADR ARC-9) ─────────────────────────────
    // The domain is where invariants are typed; an `any` there switches the
    // compiler off for exactly the code that is cheapest to type.
    describe("no any in domain code", () => {
        it.each([
            "let host: any;",
            "const icon = value as any;",
            "function attach(attachers: any[]) {}",
            "type Fields = Record<string, any>;",
            "const element = <any>shape;",
            "class Element { host: any }",
            "function read(): Promise<any> { return load(); }",
        ])("rejects %j", (code) => {
            expect(anyTypeSites(code)).toBeGreaterThan(0);
        });

        it.each([
            "// any value is accepted here",
            "/** Keeps any recorded value. */ function keep() {}",
            'const text = "cast it as any";',
            "const anyValue: unknown = read();",
            "type Option = { any: boolean };",
            "const many: number[] = [];",
        ])("allows %j", (code) => {
            expect(anyTypeSites(code)).toBe(0);
        });

        it("counts every any in a file", () => {
            expect(anyTypeSites("let a: any;\nlet b: any[];")).toBe(2);
        });

        // Parses every domain file, so it gets the timeout of rule K's scan.
        it("no domain file adds an any", () => {
            const found = sitesPerFile(
                listSourceFiles().filter(isDomainFile),
                anyTypeSites,
            );
            expect(
                grownOffenders(found, ANY_IN_DOMAIN_RATCHET),
                `type the value with a domain type, or with unknown and a ` +
                    `narrowing guard (ADR ARC-9)`,
            ).toEqual([]);
        }, 60_000);

        it("lowers the frozen sites once an any is gone", () => {
            const found = sitesPerFile(
                listSourceFiles().filter(isDomainFile),
                anyTypeSites,
            );
            expect(
                shrunkOffenders(found, ANY_IN_DOMAIN_RATCHET),
                `lower or remove the entry, so the ratchet holds what is ` +
                    `left (ADR ARC-9)`,
            ).toEqual([]);
        }, 60_000);
    });

    // ─── O. Element types are composed and parsed in story/domain (ADR ARC-9)
    // An element type is the prefix plus an icon name; every site that builds
    // or takes it apart by hand restates its form. `is()` compares the whole
    // type, so it can never test an actor or a work object.
    describe("no element type composed or parsed by hand outside story/domain", () => {
        it.each([
            "`${ElementType.ACTOR}${actorType}`",
            "`${elementType}${name}`",
            "ElementType.WORK_OBJECT + iconName",
            "iconName + ElementType.ACTOR",
            '"domainStory:" + iconName',
            "`domainStory:${iconName}`",
            'type.replace(/^domainStory:/, "")',
            'actor.replace(ElementType.ACTOR, "")',
            "type.startsWith(ElementType.WORK_OBJECT)",
            'type.startsWith("domainStory:textAnnotation")',
            "type.split(ElementType.ACTOR)",
            "type.slice(ElementType.ACTOR.length)",
            'type.slice("domainStory:actor".length)',
            "/:activity$/.test(type)",
            "/:actor/.test(element.type)",
            "/^domainStory:group/.exec(type)",
            "type.match(/^domainStory:workObject/)",
            "type.search(/:textAnnotation/)",
            "is(element, ElementType.ACTIVITY)",
            "!is(event.element, ElementType.GROUP)",
        ])("rejects %j", (code) => {
            expect(handBuiltElementTypeSites(code)).toBeGreaterThan(0);
        });

        it.each([
            "type === ElementType.ACTOR",
            "iconNameOf(element.type)",
            "isActor(element)",
            "this.is(element)",
            "export function is(element: Element, type: string)",
            "`${prefix}${name}`",
            "`domainStory-${group}${name}`",
            'label.replace(/\\s+/g, " ")',
            'source.startsWith("data:")',
            "/^data:/.test(source)",
            "label.match(/\\s+/g)",
            "/:\\d+$/.test(position)",
            "/actor/.test(description)",
            "ElementType.ACTOR",
            "count + 1",
        ])("allows %j", (code) => {
            expect(handBuiltElementTypeSites(code)).toBe(0);
        });

        it("derives its patterns from the enum name its declaring file states", () => {
            expect(ELEMENT_TYPE_ENUM).toBe("ElementType");
            expect(
                handBuiltElementTypeSites("`${ElementType.ACTOR}${iconName}`"),
            ).toBeGreaterThan(0);
        });

        it("reads the name of the exported enum", () => {
            expect(
                declaredEnumName(
                    'const a = 1;\nexport enum Fruit {\n    APPLE = "apple",\n}',
                ),
            ).toBe("Fruit");
            expect(() => declaredEnumName("enum Fruit {}")).toThrow();
        });

        it("counts every site in a file", () => {
            expect(
                handBuiltElementTypeSites(
                    "is(a, ElementType.GROUP);\nis(b, ElementType.ACTIVITY);",
                ),
            ).toBe(2);
        });

        const outsideStoryDomain = (): string[] =>
            listSourceFiles().filter(
                (file) => !file.startsWith("src/story/domain/"),
            );

        it("no file outside story/domain adds a hand-built element type", () => {
            const found = sitesPerFile(
                outsideStoryDomain(),
                handBuiltElementTypeSites,
            );
            expect(
                grownOffenders(found, HAND_BUILT_ELEMENT_TYPE_RATCHET),
                `compose or parse the element type in story/domain and ask ` +
                    `it from here; test an element with ` +
                    `story/domain/elementPredicates instead of is() (ADR ARC-9)`,
            ).toEqual([]);
        });

        it("lowers the frozen sites once a hand-built element type is gone", () => {
            const found = sitesPerFile(
                outsideStoryDomain(),
                handBuiltElementTypeSites,
            );
            expect(
                shrunkOffenders(found, HAND_BUILT_ELEMENT_TYPE_RATCHET),
                `lower or remove the entry, so the ratchet holds what is ` +
                    `left (ADR ARC-9)`,
            ).toEqual([]);
        });
    });

    // ─── O, type-aware half. No element type is compared whole (ADR ARC-9) ──
    // The raw half sees only the source, so a whole element type held against
    // a string passed it in every form but `is()`. Such a test misses an
    // element whose type carries a suffix; the checker sees both sides.
    describe("no element type compared whole outside the element type module", () => {
        const ELEMENT_TYPE_HINT =
            `ask elementTypeOf, iconNameOf or refersToIcon from ` +
            `story/domain/elementTypes, or a predicate (ADR ARC-9)`;

        const CANARY_ELEMENT_TYPES = [
            "export enum ElementType {",
            '    ACTIVITY = "domainStory:activity",',
            '    ACTOR = "domainStory:actor",',
            '    WORK_OBJECT = "domainStory:workObject",',
            '    GROUP = "domainStory:group",',
            "}",
            "export type ElementTypeWithIcon = ElementType.ACTOR | ElementType.WORK_OBJECT;",
            "export declare function composeType<E extends ElementTypeWithIcon>(elementType: E, iconName: string): `${E}${string}`;",
            "export declare function elementTypeOf(type: string | undefined): ElementType | undefined;",
        ].join("\n");

        const CANARY_IMPORT =
            'import { ElementType, composeType, elementTypeOf } from "../story/domain/elementTypes";\n';

        const REJECTED: Record<string, readonly [string, string]> = {
            "an element type compared with a string": [
                "compare",
                "export const isActor = (type: string): boolean => type === ElementType.ACTOR;",
            ],
            "a string compared with a literal in the namespace": [
                "compare",
                'export const isGroup = (type: string | undefined): boolean => "domainStory:group" !== type;',
            ],
            "an element type compared with an element record's type": [
                "compare",
                "declare const record: { type: `${ElementType.WORK_OBJECT}${string}` };\nexport const isBare = (): boolean => record.type === ElementType.WORK_OBJECT;",
            ],
            "an element type compared with an untyped diagram-js property": [
                "compare",
                "declare const shape: { id: string } & Record<string, any>;\nexport const isGroup = (): boolean => shape.type === ElementType.GROUP;",
            ],
            "an element type compared with an unknown value": [
                "compare",
                "export const isActor = (type: unknown): boolean => ElementType.ACTOR === type;",
            ],
            "a switch on a string with an element type case": [
                "case",
                "export function sizeOf(type: string): number { switch (type) { case ElementType.ACTOR: return 75; default: return 0; } }",
            ],
            "a string looked up among element types": [
                "lookup",
                "const WITH_ICON: ReadonlySet<ElementType> = new Set([ElementType.ACTOR, ElementType.WORK_OBJECT]);\nexport const hasIcon = (type: string): boolean => WITH_ICON.has(type);",
            ],
            "an element type searched in a string": [
                "substring",
                "export const namesType = (name: string, type: ElementType): boolean => name.includes(type);",
            ],
            "a table keyed by element types read with a string": [
                "index",
                "declare const SIZE: Record<ElementType, number>;\nexport const sizeOf = (type: string): number => SIZE[type];",
            ],
            "a table that any string may key built from element types": [
                "table",
                "export const SIZE: Record<string, number> = { [ElementType.ACTOR]: 75 };",
            ],
            "an untyped table built from element types": [
                "table",
                "export const SIZE = { [ElementType.GROUP]: 300 };",
            ],
        };

        const ALLOWED: Record<string, string> = {
            "the element type of a type compared with an element type":
                "export const isActor = (type: string): boolean => elementTypeOf(type) === ElementType.ACTOR;",
            "a switch on the element type of a type":
                "export function sizeOf(type: string): number { switch (elementTypeOf(type)) { case ElementType.ACTOR: return 75; default: return 0; } }",
            "a string compared with a composed type":
                "export const showsIcon = (type: string, iconName: string): boolean => type === composeType(ElementType.ACTOR, iconName);",
            "a string compared with a string outside the namespace":
                'export const forActors = (category: string): boolean => category === "actor";',
            "a string compared with a string":
                "export const differs = (offered: string, current: string | undefined): boolean => offered !== current;",
            "an element type compared with an element type":
                "export const isActor = (elementType: ElementType): boolean => elementType === ElementType.ACTOR;",
            "a table keyed by element types read with an element type":
                "export const SIZE: Record<ElementType, number> = { [ElementType.ACTIVITY]: 0, [ElementType.ACTOR]: 75, [ElementType.WORK_OBJECT]: 75, [ElementType.GROUP]: 300 };\nexport const sizeOf = (type: string): number => SIZE[elementTypeOf(type) ?? ElementType.GROUP];",
            "an icon name searched in a string":
                "export const namesIcon = (name: string, iconName: string): boolean => name.includes(iconName);",
        };

        const canaryFile = (name: string): string =>
            `src/canary/${name.replaceAll(" ", "-")}.ts`;

        let canarySites: readonly string[] = [];

        beforeAll(() => {
            const files: Record<string, string> = {
                [ELEMENT_TYPE_ENUM_FILE]: CANARY_ELEMENT_TYPES,
            };
            for (const [name, [, code]] of Object.entries(REJECTED)) {
                files[canaryFile(name)] = CANARY_IMPORT + code;
            }
            for (const [name, code] of Object.entries(ALLOWED)) {
                files[canaryFile(name)] = CANARY_IMPORT + code;
            }
            canarySites = wholeElementTypeComparisons(
                canaryProgram(files, { lib: ["lib.es2021.d.ts"] }),
                CANARY_ROOT,
                (file) => file.startsWith("src/canary/"),
            );
        });

        const formsIn = (file: string): string[] =>
            canarySites
                .filter((site) => site.startsWith(`${file}:`))
                .map((site) => site.slice(site.lastIndexOf(" ") + 1));

        it.each(Object.entries(REJECTED))("rejects %s", (name, [form]) => {
            expect(formsIn(canaryFile(name))).toEqual([form]);
        });

        it.each(Object.keys(ALLOWED))("allows %s", (name) => {
            expect(formsIn(canaryFile(name))).toEqual([]);
        });

        it("names the file and line of each site", () => {
            expect(canarySites).toContain(
                `${canaryFile("an element type compared with a string")}:2 compare`,
            );
        });

        it("leaves the element type module out", () => {
            expect(
                canarySites.filter((site) =>
                    site.startsWith(ELEMENT_TYPE_ENUM_FILE),
                ),
            ).toEqual([]);
        });

        // Builds a Program over every production file, so it gets the
        // timeout of rule K's scan.
        it("no production file compares a whole element type with a string", () => {
            const sourceFiles = new Set(listSourceFiles());
            expect(
                wholeElementTypeComparisons(
                    productionProgram(),
                    REPO_ROOT,
                    (file) => sourceFiles.has(file),
                ),
                ELEMENT_TYPE_HINT,
            ).toEqual([]);
        }, 60_000);
    });

    // ─── P. No lookup on the global document (ADR ARC-9) ────────────────────
    // A page may hold several clients (ADR ARC-5); a lookup on the global
    // document finds another client's element as readily as its own.
    describe("no lookup on the global document in production code", () => {
        it.each([
            'document.getElementById("autocomplete-list")',
            'document.getElementsByClassName("djs-direct-editing-parent")',
            'document.getElementsByTagName("svg")',
            'document.querySelector(".djs-container")',
            'document.querySelectorAll("svg")',
            "document.dispatchEvent(event)",
            'document.body.querySelector(".djs-popup")',
            'window.document.getElementById("list")',
            'document\n    .getElementById("list")',
        ])("rejects %j", (code) => {
            expect(globalDocumentLookups(code)).toBeGreaterThan(0);
        });

        it.each([
            'container.querySelector(".djs-popup")',
            'canvas.getContainer().getElementsByClassName("djs-label")',
            'this.document.querySelector("svg")',
            'parsedDocument.querySelector("svg")',
            'document.createElement("div")',
            "document.body.appendChild(mount)",
            'document.addEventListener("keydown", onKey)',
        ])("allows %j", (code) => {
            expect(globalDocumentLookups(code)).toBe(0);
        });

        it("no production file adds a lookup on the global document", () => {
            const found = sitesPerFile(
                listSourceFiles(),
                globalDocumentLookups,
            );
            expect(
                grownOffenders(found, GLOBAL_DOCUMENT_LOOKUP_RATCHET),
                `look the element up under canvas.getContainer(), or keep ` +
                    `the reference to the element you created (ADR ARC-9)`,
            ).toEqual([]);
        });

        it("lowers the frozen sites once a lookup is gone", () => {
            const found = sitesPerFile(
                listSourceFiles(),
                globalDocumentLookups,
            );
            expect(
                shrunkOffenders(found, GLOBAL_DOCUMENT_LOOKUP_RATCHET),
                `lower or remove the entry, so the ratchet holds what is ` +
                    `left (ADR ARC-9)`,
            ).toEqual([]);
        });
    });

    // ─── Q. No package import in a service layer (ADRs ARC-1, ARC-9) ────────
    // Rule D for every feature: a service that names diagram-js cannot be
    // tested with its ports replaced (ADR TST-5).
    describe("no package import in any feature's service layer", () => {
        it.each([
            'import CommandStack from "diagram-js/lib/command/CommandStack";',
            'import type { Injector } from "didi";',
            'const svg = await import("tiny-svg");',
            'export { assign } from "min-dash";',
        ])("rejects %j", (code) => {
            expect(packageImports(code)).not.toEqual([]);
        });

        it.each([
            'import { LabelDictionary } from "../domain/LabelDictionary";',
            'import type { IconPort } from "./ports/IconPort";',
            'export { EgonClient } from "./EgonClient";',
        ])("allows %j", (code) => {
            expect(packageImports(code)).toEqual([]);
        });

        const servicePackageImports = (): Record<string, number> =>
            tally(
                listSourceFiles()
                    .filter(isServiceFile)
                    .flatMap((file) =>
                        packageImports(readSource(file)).map(
                            (specifier) => `${file} → ${specifier}`,
                        ),
                    )
                    .filter(
                        (entry) =>
                            !SERVICE_PACKAGE_IMPORT_EXCEPTIONS.includes(entry),
                    ),
            );

        it("no service file adds a package import", () => {
            expect(
                grownOffenders(
                    servicePackageImports(),
                    tally(SERVICE_PACKAGE_IMPORT_RATCHET),
                ),
                `reach the framework through a port in the feature's ` +
                    `domain/ports, implemented in infrastructure (ADR ARC-9)`,
            ).toEqual([]);
        });

        it("removes the frozen entry once a package import is gone", () => {
            expect(
                shrunkOffenders(
                    servicePackageImports(),
                    tally(SERVICE_PACKAGE_IMPORT_RATCHET),
                ),
                `remove the entry, so the ratchet holds what is left ` +
                    `(ADR ARC-9)`,
            ).toEqual([]);
        });
    });

    // ─── R. A long file may not grow (ADR ARC-9) ────────────────────────────
    // A file over the limit holds more than one responsibility; it is split
    // along one before anything is added to it.
    describe("a file over the line limit may not grow", () => {
        it.each([
            ["", 0],
            ["const a = 1;", 1],
            ["const a = 1;\n", 1],
            ["const a = 1;\nconst b = 2;", 2],
            ["const a = 1;\n\nconst b = 2;\n", 3],
        ])("counts %j as %i lines", (source, lines) => {
            expect(lineCount(source)).toBe(lines);
        });

        const productionLineCounts = (): Record<string, number> =>
            Object.fromEntries(
                listSourceFiles().map((file) => [
                    file,
                    lineCount(readSource(file)),
                ]),
            );

        it("no new production file exceeds the limit", () => {
            const offenders = Object.entries(productionLineCounts())
                .filter(
                    ([file, lines]) =>
                        !(file in LONG_FILE_RATCHET) && lines > LONG_FILE_LIMIT,
                )
                .map(([file, lines]) => `${file}: ${lines} lines`);
            expect(
                offenders,
                `split the file along a responsibility to at most ` +
                    `${LONG_FILE_LIMIT} lines (ADR ARC-9)`,
            ).toEqual([]);
        });

        it("no long file grows", () => {
            const lineCounts = productionLineCounts();
            const offenders = Object.entries(LONG_FILE_RATCHET)
                .filter(([file, frozen]) => (lineCounts[file] ?? 0) > frozen)
                .map(
                    ([file, frozen]) =>
                        `${file}: ${lineCounts[file]} lines (frozen at ${frozen})`,
                );
            expect(
                offenders,
                `move a responsibility out of the file before adding to it ` +
                    `(ADR ARC-9)`,
            ).toEqual([]);
        });

        it("removes a long file from the list once it is within the limit", () => {
            const lineCounts = productionLineCounts();
            const offenders = Object.keys(LONG_FILE_RATCHET)
                .filter((file) => (lineCounts[file] ?? 0) <= LONG_FILE_LIMIT)
                .map((file) => `${file}: ${lineCounts[file] ?? 0} lines`);
            expect(
                offenders,
                `remove the entry, so the file is held to the limit like ` +
                    `every other (ADR ARC-9)`,
            ).toEqual([]);
        });
    });

    // ─── S. One order prepares a story document (ADR DOC-2) ─────────────────
    // The parser, the repair rules and group nesting are the steps of
    // `prepareStoryDocument`; a second caller would state their order again.
    // Expecting exactly that one importer also proves the scan resolves.
    describe("only prepareStoryDocument runs the steps of preparing a story document", () => {
        const preparation = "src/story/domain/storyDocumentPreparation.ts";

        it.each([
            "src/story/domain/egnParser",
            "src/story/domain/importRepair",
            "src/story/domain/groupNesting",
        ])("only storyDocumentPreparation.ts imports %s", (step) => {
            const importers = listSourceFiles().filter((file) =>
                importedModules(readSource(file)).some(
                    (specifier) => resolveSpecifier(file, specifier) === step,
                ),
            );
            expect(
                importers,
                `call prepareStoryDocument or assertImportable from ` +
                    `story/domain/storyDocumentPreparation instead (ADR DOC-2)`,
            ).toEqual([preparation]);
        });
    });

    // ─── T. Only the import changes the document a session shows (ADR ARC-6)
    // The swap and the apply in place are the import's own steps, not a
    // strategy another service may run: a second caller would show a
    // document past the rehearsal and the import's rules for a rejection.
    // Holding a session still is the import's step before it draws in
    // place, and only the import reopens the interaction it suspends
    // (ADR EDT-7). Expecting exactly the import also proves the scan finds
    // it.
    describe("only the import holds still, draws in place, promotes or announces a session", () => {
        const SESSION_CHANGE =
            /\.\s*(?:holdStill|drawInPlace|promote|announce)\s*\(/;

        it("only ImportTransaction.ts calls holdStill, drawInPlace, promote or announce on the session port", () => {
            const callers = listSourceFiles().filter(
                (file) =>
                    isServiceFile(file) &&
                    SESSION_CHANGE.test(readSource(file)),
            );
            expect(
                callers,
                `run an import through ImportTransaction instead (ADR ARC-6)`,
            ).toEqual(["src/modeler/service/ImportTransaction.ts"]);
        });
    });

    // ─── U. Group membership has one applier (ADR ARC-7) ────────────────────
    // `DomainStoryUpdater` tells its own membership moves from a user action
    // by a private guard. A second interceptor that moved elements between
    // containers would be a user action to it, and the two would need hint
    // flags on the command context again to tell each other apart.
    describe("only DomainStoryUpdater moves an element between containers", () => {
        const applier =
            "src/modeler/infrastructure/updater/DomainStoryUpdater.ts";
        // The modeling calls and the commands behind them: either path moves
        // an element into another container.
        const membershipMove =
            /\.\s*(?:move(?:Shape|Connection|Elements)\s*\(|execute\s*\(\s*["'`](?:shape|connection|elements)\.move["'`])/;

        it.each([
            "this.modeling.moveShape(member, NO_MOVE, group)",
            "modeling.moveConnection(link, delta, background)",
            "this.modeling\n    .moveShape(member, NO_MOVE)",
            "modeling.moveShape (shape, delta)",
            "modeling.moveElements([shape], delta, group)",
            "this.modeling\n    .moveElements(members, NO_MOVE, background)",
            "commandStack.execute('shape.move', context)",
            'this.commandStack.execute(\n    "elements.move",\n    context,\n)',
            "commandStack.execute(`connection.move`, context)",
        ])("rejects %j", (code) => {
            expect(membershipMove.test(code)).toBe(true);
        });

        it.each([
            "function moveShape(shape: Shape) {}",
            "this.moveShapeBy(shape)",
            'this.preExecute("elements.move", (event) => land(event))',
            'eventBus.on("commandStack.shape.move.postExecute", fn)',
            'commandStack.execute("shape.resize", context)',
        ])("allows %j", (code) => {
            expect(membershipMove.test(code)).toBe(false);
        });

        // The whole file, not line by line, so a Prettier-wrapped call is
        // caught too.
        it("no other infrastructure file moves an element", () => {
            const offenders = listSourceFiles()
                .filter((file) => file.includes("/infrastructure/"))
                .filter((file) => file !== applier)
                .flatMap((file) => {
                    const source = readSource(file);
                    return [
                        ...source.matchAll(new RegExp(membershipMove, "g")),
                    ].map(
                        (match) =>
                            `${file}:${source.slice(0, match.index).split("\n").length} → ${match[0]}`,
                    );
                });
            expect(
                offenders,
                `group membership has one applier; a second path would ` +
                    `need hint flags again (ADR ARC-7)`,
            ).toEqual([]);
        });

        it("still finds the applier's own moves", () => {
            expect(readSource(applier)).toMatch(membershipMove);
        });
    });

    // ─── V. Domain types are not formed like diagram-js (ADR ARC-7) ─────────
    // Domain code takes snapshots in which a connection names its ends by
    // id. A domain type with diagram-js's links between elements invites
    // passing diagram-js elements in, which the import-based purity rule
    // cannot see: the type imports nothing.
    describe("no domain type declares a field of diagram-js's element graph", () => {
        it.each([
            "interface Element { incoming: Connection[] }",
            "interface Element { readonly outgoing?: readonly Connection[] }",
            "type Shape = { host: Shape | undefined };",
            "interface Shape { attachers: Shape[] }",
            "interface Label { labelTarget?: Element }",
            'interface Quoted { "incoming": string[] }',
            "class Node { outgoing: Edge[] = []; }",
            "class Holder { constructor(private readonly host: Shape) {} }",
            "function walk(): { incoming: string[] } { return read(); }",
        ])("rejects %j", (code) => {
            expect(elementGraphFields(code)).toHaveLength(1);
        });

        it.each([
            "interface Activity { readonly sourceId: string; readonly targetId: string }",
            "interface Member { readonly parent?: string }",
            "interface Placed { readonly contents: readonly Placed[] }",
            "const host = readHost();",
            "function attach(host: Shape) {}",
            "class Holder { constructor(host: Shape) {} }",
            "const element = { incoming: [] };",
            "element.outgoing.forEach(visit);",
            "// the host never sees incoming connections",
            'const field = "labelTarget";',
        ])("allows %j", (code) => {
            expect(elementGraphFields(code)).toEqual([]);
        });

        it("names the line of each field", () => {
            expect(
                elementGraphFields(
                    "interface Element {\n    incoming: string[];\n    outgoing: string[];\n}",
                ),
            ).toEqual(["2 → incoming", "3 → outgoing"]);
        });

        // Parses every domain file, so it gets the timeout of rule K's scan.
        it("no domain type declares one", () => {
            const offenders = listSourceFiles()
                .filter(isDomainFile)
                .flatMap((file) =>
                    elementGraphFields(readSource(file)).map(
                        (field) => `${file}:${field}`,
                    ),
                );
            expect(
                offenders,
                `remove the field: name a connection's ends by id, such as ` +
                    `sourceId and targetId, and let infrastructure build the ` +
                    `snapshot from the element registry (ADR ARC-7)`,
            ).toEqual([]);
        }, 60_000);
    });

    // ─── W. No command mirrors the canvas into the record (ADR ARC-4) ───────
    // The export projects position, size, group, ends and waypoints from the
    // canvas. A command that wrote them into the live element record as
    // well would keep a second copy that nothing reads, and a reader that
    // trusted it would go stale with the next command that forgot it.
    describe("no command writes a field the canvas holds into the live element record", () => {
        it.each([
            "businessObject.source = source.id;",
            "semantic.target = swapSource?.id;",
            "businessObject.waypoints = copyWaypoints(newWaypoints);",
            'element.businessObject["parent"] = group.id;',
            "businessObject.x ??= shape.x;",
            "delete businessObject.parent;",
            "delete shape.businessObject['width'];",
            'assign(businessObject, pick(shape, ["x", "y"]));',
            'assign(businessObject, pick(shape, ["height", "width"]));',
            "assign(businessObject, {\n    parent: shape.parent.id,\n});",
            "assign(businessObject, { waypoints: this.copyWaypoints(connection) });",
            "Object.assign(element.businessObject, { name, x: 1 });",
        ])("rejects %j", (code) => {
            expect(canvasHeldWrites(code)).toHaveLength(1);
        });

        it.each([
            "businessObject.name = context.newLabel;",
            "elements[index].businessObject.number = change.after;",
            "delete businessObject.number;",
            "semantic.pickedColor = context.newColor;",
            "assign(attrs.businessObject, { id: attrs.id });",
            "assign(newShapeData, { name: oldShape.businessObject.name });",
            "assign(businessObject, { name: shape.x });",
            "const x = businessObject.x;",
            "if (businessObject.parent === group.id) return;",
            "businessObject.xOffset = 3;",
            "connection.waypoints = cropped;",
            "const shape = create({ businessObject: record, x: element.x });",
        ])("allows %j", (code) => {
            expect(canvasHeldWrites(code)).toEqual([]);
        });

        it("names the line of each write", () => {
            expect(
                canvasHeldWrites(
                    "const a = 1;\nbusinessObject.x = 2;\ndelete businessObject.parent;",
                ),
            ).toEqual(["2 → an assignment", "3 → a delete"]);
        });

        it("no file outside the domain writes one", () => {
            const offenders = listSourceFiles()
                .filter((file) => !isDomainFile(file))
                .flatMap((file) =>
                    canvasHeldWrites(readSource(file)).map(
                        (write) => `${file}:${write}`,
                    ),
                );
            expect(
                offenders,
                `the export takes these fields from the canvas; write the ` +
                    `canvas element through a diagram-js command instead ` +
                    `(ADR ARC-4, ADR DOC-3)`,
            ).toEqual([]);
        });
    });

    // ─── X. One module listens on the event bus (ADR ARC-10) ─────────────────
    // diagram-js reads a listener's return value as "stop this event", and
    // `false` as "cancel it". The listener module discards the value, so a
    // forwarding arrow such as `() => clipboard.clear()` cannot skip
    // `Canvas._clear` or a host's listener. A registration past it would
    // bring that back without a trace.
    describe("no listener is registered on the event bus outside its module", () => {
        it.each([
            [
                'eventBus.on("diagram.clear", () => clipboard.clear());',
                "eventBus.on",
            ],
            [
                'this.eventBus.on(\n    "selection.changed",\n    notify,\n);',
                "eventBus.on",
            ],
            ['eventBus.once(["a", "b"], teardown);', "eventBus.once"],
            ['eventBus.on<Payload>("a", 500, listener);', "eventBus.on"],
            ['session.eventBus.on("diagram.destroy", destroy);', "eventBus.on"],
            ['injector.get("eventBus").on("error", handle);', "eventBus.on"],
            ['this.eventBus(diagram).on("error", handle);', "eventBus.on"],
            [
                'diagram.get<EventBus>("eventBus").once("diagram.clear", reset);',
                "eventBus.once",
            ],
            [
                "class Numbering extends CommandInterceptor {}",
                "extends CommandInterceptor",
            ],
            [
                'import CommandInterceptor from "diagram-js/lib/command/CommandInterceptor";',
                "imports CommandInterceptor",
            ],
        ])("rejects %j", (code, what) => {
            expect(directBusRegistrations(code)).toEqual([`1 → ${what}`]);
        });

        it.each([
            'listen(eventBus, "diagram.clear", () => clipboard.clear());',
            'listenOnce(eventBus, ["a", "b"], teardown);',
            "class Numbering extends QuietCommandInterceptor {}",
            "keyboard.addListener(onKey);",
            'this.addRule("connection.create", canConnect);',
            'popupMenu.on("x");',
            'element.addEventListener("input", onInput);',
            'eventBus.fire("dst.config.changed", {});',
            'eventBus.off("selection.changed", notify);',
            'diagram.get<Canvas>("canvas").on("x");',
            "// eventBus.on(",
            'const name = "eventBus.on(";',
        ])("allows %j", (code) => {
            expect(directBusRegistrations(code)).toEqual([]);
        });

        it("names the line of each site", () => {
            expect(
                directBusRegistrations(
                    'const a = 1;\neventBus.on("a", f);\neventBus.once("b", g);',
                ),
            ).toEqual(["2 → eventBus.on", "3 → eventBus.once"]);
        });

        // Parses every source file, so it gets the timeout of rule K's scan.
        it("no file but the listener module registers on the event bus", () => {
            const offenders = listSourceFiles()
                .filter((file) => file !== EVENT_BUS_LISTENERS)
                .flatMap((file) =>
                    directBusRegistrations(readSource(file)).map(
                        (site) => `${file}:${site}`,
                    ),
                );
            expect(
                offenders,
                `register through listen() or listenOnce(), or extend ` +
                    `QuietCommandInterceptor, from ` +
                    `shared/infrastructure/eventBusListeners; stop or cancel ` +
                    `an event with event.stopPropagation() or ` +
                    `event.preventDefault() (ADR ARC-10)`,
            ).toEqual([]);
        }, 60_000);

        it("still finds the listener module's own registrations", () => {
            expect(
                directBusRegistrations(readSource(EVENT_BUS_LISTENERS)),
            ).not.toEqual([]);
        });
    });

    // ─── AB. Raw fires and a diagram's lifecycle stay with their owners ─────
    // (ADR ARC-10, ADR ARC-6). `fireBusEvent` and `fireEditorEvent` take only
    // a name the catalogue classifies, and the editor events only with their
    // payload; a raw `fire` or `createEvent` would pass any string. Creating,
    // clearing and destroying a diagram belongs to the owner of the editor
    // sessions: it installs the completing events before any module
    // registers, and reports a stop during a teardown through the
    // teardown's own reporter.
    describe("raw fires and a diagram's lifecycle stay with their owners", () => {
        it.each([
            [
                "this.eventBus.fire('element.changed', { element });",
                "eventBus.fire",
            ],
            ["eventBus.createEvent({});", "eventBus.createEvent"],
            ['creationEventBus?.fire("diagram.destroy");', "eventBus.fire"],
            [
                'session.eventBus\n    .fire("dst.config.changed", {});',
                "eventBus.fire",
            ],
            [
                'diagram.get<EventBus>("eventBus").fire("diagram.clear");',
                "eventBus.fire",
            ],
            [
                'this.eventBus(diagram).fire("dst.config.changed", {});',
                "eventBus.fire",
            ],
        ])("rejects the raw fire %j", (code, what) => {
            expect(rawBusFires(code)).toEqual([`1 → ${what}`]);
        });

        it.each([
            ["new Diagram({", "new Diagram"],
            ["session.diagram.clear();", "diagram.clear"],
            ["diagram?.destroy();", "diagram.destroy"],
            ["() => session.diagram.destroy(),", "diagram.destroy"],
            ["this.getDiagram().destroy();", "diagram.destroy"],
            ["this.diagram().clear();", "diagram.clear"],
        ])("rejects the lifecycle call %j", (code, what) => {
            expect(diagramLifecycleCalls(code)).toEqual([`1 → ${what}`]);
        });

        it.each([
            "this.listeners.clear();",
            "registry.clear();",
            "this.controller.destroy();",
            "this.hostEvents.destroy();",
            "this.previewState.clear();",
            "this.replay(diagram).destroy();",
            "this.popupMenu(diagram).fire('x');",
            "fireBusEvent(eventBus, 'element.changed', { element });",
            "fireEditorEvent(eventBus, 'dst.import.committed', {});",
            "popupMenu.fire('x');",
            "const fire = eventBus.fire.bind(eventBus);",
            "// eventBus.fire('element.changed');",
            'const name = "session.diagram.clear()";',
        ])("allows %j", (code) => {
            expect(rawBusFires(code)).toEqual([]);
            expect(diagramLifecycleCalls(code)).toEqual([]);
        });

        it("names the line of each site", () => {
            expect(
                rawBusFires(
                    'const a = 1;\neventBus.fire("diagram.clear");\neventBus.createEvent({});',
                ),
            ).toEqual(["2 → eventBus.fire", "3 → eventBus.createEvent"]);
            expect(
                diagramLifecycleCalls(
                    "const a = 1;\nnew Diagram({});\ndiagram.clear();",
                ),
            ).toEqual(["2 → new Diagram", "3 → diagram.clear"]);
        });

        // Parses every source file, so it gets the timeout of rule K's scan.
        it("no file but the listener module and the installer fires raw on the event bus", () => {
            const offenders = listSourceFiles()
                .filter((file) => !RAW_BUS_FIRE_MODULES.includes(file))
                .flatMap((file) =>
                    rawBusFires(readSource(file)).map(
                        (site) => `${file}:${site}`,
                    ),
                );
            expect(
                offenders,
                `fire through fireBusEvent() from ` +
                    `shared/infrastructure/eventBusListeners or through ` +
                    `fireEditorEvent(); a new event name goes into ` +
                    `shared/infrastructure/busEvents.ts by its criterion ` +
                    `(ADR ARC-10)`,
            ).toEqual([]);
        }, 60_000);

        it("no file but the session owner creates, clears or destroys a diagram", () => {
            const offenders = listSourceFiles()
                .filter((file) => file !== DIAGRAM_LIFECYCLE_OWNER)
                .flatMap((file) =>
                    diagramLifecycleCalls(readSource(file)).map(
                        (site) => `${file}:${site}`,
                    ),
                );
            expect(
                offenders,
                `create, clear and destroy a diagram through ` +
                    `EditorSessionOwner, which owns the editor sessions ` +
                    `(ADR ARC-6, ADR ARC-10)`,
            ).toEqual([]);
        }, 60_000);

        it("still finds the owners' own sites", () => {
            expect(rawBusFires(readSource(EVENT_BUS_LISTENERS))).not.toEqual(
                [],
            );
            expect(
                diagramLifecycleCalls(readSource(DIAGRAM_LIFECYCLE_OWNER)),
            ).not.toEqual([]);
        });
    });

    // ─── AE. A listener on the page ends with the editor session ────────────
    // (ADR ARC-6). The page outlives every session, and a listener on it
    // keeps whatever it refers to reachable. The label editor's suggestions
    // removed theirs only on the editor's complete or cancel, which a
    // teardown never fires, so a destroyed client stayed reachable from the
    // document. A listener on the page goes through listenOnPage() or names
    // the AbortSignal that ends it, so its end is decided where it begins.
    describe("a listener on the page carries the signal that ends it", () => {
        it.each([
            'document.addEventListener("click", onClick);',
            'document.addEventListener("click", onClick, true);',
            'document.addEventListener("click", onClick, { capture: true });',
            'document.addEventListener("click", onClick, options);',
            'window.addEventListener("resize", onResize, { once: true });',
            'document.body.addEventListener("click", onClick, true);',
            'document.documentElement.addEventListener("keydown", onKey);',
            'container.ownerDocument.addEventListener("keydown", onKey);',
            'this.window?.addEventListener("resize", onResize);',
            'element.ownerDocument.defaultView!.addEventListener("scroll", f);',
            'globalThis.addEventListener("error", onError);',
            'document\n    .addEventListener("click", onClick);',
        ])("rejects %j", (code) => {
            expect(pageListenersWithoutSignal(code)).toEqual([
                "1 → addEventListener on the page",
            ]);
        });

        // min-dom's event.bind, the way diagram-js listens on the document,
        // and an on… handler take no signal at all.
        it.each([
            'domEvent.bind(document, "mousemove", onMove);',
            'domEvent.bind(document, "click", onClick, true);',
            'event.bind(window, "resize", onResize, false);',
            'domEvent.bind(this.container.ownerDocument, "keydown", onKey);',
        ])("rejects %j", (code) => {
            expect(pageListenersWithoutSignal(code)).toEqual([
                "1 → event.bind on the page",
            ]);
        });

        it.each([
            "document.onclick = onClick;",
            "window.onresize = () => position();",
            "document.body.onkeydown = onKey;",
        ])("rejects %j", (code) => {
            expect(pageListenersWithoutSignal(code)).toEqual([
                "1 → on… handler on the page",
            ]);
        });

        it.each([
            'document.addEventListener("click", onClick, { capture: true, signal });',
            'window.addEventListener("resize", onResize, { signal: onThePage.signal });',
            'listenOnPage(eventBus, document, "click", onClick);',
            'editingBox.addEventListener("input", onInput);',
            'mount.addEventListener("click", onClick, true);',
            'request.signal.addEventListener("abort", cancel, { once: true });',
            'document.removeEventListener("click", onClick);',
            '// document.addEventListener("click", onClick);',
            'const code = "document.addEventListener(";',
            'domEvent.bind(container, "click", onClick);',
            "const bound = handler.bind(window);",
            "const scheduled = requestFrame.bind(window, step, 1);",
            "editingBox.oninput = onInput;",
            "const handler = document.onclick;",
            "if (window.onresize === null) position();",
        ])("allows %j", (code) => {
            expect(pageListenersWithoutSignal(code)).toEqual([]);
        });

        it("names the line of each site", () => {
            expect(
                pageListenersWithoutSignal(
                    'const a = 1;\nwindow.addEventListener("resize", f);',
                ),
            ).toEqual(["2 → addEventListener on the page"]);
        });

        // Parses every source file, so it gets the timeout of rule K's scan.
        it("no production file adds a listener to the page without a signal", () => {
            const offenders = listSourceFiles().flatMap((file) =>
                pageListenersWithoutSignal(readSource(file)).map(
                    (site) => `${file}:${site}`,
                ),
            );
            expect(
                offenders,
                `listen through listenOnPage() from ` +
                    `shared/infrastructure/pageListeners, or pass the ` +
                    `signal of an owner the session's teardown releases ` +
                    `(ADR ARC-6)`,
            ).toEqual([]);
        }, 60_000);

        // The type-aware half: a page under another name, an observer, whose
        // callback the page keeps until it is disconnected, a media query
        // list, which lives as long as its window, and a timer that repeats.
        describe("whatever it is called, and for an observer too", () => {
            const REJECTED: Record<string, readonly [string, string]> = {
                "a document held under another name": [
                    'const doc = document;\ndoc.addEventListener("click", () => {});',
                    "addEventListener on the page",
                ],
                "a window held under another name": [
                    'const win = window;\nwin.addEventListener("resize", () => {});',
                    "addEventListener on the page",
                ],
                "the global object held under another name": [
                    'const global = globalThis;\nglobal.addEventListener("error", () => {});',
                    "addEventListener on the page",
                ],
                "self held under another name": [
                    'const me = self;\nme.addEventListener("message", () => {});',
                    "addEventListener on the page",
                ],
                "a document destructured from a window": [
                    'const { document: doc } = window;\ndoc.addEventListener("keydown", () => {});',
                    "addEventListener on the page",
                ],
                "a window destructured from an element's document": [
                    'declare const element: Element;\nconst { defaultView } = element.ownerDocument;\ndefaultView?.addEventListener("scroll", () => {});',
                    "addEventListener on the page",
                ],
                "a document handed in as a parameter": [
                    'export const attach = (target: Document): void =>\n    target.addEventListener("keydown", () => {});',
                    "addEventListener on the page",
                ],
                "a window kept in a field": [
                    'declare const keeper: { readonly view: Window | null };\nkeeper.view?.addEventListener("resize", () => {});',
                    "addEventListener on the page",
                ],
                "a body held under another name": [
                    'const body = document.body;\nbody.addEventListener("click", () => {});',
                    "addEventListener on the page",
                ],
                "a root element destructured from a document": [
                    'const { documentElement: root } = document;\nroot.addEventListener("keydown", () => {});',
                    "addEventListener on the page",
                ],
                "the global addEventListener": [
                    'addEventListener("resize", () => {});',
                    "addEventListener on the page",
                ],
                "an on… handler on a window under another name": [
                    "const win = window;\nwin.onresize = () => {};",
                    "on… handler on the page",
                ],
                "a global on… handler": [
                    "onresize = () => {};",
                    "on… handler on the page",
                ],
                "event.bind on a document under another name": [
                    'declare const domEvent: {\n    bind(target: EventTarget, type: string, listener: () => void): void;\n};\nconst doc = document;\ndomEvent.bind(doc, "click", () => {});',
                    "event.bind on the page",
                ],
                "a listener on a media query list": [
                    'matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {});',
                    "addEventListener on a media query list",
                ],
                "a listener on a media query list held under another name": [
                    'const wide = window.matchMedia("(min-width: 600px)");\nwide.addEventListener("change", () => {});',
                    "addEventListener on a media query list",
                ],
                "a media query list's addListener": [
                    'matchMedia("print").addListener(() => {});',
                    "addListener on a media query list",
                ],
                "a media query list's onchange": [
                    'matchMedia("print").onchange = () => {};',
                    "on… handler on a media query list",
                ],
                "a MutationObserver": [
                    "new MutationObserver(() => {}).observe(document.body, { childList: true });",
                    "new MutationObserver",
                ],
                "a ResizeObserver": [
                    "export const observer = new ResizeObserver(() => {});",
                    "new ResizeObserver",
                ],
                "an IntersectionObserver": [
                    "export const observer = new IntersectionObserver(() => {});",
                    "new IntersectionObserver",
                ],
                "an observer reached through an element's window": [
                    "declare const element: Element;\nconst Observer = element.ownerDocument.defaultView!.ResizeObserver;\nexport const observer = new Observer(() => {});",
                    "new ResizeObserver",
                ],
                "a repeating timer": [
                    "setInterval(() => {}, 1000);",
                    "setInterval",
                ],
                "a repeating timer on a window": [
                    "window.setInterval(() => {}, 1000);",
                    "setInterval",
                ],
                "a repeating timer on the global object": [
                    "globalThis.setInterval(() => {}, 1000);",
                    "setInterval",
                ],
                "a listener on the visual viewport": [
                    'window.visualViewport?.addEventListener("resize", () => {});',
                    "addEventListener on the page",
                ],
                "a listener on the fonts of a document": [
                    'document.fonts.addEventListener("loadingdone", () => {});',
                    "addEventListener on the page",
                ],
                "a listener on the screen's orientation": [
                    'screen.orientation.addEventListener("change", () => {});',
                    "addEventListener on the page",
                ],
                "a listener on the service worker container": [
                    'navigator.serviceWorker.addEventListener("message", () => {});',
                    "addEventListener on the page",
                ],
                "a listener on the media devices": [
                    'navigator.mediaDevices.addEventListener("devicechange", () => {});',
                    "addEventListener on the page",
                ],
                "a head destructured from a document": [
                    'const { head } = document;\nhead.addEventListener("load", () => {});',
                    "addEventListener on the page",
                ],
                "the scrolling element of a document": [
                    'document.scrollingElement?.addEventListener("scroll", () => {});',
                    "addEventListener on the page",
                ],
                "a body destructured in a parameter list": [
                    'export const attach = ({ body }: Document): void =>\n    body.addEventListener("click", () => {});',
                    "addEventListener on the page",
                ],
                "a body destructured through a window": [
                    'const {\n    document: { body },\n} = window;\nbody.addEventListener("click", () => {});',
                    "addEventListener on the page",
                ],
                "a generic window": [
                    'export const attach = <T extends Window>(view: T): void =>\n    view.addEventListener("resize", () => {});',
                    "addEventListener on the page",
                ],
                "a target handed in that may be the page": [
                    'export const attach = (target: EventTarget): void =>\n    target.addEventListener("keydown", () => {});',
                    "addEventListener on a target that may be the page",
                ],
                "the root node of an element": [
                    'declare const element: Element;\nelement.getRootNode().addEventListener("click", () => {});',
                    "addEventListener on a target that may be the page",
                ],
                "event.bind on a media query list": [
                    'declare const domEvent: {\n    bind(target: EventTarget, type: string, listener: () => void): void;\n};\ndomEvent.bind(matchMedia("print"), "change", () => {});',
                    "event.bind on a media query list",
                ],
                "an on… handler set only while there is none": [
                    "window.onresize ??= () => {};",
                    "on… handler on the page",
                ],
                "a subclass of an observer": [
                    "class Sizes extends ResizeObserver {}\nexport const sizes = new Sizes(() => {});",
                    "new ResizeObserver",
                ],
                "a timeout that schedules itself again": [
                    "const poll = (): void => {\n    setTimeout(poll, 1000); };",
                    "a timer that schedules itself again",
                ],
                "a method that a timeout calls again": [
                    "export class Poller {\n    poll(): void {\n        setTimeout(() => this.poll(), 100); } }",
                    "a timer that schedules itself again",
                ],
                "an animation frame loop": [
                    "function loop(): void {\n    window.requestAnimationFrame(loop); }",
                    "a timer that schedules itself again",
                ],
                "an idle callback that asks for the next one": [
                    "export function work(): void {\n    requestIdleCallback(() => work()); }",
                    "a timer that schedules itself again",
                ],
            };
            const ALLOWED: Record<string, string> = {
                "a listener on a document under another name with a signal":
                    'const doc = document;\ndoc.addEventListener("click", () => {}, { signal: AbortSignal.abort() });',
                "a listener on a media query list with a signal":
                    'matchMedia("print").addEventListener("change", () => {}, { signal: AbortSignal.abort() });',
                "a listener on an element the core created":
                    'const box = document.createElement("div");\nbox.addEventListener("input", () => {});',
                "a listener on an element the core found":
                    'document.querySelector("div")?.addEventListener("click", () => {});',
                "an on… handler on an element the core created":
                    'const box = document.createElement("div");\nbox.onclick = () => {};',
                "a media query read once":
                    'export const dark = matchMedia("(prefers-color-scheme: dark)").matches;',
                "a listener on an abort signal":
                    'const stop = new AbortController();\nstop.signal.addEventListener("abort", () => {});',
                "a removal from the page":
                    'const doc = document;\ndoc.removeEventListener("click", () => {});',
                "a timer that runs once": "setTimeout(() => {}, 0);",
                "an animation frame": "window.requestAnimationFrame(() => {});",
                "a function of its own named addEventListener":
                    'function addEventListener(type: string, listener: () => void): void {\n    void type;\n    void listener;\n}\naddEventListener("resize", () => {});',
                "a function bound to the window":
                    "export const bound = function () {}.bind(window);",
                "a listener on a target handed in with a signal":
                    'export const attach = (target: EventTarget): void =>\n    target.addEventListener("keydown", () => {}, { signal: AbortSignal.abort() });',
                "a listener on an element's parent":
                    'declare const element: Element;\nelement.parentElement?.addEventListener("click", () => {});',
                "a function that hands a timer another function":
                    "function save(): void {}\nexport function saveLater(): void {\n    setTimeout(save, 0);\n}",
                "a function that calls itself outside its timer":
                    "export function walk(depth: number): void {\n    setTimeout(() => {}, 0);\n    if (depth > 0) walk(depth - 1);\n}",
                "a setInterval of its own":
                    "declare const clock: { setInterval(milliseconds: number): void };\nclock.setInterval(1000);",
                "an observer of its own":
                    "class StoryObserver {\n    disconnect(): void {}\n}\nexport const observer = new StoryObserver();",
                "an observer named in a type only":
                    "export let observer: ResizeObserver | MutationObserver | undefined;",
            };

            const canaryFile = (name: string): string =>
                `src/canary/${name.replace(/[^a-z]+/gi, "-")}.ts`;

            let canarySites: readonly string[] = [];

            beforeAll(() => {
                const files: Record<string, string> = {
                    [PAGE_LISTENERS_MODULE]:
                        "export const observer = new MutationObserver(() => {});\nexport {};",
                };
                for (const [name, [code]] of Object.entries(REJECTED)) {
                    files[canaryFile(name)] = `${code}\nexport {};`;
                }
                for (const [name, code] of Object.entries(ALLOWED)) {
                    files[canaryFile(name)] = `${code}\nexport {};`;
                }
                // Node's types, which the production Program loads, declare
                // the timers once more beside the DOM's. The canary host
                // resolves no `types`, so they are root files here.
                const { lib } = productionProgram().getCompilerOptions();
                canarySites = pageLifetimeSites(
                    canaryProgram(files, { lib, skipLibCheck: true }, [
                        resolve(
                            REPO_ROOT,
                            "node_modules/@types/node/index.d.ts",
                        ),
                    ]),
                    CANARY_ROOT,
                    (file) => file.startsWith("src/"),
                );
            }, 60_000);

            it.each(Object.entries(REJECTED))(
                "rejects %s",
                (name, [code, what]) => {
                    const line = code.split("\n").length;
                    expect(
                        canarySites.filter((site) =>
                            site.startsWith(`${canaryFile(name)}:`),
                        ),
                    ).toEqual([`${canaryFile(name)}:${line} → ${what}`]);
                },
            );

            it.each(Object.keys(ALLOWED))("allows %s", (name) => {
                expect(
                    canarySites.filter((site) =>
                        site.startsWith(`${canaryFile(name)}:`),
                    ),
                ).toEqual([]);
            });

            it("leaves the observers of the module that ends them out", () => {
                expect(
                    canarySites.filter((site) =>
                        site.startsWith(PAGE_LISTENERS_MODULE),
                    ),
                ).toEqual([]);
            });

            // Builds a Program over every production file, so it gets the
            // timeout of rule K's scan.
            it("no production file leaves anything on the page that outlives the session", () => {
                const sourceFiles = new Set(listSourceFiles());
                expect(
                    pageLifetimeSites(productionProgram(), REPO_ROOT, (file) =>
                        sourceFiles.has(file),
                    ),
                    `listen through listenOnPage() and observe through ` +
                        `observeSize() or observeMutations() from ` +
                        `shared/infrastructure/pageListeners, or pass the ` +
                        `signal of an owner the session's teardown releases; ` +
                        `start no timer that repeats or schedules itself ` +
                        `again (ADR ARC-6)`,
                ).toEqual([]);
            }, 60_000);
        });
    });

    // ─── Y. An element record's references are resolved in one module ───────
    // (ADR DOC-2, DOC-7). The import's group nesting, its prune and the
    // text merge had each decided on their own which fields name another
    // element, what they must name and when they do not resolve; when two
    // disagreed, the import dropped a membership it had to keep, or the
    // merge conflicted on a text the import accepts unchanged. Every
    // reference decision in story/domain now asks elementReferences.ts.
    // `source` and `target` are not scanned: after the prune every end
    // resolves, so the readers after it (the sequence-number repair in
    // importRepair.ts, the drawing) decide nothing, and a scan by file could
    // not tell the prune from them. A list of reference fields names
    // `parent`, and the import check below holds the prune.
    describe("an element record's references are resolved in one module", () => {
        it.each([
            ["if (isGroup(element.parent)) {}", "a read of .parent"],
            ["const groupId = record?.parent;", "a read of .parent"],
            ['const groupId = record["parent"];', "the quoted name"],
            ["const groupId = record[`parent`];", "the quoted name"],
            [
                'const REFERENCE_FIELDS = ["source", "target", "parent"];',
                "the quoted name",
            ],
            ['if ("parent" in record) {}', "the quoted name"],
            ['type Field = "source" | "parent";', "the quoted name"],
            ["const { parent } = record;", "a destructured parent"],
            [
                "const { id, parent: groupId } = record;",
                "a destructured parent",
            ],
        ])("rejects %j", (code, what) => {
            expect(parentFieldSites(code)).toEqual([`1 → ${what}`]);
        });

        it.each([
            "const groupId = references.groupOf(record.id);",
            "parentOf(record)",
            "const parentIndex = 0;",
            "const groupId = record.parentId;",
            'const word = "parents";',
            "// a member names its group in parent",
            "/** The `parent` it names. */",
            "const path = `${elementPath}.parent`;",
            "interface Member { readonly parent?: string }",
            "const copy = { ...record, parent: groupId };",
        ])("allows %j", (code) => {
            expect(parentFieldSites(code)).toEqual([]);
        });

        it("names the line of each site", () => {
            expect(
                parentFieldSites(
                    'const a = 1;\nconst b = a.parent;\ndelete c["parent"];',
                ),
            ).toEqual(["2 → a read of .parent", "3 → the quoted name"]);
        });

        it("no other story/domain file names an element record's parent", () => {
            const offenders = listSourceFiles()
                .filter((file) => file.startsWith("src/story/domain/"))
                .filter((file) => !PARENT_FIELD_ALLOWLIST.includes(file))
                .flatMap((file) =>
                    parentFieldSites(readSource(file)).map(
                        (site) => `${file}:${site}`,
                    ),
                );
            expect(
                offenders,
                `ask resolveElementReferences from ` +
                    `story/domain/elementReferences instead: groupOf for the ` +
                    `group an element lies in, unresolvedReferencesOf for ` +
                    `the references that do not resolve (ADR DOC-2, DOC-7)`,
            ).toEqual([]);
        });

        it.each(PARENT_FIELD_ALLOWLIST)(
            "still finds the parent field in the allowlisted %s",
            (file) => {
                expect(
                    parentFieldSites(readSource(file)),
                    `${file} no longer names parent; remove it from the ` +
                        `allowlist (ADR ARC-2)`,
                ).not.toEqual([]);
            },
        );

        // Expecting exactly these importers also proves the scan resolves.
        it("the nesting, the prune and the merge import elementReferences", () => {
            const importers = listSourceFiles().filter((file) =>
                importedModules(readSource(file)).some(
                    (specifier) =>
                        resolveSpecifier(file, specifier) ===
                        ELEMENT_REFERENCES,
                ),
            );
            expect(
                importers.sort(),
                `resolve the references of element records through ` +
                    `resolveElementReferences (ADR DOC-2, DOC-7)`,
            ).toEqual([
                "src/story/domain/groupNesting.ts",
                "src/story/domain/importRepair.ts",
                "src/story/domain/storyDocumentMerge.ts",
            ]);
        });
    });

    // ─── Z. No recursion in production code (ADR ARC-11) ────────────────────
    // A pass over a story document recursed once per level of a nesting the
    // story document chooses, and threw RangeError at a depth a crafted file
    // reaches. The checker resolves each call to the function it reaches, and
    // a function handed to a synchronous array method counts as called; a
    // function handed anywhere else, such as to setTimeout or
    // addEventListener, runs later on a fresh stack and does not. A cycle in
    // that graph is recursion.
    describe("no recursion in production code", () => {
        function recursionIn(files: Record<string, string>): string[] {
            const program = canaryProgram(files, { noLib: true });
            return recursiveComponents(program, () => true).map(
                ({ functions }) => functions.join(" ↔ "),
            );
        }

        it.each([
            [
                "direct recursion",
                {
                    "a.ts": "export function depth(n: number): number { return n ? depth(n - 1) : 0; }",
                },
                ["depth"],
            ],
            [
                "mutual recursion",
                {
                    "a.ts": "function even(n: number): boolean { return n === 0 || odd(n - 1); }\nfunction odd(n: number): boolean { return n !== 0 && even(n - 1); }",
                },
                ["even ↔ odd"],
            ],
            [
                "recursion across files",
                {
                    "a.ts": 'import { odd } from "./b";\nexport function even(n: number): boolean { return n === 0 || odd(n - 1); }',
                    "b.ts": 'import { even } from "./a";\nexport function odd(n: number): boolean { return n !== 0 && even(n - 1); }',
                },
                ["even ↔ odd"],
            ],
            [
                "recursion through .map(visit)",
                {
                    "a.ts": "interface Node { children: Node[] }\nfunction visit(node: Node): number[] { return node.children.map(visit).flat(); }",
                },
                ["visit"],
            ],
            [
                "recursion through an inline forEach callback",
                {
                    "a.ts": "interface Node { children: Node[] }\nconst visit = (node: Node): void => { node.children.forEach((child) => visit(child)); };",
                },
                ["visit ↔ (callback)"],
            ],
            [
                "recursion through this.visit()",
                {
                    "a.ts": "interface Node { children: Node[] }\nclass Tree { visit(node: Node): void { for (const child of node.children) this.visit(child); } }",
                },
                ["Tree.visit"],
            ],
            [
                "recursion through a constructor",
                {
                    "a.ts": "class Chain { next?: Chain; constructor(length: number) { if (length > 0) this.next = new Chain(length - 1); } }",
                },
                ["Chain.constructor"],
            ],
            [
                "recursion through this.visit.call()",
                {
                    "a.ts": "interface Node { children: Node[] }\nclass Tree { visit(node: Node): void { for (const child of node.children) this.visit.call(this, child); } }",
                },
                ["Tree.visit"],
            ],
            [
                "recursion through visit.apply()",
                {
                    "a.ts": "interface Node { children: Node[] }\nfunction visit(node: Node): void { for (const child of node.children) visit.apply(undefined, [child]); }",
                },
                ["visit"],
            ],
        ])("rejects %s", (_, files, components) => {
            expect(recursionIn(files)).toEqual(components);
        });

        it.each([
            [
                "a function passed to setTimeout",
                "function poll(): void { setTimeout(poll, 100); }",
            ],
            [
                "a function passed to addEventListener",
                'declare const element: { addEventListener(name: string, listener: () => void): void; removeEventListener(name: string, listener: () => void): void };\nfunction close(): void { element.removeEventListener("click", onClick); }\nfunction onClick(): void { close(); element.addEventListener("click", onClick); }',
            ],
            [
                "a callback passed to a method not in the list",
                "declare const tasks: { then(callback: () => void): void };\nfunction loop(): void { tasks.then(loop); tasks.then(() => loop()); }",
            ],
            [
                "a loop",
                "function sum(values: number[]): number { let total = 0; for (const value of values) total += value; return total; }",
            ],
        ])("allows %s", (_, source) => {
            expect(recursionIn({ "a.ts": source })).toEqual([]);
        });

        it("allows two functions of the same name in different files", () => {
            expect(
                recursionIn({
                    "a.ts": 'import { visit as visitLeaf } from "./b";\nexport function visit(): void { visitLeaf(); }',
                    "b.ts": "export function visit(): void {}",
                }),
            ).toEqual([]);
        });

        it("counts a component once per file it runs through", () => {
            expect(
                recursionPerFile([
                    { files: ["src/a.ts"], functions: ["visit"] },
                    {
                        files: ["src/a.ts", "src/b.ts"],
                        functions: ["even", "odd"],
                    },
                ]),
            ).toEqual({ "src/a.ts": 2, "src/b.ts": 1 });
        });

        // Builds a Program over every production file, so it gets the
        // timeout of rule K's scan.
        const productionRecursion = (): Record<string, number> => {
            const sourceFiles = new Set(listSourceFiles());
            const found = recursionPerFile(
                recursiveComponents(productionProgram(), (file) =>
                    sourceFiles.has(file),
                ),
            );
            return Object.fromEntries(
                Object.entries(found).filter(
                    ([file]) => !(file in BOUNDED_RECURSION),
                ),
            );
        };

        it("no production file recurses outside the bounded recursion", () => {
            expect(
                productionRecursion(),
                `walk with a loop and an explicit stack, so the depth of ` +
                    `the input never decides the depth of the call stack ` +
                    `(ADR ARC-11)`,
            ).toEqual({});
        }, 60_000);

        it("bounds recursion only outside the domain", () => {
            expect(
                Object.keys(BOUNDED_RECURSION).filter(isDomainFile),
                `a domain pass may not recurse at all (ADR ARC-11)`,
            ).toEqual([]);
        });

        it("still finds recursion in every file with a bound", () => {
            const sourceFiles = new Set(listSourceFiles());
            const found = recursionPerFile(
                recursiveComponents(productionProgram(), (file) =>
                    sourceFiles.has(file),
                ),
            );
            expect(
                Object.keys(BOUNDED_RECURSION).filter(
                    (file) => !(file in found),
                ),
                `remove the entry, together with its bound in ADR ARC-11`,
            ).toEqual([]);
        }, 60_000);
    });

    // ─── AA. Retired names stay retired (ADR FND-4) ─────────────────────────
    // Review alone let a renamed spelling come back through copied code. Once
    // a rename retires a spelling, the scan holds it out of the code, the
    // specs, the demo, the scripts and the host documentation.
    describe("retired names stay retired", () => {
        // Assembled, so a codemod that rewrites the retired name everywhere
        // cannot turn this canary into the name that replaced it.
        const retiredEnumMember = "Element" + "Types.ACTOR";

        it.each([
            retiredEnumMember,
            "const WORKOBJECT_TYPE = type;",
            '"replace-with-workobject-folder"',
            "this.addTextAnnotation()",
            "unsupported element family",
            "state.activityNumber",
            'import { defaultIcons } from "egon-core/icons";',
            '{ name: "send", originalName: "send" }',
            "isMultiple=${input.checked}",
            '${"Multiple:"}',
            'this.translate("Change type")',
            "a change of type keeps the label",
            "fieldsAChangeOfTypeKeeps(type, record)",
            '"Remove Group without Child-Elements"',
            "isForbiddenAnnotationEdge(source, target, connection)",
            "Only an activity whose source is an actor is a story step.",
            "the actor and work-object icons",
            "a work-object-sourced activity",
            "neither an actor nor a work-object.",
            "types it as an annotation connection",
            "isForbiddenAnnotationConnection(source, target, connection)",
            "a resized text annotation",
            "a text-annotation shape",
            "[visual export](#static-image-export)",
            "recolours the icon",
        ])("rejects %j", (code) => {
            expect(retiredNameSites(code)).not.toEqual([]);
        });

        it.each([
            '"domainStory:textAnnotation"',
            '"domainStory:workObject"',
            "ElementType.WORK_OBJECT",
            '"append.text-annotation"',
            '"bpmn-icon-text-annotation"',
            "workObject",
            "state.sequenceNumber",
            "initialIconSet: starterIcons",
            '{ label: "send", originalLabel: "send" }',
            "businessObject.multipleNumberAllowed",
            '"./merge/removed-work-object-and-new-activity-to-it.draft.egn?raw"',
            'data-artwork="work-object"',
            "this.story.steps.length",
        ])("allows %j", (code) => {
            expect(retiredNameSites(code)).toEqual([]);
        });

        it("names the line, the spelling and its replacement", () => {
            expect(
                retiredNameSites("const a = 1;\nshape.dstElementType = a;"),
            ).toEqual(["2: dstElementType → elementType"]);
        });

        it("scans the specs, the demo, the scripts, the code beside the fixtures and the host documentation, never a story document", () => {
            const files = listRetiredNameScanFiles();

            expect(files).toEqual(
                expect.arrayContaining([
                    "README.md",
                    "docs/Client.md",
                    "src/story/domain/__tests__/egnParser.spec.ts",
                    "demo/main.ts",
                    "scripts/mutation-gate.mjs",
                    "src/modeler/infrastructure/collaborative/__tests__/fixtures/mergeFixtures.ts",
                ]),
            );
            expect(
                files.filter((file) => /\.(?:egn|json)$/.test(file)),
            ).toEqual([]);
            expect(files).not.toContain("src/architecture.spec.ts");
        });

        it("no scanned file uses a retired name", () => {
            const offenders = listRetiredNameScanFiles().flatMap((file) =>
                retiredNameSites(readSource(file)).map(
                    (site) => `${file}:${site}`,
                ),
            );
            expect(
                offenders,
                `use the name that replaced the retired one (ADR FND-4)`,
            ).toEqual([]);
        });
    });
    // ─── AD. An identifier derived from text is injective (ADR ARC-12) ──────
    // The icon class and the replace entry id lowercased the icon name, and
    // the marker id folded a color's punctuation, so two icons or two colors
    // shared one identifier and one showed the other's artwork or color.
    // `derivedIdentifier` spells such an identifier; its brand keeps a plain
    // string out of the places that take one, and a fold anywhere else must
    // say why it derives no identifier.
    describe("an identifier derived from text is injective", () => {
        it.each([
            ["name.toLowerCase()", "toLowerCase"],
            ["name.toUpperCase();", "toUpperCase"],
            ["name.toLocaleLowerCase('tr')", "toLocaleLowerCase"],
            ["name?.toLocaleUpperCase()", "toLocaleUpperCase"],
            ['name.replace(/[^\\w-]/g, "_")', "replace"],
            ["name.replaceAll(/\\s/g, `-`)", "replaceAll"],
            ['name.replace(SPECIAL, "")', "replace"],
            ["name.replace(SPECIAL, `${a}`)", "replace"],
            ['name.replaceAll(" ", "-")', "replaceAll"],
            ['name.replace(".", "_")', "replace"],
            ['name.split(" ").join("-")', "split-join"],
            ["name.split(/\\s+/).join(SEPARATOR)", "split-join"],
            ["`${path}.${name}`", "separator-join"],
            ["`iconSet.${key}.${iconName}`", "separator-join"],
            ["`replace-with-${category}-${name}`", "separator-join"],
            ["`${path}[${index}]`", "separator-join"],
            ['path.join(".")', "join"],
            ['[prefix, name].join("-")', "join"],
            ["parts.join(`/`)", "join"],
            ["parts.join()", "join"],
            ["parts.join(SEPARATOR)", "join"],
            ["`${category} ${name}`", "separator-join"],
            ["`${path} / ${name}`", "separator-join"],
            ["String.raw`${path}.${name}`", "separator-join"],
            ["`${key}: ${value}`", "separator-join"],
            ['path + "." + name', "separator-join"],
            ['path + "." + key + "." + name', "separator-join"],
            ['prefix + ("-" + name)', "separator-join"],
            ['category + " " + name', "separator-join"],
            ["path + `/` + name", "separator-join"],
            ['path += "." + name', "separator-join"],
            ['id += name + "-" + color', "separator-join"],
            ['path.concat(".", name)', "separator-join"],
        ])("finds the fold %j", (code, what) => {
            expect(textFolds(code)).toEqual([`1 → ${what}`]);
        });

        it.each([
            "name.replace(/<svg[^>]+>/, (match) => match)",
            "name.split(/\\r?\\n/).length",
            "`${path}: expected ${what}`",
            "`${count} of ${total}`",
            "`${type}${iconName}`",
            "`#${red}${green}`",
            "`egon-icon-${name}`",
            "type Key = `${E}.${string}`;",
            "keyPrefix + name",
            '"#" + id',
            'name + ".egn"',
            '"url(#" + id + ")"',
            'path + ": expected " + what',
            "x + width + 1",
            'pointer += "/"',
            "elements.concat(others)",
            "html`<b>${label}</b> <i>${value}</i>`",
            "name.replace(PATTERN, escape)",
            "name.toString()",
            "toLowerCase(name)",
        ])("allows %j", (code) => {
            expect(textFolds(code)).toEqual([]);
        });

        describe("assertions to a derived identifier type", () => {
            const CANARY_BRAND = [
                "declare const derivedFrom: unique symbol;",
                "export type DerivedIdentifier<Kind extends string> = string & { readonly [derivedFrom]: Kind };",
                "export function derivedIdentifier<Kind extends string>(prefix: string, parts: readonly string[]): DerivedIdentifier<Kind> {",
                '    return [prefix, ...parts].join("-") as DerivedIdentifier<Kind>;',
                "}",
            ].join("\n");
            const CANARY_IMPORT =
                'import { derivedIdentifier, type DerivedIdentifier } from "../shared/domain/derivedIdentifier";\n' +
                'type IconCssClass = DerivedIdentifier<"iconCssClass">;\n';

            const REJECTED: Record<string, string> = {
                "an as assertion to a kind":
                    "export const css = (name: string): IconCssClass => name.toLowerCase() as IconCssClass;",
                "an angle-bracket assertion to a kind":
                    "export const css = (name: string): IconCssClass => <IconCssClass>name;",
                "an assertion to the generic brand":
                    'export const id = (name: string) => name as DerivedIdentifier<"entry">;',
                "an assertion to a union with a kind":
                    "export const css = (name: string) => name as IconCssClass | undefined;",
                "an assertion to a list of a kind":
                    "export const css = (names: string[]) => names as readonly IconCssClass[];",
                "an assertion to a set of a kind":
                    "export const css = (names: Set<string>) => names as Set<IconCssClass>;",
            };
            const ALLOWED: Record<string, string> = {
                "a derived identifier":
                    'export const css = (name: string): IconCssClass => derivedIdentifier("egon-icon", [name]);',
                "an assertion to a plain string":
                    "export const text = (name: unknown) => name as string;",
                "an assertion to a type that holds itself":
                    "type Tree = string | Tree[]; export const tree = (value: unknown) => value as Tree;",
                "an assertion from a derived identifier":
                    "export const text = (css: IconCssClass) => css as string;",
            };

            const canaryFile = (name: string): string =>
                `src/canary/${name.replaceAll(" ", "-")}.ts`;

            let canarySites: readonly string[] = [];

            beforeAll(() => {
                const files: Record<string, string> = {
                    [DERIVED_IDENTIFIER_MODULE]: CANARY_BRAND,
                };
                for (const [name, code] of [
                    ...Object.entries(REJECTED),
                    ...Object.entries(ALLOWED),
                ]) {
                    files[canaryFile(name)] = CANARY_IMPORT + code;
                }
                canarySites = derivedIdentifierAssertions(
                    canaryProgram(files, { lib: ["lib.es2021.d.ts"] }),
                    CANARY_ROOT,
                    (file) => file.startsWith("src/"),
                );
            });

            it.each(Object.keys(REJECTED))("rejects %s", (name) => {
                expect(
                    canarySites.filter((site) =>
                        site.startsWith(`${canaryFile(name)}:3 → `),
                    ),
                ).toHaveLength(1);
            });

            it.each(Object.keys(ALLOWED))("allows %s", (name) => {
                expect(
                    canarySites.filter((site) =>
                        site.startsWith(canaryFile(name)),
                    ),
                ).toEqual([]);
            });

            it("leaves the module that spells derived identifiers out", () => {
                expect(
                    canarySites.filter((site) =>
                        site.startsWith(DERIVED_IDENTIFIER_MODULE),
                    ),
                ).toEqual([]);
            });

            // Builds a Program over every production file, so it gets the
            // timeout of rule K's scan.
            it("no production file asserts a derived identifier type", () => {
                const sourceFiles = new Set(listSourceFiles());
                expect(
                    derivedIdentifierAssertions(
                        productionProgram(),
                        REPO_ROOT,
                        (file) => sourceFiles.has(file),
                    ),
                    `derive the identifier with derivedIdentifier() from ` +
                        `shared/domain/derivedIdentifier (ADR ARC-12)`,
                ).toEqual([]);
            }, 60_000);
        });

        it("every fold in production code is one that derives no identifier", () => {
            const folds = Object.fromEntries(
                listSourceFiles()
                    .map((file) => [file, textFolds(readSource(file)).length])
                    .filter(([, sites]) => sites !== 0),
            );
            expect(
                folds,
                `derive an identifier with derivedIdentifier() from ` +
                    `shared/domain/derivedIdentifier; a fold that derives ` +
                    `none goes into FOLDS_THAT_DERIVE_NO_IDENTIFIER with its ` +
                    `reason (ADR ARC-12)`,
            ).toEqual(
                Object.fromEntries(
                    Object.entries(FOLDS_THAT_DERIVE_NO_IDENTIFIER).map(
                        ([file, { sites }]) => [file, sites],
                    ),
                ),
            );
        });

        it("only the icon class module names the icon class prefix, and the stylesheet only to select every icon", () => {
            const prefixSites = (source: string): number =>
                source.match(ICON_CSS_CLASS_PREFIX_PATTERN)?.length ?? 0;
            const offenders = listSourceFiles()
                .filter((file) => file !== ICON_CSS_CLASS_MODULE)
                .filter((file) => prefixSites(readSource(file)) !== 0);
            const styles = readSource("src/styles.scss");
            const selectsEveryIcon =
                styles.match(/\[class\*="egon-icon-"\]/g)?.length ?? 0;

            expect(
                offenders,
                `an icon class comes from iconCssClass() (ADR ARC-12)`,
            ).toEqual([]);
            expect(prefixSites(readSource(ICON_CSS_CLASS_MODULE))).toBe(1);
            expect(selectsEveryIcon).toBeGreaterThan(0);
            expect(
                prefixSites(styles),
                `no built-in glyph's class may begin with the icon class prefix`,
            ).toBe(selectsEveryIcon);
        });
    });
});

/**
 * Rule AC. A conflicted merge or a rejected patch leaves a copy of the file
 * next to it, and `git add -A` commits that copy unless something stops it.
 */
const MERGE_LEFTOVER = /\.(orig|rej)$/;

function trackedFiles(): string[] {
    return execFileSync("git", ["ls-files", "-z"], { cwd: REPO_ROOT })
        .toString("utf8")
        .split("\0")
        .filter((file) => file !== "");
}

describe("rule AC: no file a conflicted merge leaves behind is tracked", () => {
    it.each([
        ["src/architecture.spec.ts.orig", true],
        ["docs/adr/architecture.md.rej", true],
        ["src/origin.ts", false],
        ["src/rejectedImports.ts", false],
        ["docs/orig.md", false],
    ])("treats %s as a merge leftover: %s", (file, leftover) => {
        expect(MERGE_LEFTOVER.test(file)).toBe(leftover);
    });

    it("tracks no merge leftover", () => {
        const files = trackedFiles();
        expect(files).toContain("src/architecture.spec.ts");
        expect(
            files.filter((file) => MERGE_LEFTOVER.test(file)),
            "delete the copy a conflicted merge left (ADR ARC-2)",
        ).toEqual([]);
    });
});

// A wall-clock budget passes or fails with the machine: it flaked under the
// mutation run on CI, and a fast machine lets a quadratic pass through. Only
// the growth harness reads a clock.
describe("rule AF: no spec times the code under test (ADR TST-6)", () => {
    it.each([
        ['it("a", () => {}, 1000);', "timeout 1000 ms"],
        ['it.each([1])("a %s", () => {}, 5_000);', "timeout 5000 ms"],
        ['it("a", { timeout: 2000 }, () => {});', "timeout 2000 ms"],
        ['describe("a", { timeout: 1000 }, () => {});', "timeout 1000 ms"],
        ['test.skip("a", () => {}, 500);', "timeout 500 ms"],
        ["const start = performance.now();", "performance.now()"],
        ["const start = globalThis.performance.now();", "performance.now()"],
        ["expect(Date.now()).toBeLessThan(limit);", "Date.now()"],
        ["const start = process.hrtime.bigint();", "process.hrtime.bigint()"],
        [
            "const { user } = process.threadCpuUsage();",
            "process.threadCpuUsage()",
        ],
        ['const BUDGET = 1_000; it("a", () => {}, BUDGET);', "timeout 1000 ms"],
        [
            'const timeout = 2 * 1000; it("a", { timeout }, () => {});',
            "timeout 2000 ms",
        ],
        ["beforeAll(() => {}, 1000);", "timeout 1000 ms"],
        ["vi.setConfig({ testTimeout: 1000 });", "timeout 1000 ms"],
        ["const now = performance.now.bind(performance);", "performance.now"],
        ["const started = new Date();", "new Date()"],
    ])("rejects %j", (code, what) => {
        expect(timingBudgetSites(code)).toEqual([`1 → ${what}`]);
    });

    it.each([
        'it("a", () => {}, 60_000);',
        'it.for(cases)("%s", { timeout: 120_000 }, () => {});',
        "beforeAll(() => {}, 60_000);",
        "await vi.waitFor(() => expect(a).toBe(1), { timeout: 1000 });",
        "await page.viewport(1000, 800);",
        'it("a", () => { expect(f(1000)).toBe(2); });',
        'const label = "performance.now()";',
        "const when = new Date(0);",
        'const runCase = () => {}; it("a", runCase);',
        'const LONG = 60_000; it("a", () => {}, LONG);',
        "vi.setConfig({ testTimeout: 60_000 });",
    ])("allows %j", (code) => {
        expect(timingBudgetSites(code)).toEqual([]);
    });

    it("names the line of each site", () => {
        expect(
            timingBudgetSites(
                'it("a", () => {\n    const t = Date.now();\n}, 1000);',
            ),
        ).toEqual(["1 → timeout 1000 ms", "2 → Date.now()"]);
    });

    it("scans the specs of src, the demo, the scripts and the hooks, never the growth harness", () => {
        const files = listTimingScanFiles();

        expect(files).toEqual(
            expect.arrayContaining([
                "src/architecture.spec.ts",
                "src/story/domain/__tests__/activitySequence.spec.ts",
                "src/story/domain/__tests__/storyPassGrowth.spec.ts",
                "src/__tests__/importGrowth.browser.spec.ts",
                "scripts/__tests__/mutation-gate.spec.mjs",
                ".claude/hooks/__tests__/stop-gate.spec.mjs",
            ]),
        );
        expect(
            files.filter((file) => file.startsWith("src/__tests__/growth/")),
        ).toEqual(["src/__tests__/growth/canvasGrowth.ts"]);
    });

    it("no spec reads a clock or sets a timeout at or below the runner's default", () => {
        const offenders = listTimingScanFiles().flatMap((file) =>
            timingBudgetSites(readSource(file)).map(
                (site) => `${file}:${site}`,
            ),
        );
        expect(
            offenders,
            `time growth with a growth case, never a budget (ADR TST-6)`,
        ).toEqual([]);
    }, 60_000);
});

/**
 * Rule AG (ADR ARC-11). The files that change one of diagram-js's markers,
 * each with the one element it marks per user action. Every marker change
 * runs every listener of `element.marker.update`, so a presentation over
 * many elements, such as a replay, writes classes onto the elements'
 * graphics instead.
 */
const ONE_ELEMENT_MARKERS: Readonly<Record<string, string>> = {
    "src/modeler/infrastructure/labeling/DomainStoryLabelEditingPreview.ts":
        "hides the text of the element whose label editor is open",
    "src/modeler/infrastructure/renderer/DomainStoryRenderer.ts":
        "hides the connection whose bendpoint the user drags",
};

const MARKER_METHODS: ReadonlySet<string> = new Set([
    "addMarker",
    "removeMarker",
    "toggleMarker",
]);

/**
 * Rule AG. Parsed with its receiver: a marker change on a canvas held under
 * a name without `canvas` slips past, as ADR ARC-2 accepts for its scans.
 */
function canvasMarkerChanges(source: string): string[] {
    return callSites(source, (node) => {
        const call = calledMethod(node);
        return call !== undefined &&
            MARKER_METHODS.has(call.method) &&
            /canvas/i.test(call.receiver.getText())
            ? `canvas.${call.method}`
            : undefined;
    });
}

// Replay marked every element through canvas.addMarker, and diagram-js's
// bendpoints answered each change on a connection with a lookup over the
// bendpoints of all connections: starting a replay of 8,000 sentences took
// seconds, growing with the square of the connections.
describe("rule AG: only a file that marks one element changes diagram-js's markers (ADR ARC-11)", () => {
    it.each([
        ["this.canvas.addMarker(element, 'egon-replay-hidden');", "addMarker"],
        ["canvas.removeMarker(element as any, MARKER);", "removeMarker"],
        [
            'diagram.get<Canvas>("canvas").toggleMarker(element, "x");',
            "toggleMarker",
        ],
        ["this.services.canvas?.addMarker(element, marker);", "addMarker"],
        ["this._canvas.addMarker(element, marker);", "addMarker"],
    ])("rejects %j", (code, method) => {
        expect(canvasMarkerChanges(code)).toEqual([`1 → canvas.${method}`]);
    });

    it.each([
        "this.addMarker(id, { element: path });",
        "canvas.hasMarker(element, 'selected');",
        "graphics.classList.toggle('egon-replay-hidden', hidden);",
        "// canvas.addMarker(element, 'x');",
        'const name = "canvas.addMarker";',
    ])("allows %j", (code) => {
        expect(canvasMarkerChanges(code)).toEqual([]);
    });

    it("names the line of each site", () => {
        expect(
            canvasMarkerChanges(
                "const a = 1;\ncanvas.addMarker(a, 'x');\ncanvas.removeMarker(a, 'x');",
            ),
        ).toEqual(["2 → canvas.addMarker", "3 → canvas.removeMarker"]);
    });

    // Parses every source file, so it gets the timeout of rule K's scan.
    it("no other production file changes a marker", () => {
        const offenders = listSourceFiles()
            .filter((file) => !(file in ONE_ELEMENT_MARKERS))
            .flatMap((file) =>
                canvasMarkerChanges(readSource(file)).map(
                    (site) => `${file}:${site}`,
                ),
            );
        expect(
            offenders,
            `write the classes of a presentation over many elements onto ` +
                `their graphics, as the replay does; a file that marks one ` +
                `element per user action is listed in ONE_ELEMENT_MARKERS ` +
                `with that element (ADR ARC-11)`,
        ).toEqual([]);
    }, 60_000);

    it("still finds the marker changes of every listed file", () => {
        for (const file of Object.keys(ONE_ELEMENT_MARKERS)) {
            expect(canvasMarkerChanges(readSource(file)), file).not.toEqual([]);
        }
    });
});

/**
 * Rule AH (ADR ARC-13). The one file that loads diagram-js's bendpoints
 * module, and replaces its `bendpoints` service with the core's own.
 */
const BENDPOINTS_MODULE_OWNER =
    "src/modeler/infrastructure/bendpoints/index.ts";

/** Rule AH. diagram-js's bendpoints module and its `Bendpoints` service. */
function diagramJsBendpointsImports(source: string): string[] {
    return importedModules(source).filter((specifier) =>
        /^diagram-js\/lib\/features\/bendpoints(?:\/index(?:\.js)?|\/Bendpoints(?:\.js)?)?$/.test(
            specifier,
        ),
    );
}

// diagram-js's bendpoints looked up the handles of a connection with a query
// over the handles of all connections, once per marker change: selecting
// every element of 8,000 sentences took seconds, growing with the square of
// the connections.
describe("rule AH: only the core's bendpoints module loads diagram-js's bendpoints (ADR ARC-13)", () => {
    it.each([
        'import BendpointsModule from "diagram-js/lib/features/bendpoints";',
        'import Bendpoints from "diagram-js/lib/features/bendpoints/Bendpoints";',
        'import B from "diagram-js/lib/features/bendpoints/Bendpoints.js";',
        'import M from "diagram-js/lib/features/bendpoints/index.js";',
    ])("rejects %j", (code) => {
        expect(diagramJsBendpointsImports(code)).toHaveLength(1);
    });

    it.each([
        'import type BendpointMove from "diagram-js/lib/features/bendpoints/BendpointMove";',
        'import { addBendpoint } from "diagram-js/lib/features/bendpoints/BendpointUtil";',
        'import DomainStoryBendpoints from "./bendpoints";',
    ])("allows %j", (code) => {
        expect(diagramJsBendpointsImports(code)).toEqual([]);
    });

    it("no other production file loads them", () => {
        const offenders = listSourceFiles()
            .filter((file) => file !== BENDPOINTS_MODULE_OWNER)
            .filter(
                (file) => diagramJsBendpointsImports(readSource(file)).length,
            );
        expect(
            offenders,
            `load the bendpoints through ${BENDPOINTS_MODULE_OWNER}, whose ` +
                `service finds a connection's handles by id (ADR ARC-13)`,
        ).toEqual([]);
    });

    it("still finds the import in the owning module", () => {
        expect(
            diagramJsBendpointsImports(readSource(BENDPOINTS_MODULE_OWNER)),
        ).toHaveLength(1);
    });

    // The service is ported from diagram-js's, whose MIT license asks every
    // copy to carry its notice, and the build drops the source's comments.
    it("ships diagram-js's license notice with the package (ADR FND-2)", () => {
        expect(readSource("public/THIRD_PARTY_NOTICES.txt")).toContain(
            readSource("node_modules/diagram-js/LICENSE").trim(),
        );
    });
});

/**
 * Rule AI (ADR ARC-12). The files that prepare an icon's artwork to be drawn
 * inline, each with what it draws. Inline artwork shares one document with
 * every other drawing and every other client on the page, so each of these
 * files gives the ids of every drawing their own spelling through an
 * `ArtworkIdScope`. A place that shows artwork as an image of its own, as the
 * icon stylesheet does with a data URL, needs neither.
 */
const INLINE_ARTWORK: Readonly<Record<string, string>> = {
    "src/modeler/infrastructure/renderer/DomainStoryRenderer.ts":
        "the artwork of every actor and work object on the canvas, which the visual export copies",
};

/**
 * Rule AI. Every place that takes the method from a sanitizer, whatever the
 * sanitizer is held as: to call it there, to pass it on or to destructure it.
 * Parsed, so the declaration of the method is none.
 */
function inlineArtworkPreparations(source: string): string[] {
    return callSites(source, (node) =>
        takenMember(node) === "prepareForRendering"
            ? "prepareForRendering"
            : undefined,
    );
}

/** Rule AI. `a.b`, `a?.["b"]` and `const { b: c } = a` all take `b`. */
function takenMember(node: ts.Node): string | undefined {
    if (ts.isPropertyAccessExpression(node)) return node.name.text;
    if (ts.isElementAccessExpression(node)) {
        return ts.isStringLiteralLike(node.argumentExpression)
            ? node.argumentExpression.text
            : undefined;
    }
    if (ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent)) {
        return (node.propertyName ?? node.name).getText();
    }
    return undefined;
}

/** Rule AI. Every drawing an `ArtworkIdScope` spells the ids of. */
function artworkIdScopes(source: string): string[] {
    return callSites(source, (node) =>
        ts.isNewExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === "ArtworkIdScope"
            ? "new ArtworkIdScope"
            : undefined,
    );
}

/** Rule AI. One scope made and applied for each preparation, at least. */
function scopesEveryPreparation(source: string): boolean {
    const preparations = inlineArtworkPreparations(source).length;
    const applications = callSites(source, (node) =>
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === "scopeArtworkIds"
            ? "scopeArtworkIds"
            : undefined,
    ).length;
    return (
        artworkIdScopes(source).length >= preparations &&
        applications >= preparations
    );
}

// Artwork drawn inline kept the ids it was given, so a reference such as
// url(#a) or href="#b" resolved to the first element with that id on the
// page: an icon painted with another icon's gradient, an element with the
// recolored definitions of another element, a client with another client's.
describe("rule AI: a file that draws artwork inline scopes its ids (ADR ARC-12)", () => {
    it.each([
        "this.iconSanitizer.prepareForRendering(icon, color);",
        "sanitizer?.prepareForRendering(icon, color);",
        "services.get(token).prepareForRendering(icon, color);",
    ])("finds the preparation in %j", (code) => {
        expect(inlineArtworkPreparations(code)).toEqual([
            "1 → prepareForRendering",
        ]);
    });

    // Each draws inline without a call that names the method on its receiver.
    it.each([
        "this.iconSanitizer.prepareForRendering.call(this.iconSanitizer, icon, color);",
        "const prepare = sanitizer.prepareForRendering.bind(sanitizer);",
        "icons.map(sanitizer.prepareForRendering);",
        'sanitizer["prepareForRendering"](icon, color);',
        "const { prepareForRendering } = this.iconSanitizer;",
        "const { prepareForRendering: prepare } = sanitizer;",
    ])("finds the method taken from the sanitizer in %j", (code) => {
        expect(inlineArtworkPreparations(code)).toEqual([
            "1 → prepareForRendering",
        ]);
    });

    it.each([
        "prepareForRendering(source: string, color: string): string {",
        "// this.iconSanitizer.prepareForRendering(icon, color);",
        'const name = "prepareForRendering";',
    ])("passes over %j", (code) => {
        expect(inlineArtworkPreparations(code)).toEqual([]);
    });

    const prepare = "sanitizer.prepareForRendering(icon, color);\n";
    const scope = "scopeArtworkIds(node, new ArtworkIdScope(drawing));\n";

    it.each([
        ["a second drawing without a scope", prepare + prepare + scope],
        ["a scope that is never applied", prepare + "new ArtworkIdScope(d);"],
        [
            "a walk without a scope of its own",
            prepare + "scopeArtworkIds(n, s);",
        ],
    ])("misses a scoped drawing for %s", (_name, code) => {
        expect(scopesEveryPreparation(code)).toBe(false);
    });

    it("accepts a scope for every preparation", () => {
        expect(scopesEveryPreparation(prepare + scope + prepare + scope)).toBe(
            true,
        );
    });

    it("finds a scope only where one is made", () => {
        expect(
            artworkIdScopes(
                "const scope: ArtworkIdScope = x;\nnew ArtworkIdScope({ rendererId, elementId });",
            ),
        ).toEqual(["2 → new ArtworkIdScope"]);
    });

    // Parses every source file, so it gets the timeout of rule K's scan.
    it("no other production file prepares artwork to be drawn inline", () => {
        const offenders = listSourceFiles()
            .filter((file) => !(file in INLINE_ARTWORK))
            .flatMap((file) =>
                inlineArtworkPreparations(readSource(file)).map(
                    (site) => `${file}:${site}`,
                ),
            );
        expect(
            offenders,
            `show artwork as an image of its own, or list the file in ` +
                `INLINE_ARTWORK and give each drawing an ArtworkIdScope ` +
                `(ADR ARC-12)`,
        ).toEqual([]);
    }, 60_000);

    it("every listed file prepares artwork and scopes the ids of each drawing", () => {
        for (const file of Object.keys(INLINE_ARTWORK)) {
            const source = readSource(file);
            expect(inlineArtworkPreparations(source), file).not.toEqual([]);
            expect(scopesEveryPreparation(source), file).toBe(true);
        }
    });
});

/** Rule AJ. The literal parts of a template, as the tag function gets them. */
function staticParts(template: ts.TemplateLiteral): TemplateStringsArray {
    const parts = ts.isNoSubstitutionTemplateLiteral(template)
        ? [template.text]
        : [
              template.head.text,
              ...template.templateSpans.map(({ literal }) => literal.text),
          ];
    return Object.assign(parts, { raw: parts });
}

/** Rule AJ. An element a template returns, as far as the rule reads it. */
interface TemplateElement {
    readonly type: unknown;
    readonly props: { readonly children?: unknown };
}

/** Rule AJ. The outermost elements two evaluations of a template share. */
function sharedElements(first: unknown, second: unknown): TemplateElement[] {
    if (Array.isArray(first) && Array.isArray(second)) {
        return first.flatMap((child, index) =>
            sharedElements(child, second[index]),
        );
    }
    if (typeof first !== "object" || first === null) return [];
    const element = first as TemplateElement;
    return first === second
        ? [element]
        : sharedElements(
              element.props.children,
              (second as TemplateElement).props.children,
          );
}

/**
 * Rule AJ (ADR ARC-6). The elements of a source's templates that the tag
 * hands out again at every evaluation. The tag the core draws with decides
 * it: each template is evaluated twice, with a stand-in for every
 * interpolation, and an element both evaluations return is one it keeps. A
 * nested template is a template of its own. Every tagged template is one,
 * whatever its tag is called; one without markup has no element.
 */
function keptTemplateElements(source: string): string[] {
    return callSites(source, (node) => {
        if (!ts.isTaggedTemplateExpression(node)) return undefined;
        const parts = staticParts(node.template);
        // A function passes as a component, an attribute, a spread and a child.
        const values = parts.slice(1).map(() => () => null);
        const kept = sharedElements(
            html(parts, ...values),
            html(parts, ...values),
        );
        return kept.length > 0
            ? kept.map(({ type }) => `<${String(type)}>`).join(", ")
            : undefined;
    });
}

// The template tag builds an element without an interpolation once and keeps
// it for as long as the page lives, and Preact keeps the parents of the first
// drawing on it: the activity popup's heading kept the first popup's
// callbacks, and through them the whole session of a destroyed client.
describe("rule AJ: no template has an element without an interpolation (ADR ARC-6)", () => {
    it.each([
        ["a heading", "html`<div id=${id}><h3>Edit</h3></div>`;", "<h3>"],
        ["the root", "html`<h3>Edit</h3>`;", "<h3>"],
        [
            "one of several roots",
            "html`<b>${label}</b><i class='x'></i>`;",
            "<i>",
        ],
        [
            "attributes only",
            'html`<svg class=${name}><path d="M0 0" /></svg>`;',
            "<path>",
        ],
        ["an empty element", "html`<p>${text}<br /></p>`;", "<br>"],
        [
            "a nested template",
            "html`<div>${open ? html`<label>Number:</label>` : ''}</div>`;",
            "<label>",
        ],
        [
            "a child of a component",
            "html`<${Panel} title=${title}><span>Hint</span></${Panel}>`;",
            "<span>",
        ],
        ["another name", "h`<div>${label}<hr /></div>`;", "<hr>"],
        [
            "the outermost of a static subtree, once",
            "html`<div>${label}<ul><li>One</li></ul></div>`;",
            "<ul>",
        ],
        [
            "each of several",
            "html`<div>${label}<b>One</b><i>Two</i></div>`;",
            "<b>, <i>",
        ],
    ])("rejects %s", (_name, code, kept) => {
        expect(keptTemplateElements(code)).toEqual([`1 → ${kept}`]);
    });

    it.each([
        'html`<h3 style="margin: 0;">${"Edit Activity"}</h3>`;',
        "html`<p>Version ${version}</p>`;",
        'html`<div><input type="text" value=${label} /></div>`;',
        'html`<b style="top: ${y}px">Edit</b>`;',
        'html`<path ...${{ d: "M0 0" }} />`;',
        'html`<${Button} text="Update" />`;',
        "html`<div>${entries.map((entry) => html`<li>${entry}</li>`)}</div>`;",
        "html`<!-- <h3>Edit</h3> --><p>${text}</p>`;",
        "String.raw`no markup`;",
        "const text = `<h3>Edit</h3>`;",
        "// html`<h3>Edit</h3>`;",
    ])("allows %j", (code) => {
        expect(keptTemplateElements(code)).toEqual([]);
    });

    it("names the line of each template", () => {
        expect(
            keptTemplateElements(
                "const a = html`<b>${x}</b>`;\nconst b = html`<b>x</b>`;\n" +
                    "const c = html`<div>\n${html`<i>x</i>`}</div>`;",
            ),
        ).toEqual(["2 → <b>", "4 → <i>"]);
    });

    // Parses every source file, so it gets the timeout of rule K's scan.
    it("no production file has one", () => {
        const offenders = listSourceFiles().flatMap((file) =>
            keptTemplateElements(readSource(file)).map(
                (site) => `${file}:${site}`,
            ),
        );
        expect(
            offenders,
            `write the element's text or one of its attributes as an ` +
                `interpolation, such as <h3>\${"Edit Activity"}</h3>, so that ` +
                `every drawing gets its own (ADR ARC-6)`,
        ).toEqual([]);
    }, 60_000);
});

/** Rule F targets. Shared infrastructure leaves are for infrastructure only. */
function isAllowedCrossFeatureTarget(
    target: string,
    fromInfrastructure: boolean,
): boolean {
    if (target === "src/index") {
        return false;
    }
    if (/^src\/[^/]+\/domain\//.test(target)) {
        return true;
    }
    if (/^src\/[^/]+\/service$/.test(target)) {
        return true;
    }
    if (/^src\/shared\/domain\//.test(target)) {
        return true;
    }
    const isSharedInfraLeaf =
        /^src\/shared\/infrastructure\//.test(target) ||
        /^src\/assets\//.test(target) ||
        /^src\/types\//.test(target);
    return isSharedInfraLeaf && fromInfrastructure;
}
