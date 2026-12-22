# Release and distribution

What the package ships and how a version is released.

## <a id="rel-1"></a>REL-1 — Ship ESM, three entries and one stylesheet

- Status: accepted
- History: 2026-07-20 ESM-only build (ADR 0004); 2026-09-11 single public
  stylesheet (ADR 0028); 2026-09-13 bundled color picker (ADR 0038);
  2026-09-15 `./icons` entry (ADR 0039); 2026-12-07 `./collaborative` entry
  and `@miragon/modeler-api` as a runtime dependency, because the
  collaborative-modeler facade is published ([API-4](public-api.md#api-4));
  2026-12-21 the declarations resolve under Node16 and NodeNext as well as
  Bundler, with the host requirements stated, because under NodeNext every
  export silently degraded to TypeScript's error type; 2026-12-22 the
  package ships diagram-js's license notice too, because the core compiles
  code ported from it into its own chunks
  ([ARC-13](architecture.md#arc-13))
- Enforced by: architecture rule G; `yarn test:package`, which type-checks
  the installed declarations under Bundler and NodeNext
  ([TST-3](testing.md#tst-3)); the build, which fails on a declaration
  specifier it cannot resolve

**Context.** Hosts bundle the package at runtime, but they type-check it with
their own compiler settings. A VS Code webview, for example, often shares a
Node16 or NodeNext tsconfig with its extension. Whether the published archive
is usable depends on what a host has to import and configure.

**Decision.**

- **Format:** ESM only. The package has three entries, `dist/index.js`
  (main), `dist/icons.js` (data only, [ICO-5](icons.md#ico-5)) and
  `dist/collaborative.js` (the collaborative-modeler facade,
  [API-4](public-api.md#api-4)), each with type declarations. The entries
  share chunks, so a host that imports two of them loads the shared code
  once. `exports` and `files` are locked
  ([API-1](public-api.md#api-1)).
- **Type declarations:** each entry's declarations resolve under
  `moduleResolution` `Bundler`, `Node16` and `NodeNext`, whether or not the
  host skips library checks. The package is `"type": "module"`, so every
  relative specifier in an emitted `.d.ts` carries an explicit `.js` path,
  and a directory becomes its `/index.js`. The build rewrites them from the
  Bundler-style sources ([ENG-1](engineering-practices.md#eng-1)). Hosts need
  the `DOM` lib, because the declarations, and those of
  `@miragon/modeler-api`, name DOM types such as `HTMLElement`,
  `AbortSignal` and `Element`. Hosts need TypeScript 5.0 or newer, the first
  version with Bundler resolution. The package test checks only the
  repository's TypeScript 7, so a declaration that needs a newer version
  changes this decision. `moduleResolution` `node10` and CommonJS host files
  are not supported.
- **Styles:** there is one host-facing stylesheet, `egon-core/style.css`. It
  contains diagram-js's base stylesheet, egon-core's font, minimap, and mask
  rules, and their assets. Hosts import only this stylesheet, and they still
  provide a canvas container with a size.
- **Dependencies:** JavaScript dependencies are left out of the bundle and
  declared as runtime dependencies. The one exception is `react-colorful`,
  which is bundled and mapped onto diagram-js's Preact
  ([EDT-2](editor-features.md#edt-2)). Its license notice ships in the
  package, and so does diagram-js's, for the code ported from it into the
  core's sources ([ARC-13](architecture.md#arc-13)). Consumers never need
  React. `@miragon/modeler-api` is a runtime
  dependency that only the collaborative entry imports: neither the main
  entry nor any chunk it loads imports it, so an `EgonClient` host's bundle
  does not contain it.
- **Side effects:** `sideEffects` lists only styles. Runtime modules must have
  no side effects at import time, or bundlers will tree-shake incorrectly.

**Rejected alternatives.**

- **A CJS build:** the targets are browser apps that use bundlers.
- **Bundle the declarations per entry** (vite-plugin-dts `bundleTypes`,
  API Extractor): the main and collaborative entries share `EgonClient`, a
  class with private members, and the scope enums. Per-entry copies would be
  nominally incompatible across `egon-core` and `egon-core/collaborative`.
- **Author the sources under NodeNext, or write `.js` into every source
  import:** a sweep across all sources for what one build step fixes, and
  diagram-js has no `exports` map for its deep subpaths.
- **A `dist/package.json` with `"type": "commonjs"`, or `.d.cts`
  declarations:** both misstate the module format of an ESM package.
- **`typesVersions` for `node10`:** TypeScript 7 removed `node10`.
- **Have hosts import diagram-js and bpmn-font styles themselves:** the source
  demo hid missing package CSS exactly this way.

**Consequences.**

- Consumers on legacy CJS setups need a bundler.
- Declarations outside the entries' type closure keep Bundler-only imports,
  such as deep diagram-js subpaths and a repository-only ambient module. No
  host reaches them, because `exports` blocks deep imports and diagram-js
  types stay off the public surface ([API-1](public-api.md#api-1)). If the
  surface ever reaches them, the NodeNext package check fails.
- Package-level guarantees are checked by tests ([TST-3](testing.md#tst-3)),
  not assumed.

## <a id="rel-2"></a>REL-2 — Release with Release Please to immutable GitHub Release archives

- Status: accepted
- History: 2026-09-11 decided (ADR 0029); 2026-09-14 release configuration
  tested against the action's bundled version (ADR 0037)

**Context.** There was no semantic-version release process and no
distribution channel. Installing from Git tags would make consumers run our
build, and a package registry would add credentials and a channel we do not
need. A versioned archive URL must never change once consumers use it, but
several things can publish the wrong commit or overwrite a version:

- release events and manual recovery
- branch names and tags that move
- partial uploads and reruns

**Decision.**

- **Versioning:** Release Please maintains one release PR, `CHANGELOG.md`,
  the package version, `v<version>` tags, and GitHub Releases. It works from
  conventional commits on `main`, and CI checks PR titles. Below 1.0.0, fixes
  bump the patch version, and features and breaking changes bump the minor
  version.
- **Distribution:** GitHub Releases are the only channel, and consumers
  install the release asset URL. When a release is published, a workflow:
    1. resolves the exact tag
    2. downloads that commit's source archive
    3. checks that tag, package, and manifest agree
    4. installs dependencies immutably and packs `egon-core-<version>.tgz`
    5. validates the archive with the isolated consumer
       ([TST-3](testing.md#tst-3))
    6. uploads only that archive
- **Immutability:**
    - The workflow checks identity again right before uploading, and verifies
      the uploaded asset by checksum.
    - A rerun never replaces an asset. If the contents match, it succeeds; if
      they conflict, it fails.
    - Manual recovery may validate any ref, but it uploads only to an existing,
      matching release. It never creates or retags one.
- **Configuration tests:** the release configuration tests run against both
  the installed `release-please` and the version bundled in the pinned workflow
  action, through the `release-please-action-implementation` alias. Update the
  alias together with the action SHA, and remove it when the versions match
  (`docs/Releasing.md`).

**Rejected alternatives.**

- **Publish to npm or GitHub Packages:** this adds a registry and its
  credentials without a consumer who needs them.
- **Install from Git tags:** consumers would get repository source and need
  our build toolchain.
- **Build from `main` or the release's `target_commitish`:** either can move
  independently of the version tag.
- **Replace the asset on rerun:** a versioned dependency URL must stay
  immutable. A conflict requires a new version.
- **Downgrade release-please to the action's version, or update the expected
  version without testing the action's copy:** the first discards a requested
  upgrade, and the second loses the guarantee that the tests cover what
  actually runs.

**Consequences.**

- A release is a normal release PR: it is gated by CI and squash-merged. There
  is no registry job or registry credential.
- Release Please needs a GitHub App with write access to Contents and Pull
  requests, so that its PRs and release events trigger workflows.
- A new release cannot be installed until its archive is validated and
  uploaded. If validation fails, the release has no asset, and it can be
  recovered without changing its identity.
- App permissions and event delivery are checked after merging, as described
  in `docs/Releasing.md`.
- The WPS host integration is meant to depend on the built release archive.
