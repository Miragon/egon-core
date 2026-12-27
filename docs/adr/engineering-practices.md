# Engineering practices

The toolchain, code formatting, local runtime, how work is delivered to
`main`, and how coding agents are guided.

## <a id="eng-1"></a>ENG-1 — Use a standalone toolchain with exact pins

- Status: accepted
- History: 2026-07-20 decided (ADR 0004); 2026-09-14 TypeScript 7 for
  typechecking with a TypeScript 6 API alias (ADR 0035); 2026-12-21 the
  declaration emit gives relative specifiers explicit `.js` paths, and
  Bundler resolution is scoped to the repository's own configs, because
  hosts type-check the published declarations with their own settings;
  2026-12-25 the supply-chain rules of the modeler suite, which takes each
  core release without its own age gate: no npm version younger than 7
  days, no install script unless listed, Dependabot cooldown of 7 days
- Enforced by: `scripts/__tests__/supply-chain-config.spec.mjs` (supply
  chain), `pin-check` in CI (exact pins)

**Context.** The extracted code used to build inside the egon.io Angular
workspace. As a library, it must build, test, and verify itself with no host
application present, and its output must work with any bundler. The modeler
suite bundles the core from a GitHub release archive, which its own age gate
does not reach.

**Decision.**

- **Build:** Vite in library mode produces ESM, `.d.ts` files through
  `vite-plugin-dts`, and a compiled `style.css`. There is no CJS build
  ([REL-1](release-and-distribution.md#rel-1)). The declaration emit
  rewrites each relative specifier to an explicit `.js` path
  (`scripts/declarationSpecifiers.mjs`), so Node16 and NodeNext hosts
  resolve the declarations too.
- **Test:** Vitest ([TST-1](testing.md#tst-1)).
- **Static checks:** ESLint (flat config with typescript-eslint), and
  `yarn typecheck` across the library, spec, and demo tsconfigs.
- **Package manager:** Yarn 4 through corepack, pinned in `packageManager`.
  npm and npx are not used.
- **Dependencies:** every dependency is pinned to an exact version, so each
  upgrade is a reviewable change.
- **Supply chain:** the rules of the modeler suite, in Yarn's terms
  (`.yarnrc.yml`).
    - Yarn resolves no npm version younger than 7 days
      (`npmMinimalAgeGate`, also set on the `@miragon` scope, which does not
      inherit it). No package is exempt (`npmPreapprovedPackages` is
      empty), Miragon's own included.
    - No install script of a dependency runs (`enableScripts: false`) unless
      `dependenciesMeta` in package.json builds it. A dependency with a
      script that is not listed there fails the install (`logFilters` makes
      `YN0004` an error), so each one is reviewed and listed as built or not.
    - No git dependency (`approvedGitRepositories` is empty): it would
      bypass the age gate.
    - Dependabot's cooldown is 7 days, majors 14, for npm and GitHub
      Actions, so it proposes no version the age gate refuses.
    - The installed-package journeys
      ([TST-3](testing.md#tst-3)) resolve without a lockfile and take the
      repository's age gate.
- **TypeScript 7 for typechecking:** `@typescript/native` is
  `npm:typescript@7.x` and provides `tsc`. `typescript` is an alias for
  `npm:@typescript/typescript6@6.x`, which provides the JavaScript compiler
  API that typescript-eslint, vite-plugin-dts, and the source-analysis tests
  import. All repository configs use ESNext modules and Bundler resolution,
  with no `baseUrl`. This governs how the sources are written, not how hosts
  type-check the package ([REL-1](release-and-distribution.md#rel-1)).

**Rejected alternatives.**

- **Rely on Dependabot's cooldown alone:** `yarn add`, `yarn up` and an
  edited package.json resolve without it.
- **Exempt `@miragon/modeler-api`, Miragon's own contract, so the core
  follows each of its releases at once:** nothing has to move in step. Hosts
  match the contract on its major (`apiVersionsCompatible`) and tell a merge
  conflict apart across copies (`isMergeConflict`), so a host on a newer
  release runs the core's copy beside its own until the core follows.
- **Take the contract as a ranged peer dependency, so one copy serves the
  host and the core:** `meta.apiVersion` would then name the host's release,
  which the core never ran the conformance kit against. The contract has
  each modeler pin the release it implements ([API-4](public-api.md#api-4)).
- **Go back to TypeScript 6:** the migration was explicitly requested to keep
  TypeScript 7's native compiler.
- **Install the compatibility package next to TypeScript 7 without the
  alias:** typescript-eslint imports `typescript` directly.

**Consequences.**

- `yarn build`, `yarn test`, `yarn lint`, and `yarn typecheck` together are
  the full local verification. CI needs nothing from egon.io.
- The age gate applies only when Yarn resolves a version. A version already
  in `yarn.lock` installs whatever its age, so `yarn install --immutable`
  never fails on it. A fix younger than 7 days, a security update included,
  waits, or gets a temporary `npmPreapprovedPackages` entry in its PR, which
  also changes the spec that pins the list.
- Two compiler implementations are installed. Every upgrade must check both
  the CLI path and the API path. An upgrade of vite-plugin-dts must keep its
  `beforeWriteFile` hook, which the specifier rewrite runs in.

## <a id="eng-2"></a>ENG-2 — Format with Prettier, configured to the existing style

- Status: accepted
- History: 2026-07-21 decided (ADR 0006); 2026-12-09 the files Release
  Please writes left out, because its release PR failed the format check

**Context.** `eslint-config-prettier` was installed, but no formatter was set
up, and CI needed a format check. The code already had a de facto style:
4-space indentation, double quotes, semicolons, and about 80 columns.

**Decision.** `.prettierrc.json` writes down that style. `tabWidth: 4` is the
only deviation from Prettier's defaults. `printWidth: 80`, `semi`,
`singleQuote: false`, and `trailingComma: "all"` are set explicitly even
though they are defaults. `yarn format` rewrites files, and
`yarn format:check` runs in CI on every PR. There is no pre-commit hook; CI is
the backstop.
`.prettierignore` leaves out `CHANGELOG.md` and
`.release-please-manifest.json`. Release Please writes both, nobody edits them
by hand ([REL-2](release-and-distribution.md#rel-2)), and a formatting commit
on the release PR is lost whenever Release Please rewrites that PR.

**Rejected alternatives.**

- **Prettier's default 2-space indentation:** this would have reindented
  almost every file (116 files instead of 15) and destroyed `git blame`.
- **ESLint stylistic rules:** ESLint has deprecated them.
- **No formatter:** style would be left to review comments.

**Consequences.**

- The config is settled. Changing it means reformatting the whole repo.
- Prefer typed fixes to suppressions that depend on line position, such as
  `@ts-expect-error`. Those can stop working when Prettier rewraps a line.

## <a id="eng-3"></a>ENG-3 — Use Node 24 and portless for demo routing

- Status: accepted
- History: 2026-09-06 decided (ADR 0022)

**Context.** Linked worktrees often run demos at the same time. A fixed Vite
port collides, and a random port is awkward for people and for browser
automation. Portless gives stable, named `.localhost` routes and adds a prefix
per worktree, but it needs Node 24, and local development and CI must use the
same runtime. Portless's default HTTPS listener also needs local certificates
and a privileged port.

**Decision.**

- **Node:** `.nvmrc` pins Node 24, and CI reads it.
- **Proxy:** portless is pinned and serves the demo over loopback HTTP:
    - proxy port 1355, which `PORTLESS_PORT` overrides
    - `.localhost` routing, with LAN mode off and no hosts-file sync
    - proxy state in a shared temporary directory, which `PORTLESS_STATE_DIR`
      overrides, so it can run alongside an unrelated default portless proxy
- **Routes:** the demo and the e2e tests use the routes `egon-core-demo` and
  `egon-core-e2e`.
- **Launcher:** a shared launcher checks the Node major version, forwards
  shutdown signals, and leaves the proxy running.
- **URL handoff:** Vite prints `EGON_DEMO_READY <url>` once it is listening,
  and Playwright reads that URL as its `baseURL`.

**Rejected alternatives.**

- **Fixed ports:** parallel worktrees collide.
- **Random ports without named routes:** the e2e runner would need its own way
  to discover the port.
- **Portless's default HTTPS:** the certificate and privileged-port setup adds
  friction without improving loopback testing.
- **Change the contributor's nvm default:** `.nvmrc` selects the Node version
  for this repository only.

**Consequences.**

- Run `nvm install` and `nvm use` before `yarn install`. Older Node versions
  get an actionable error.
- Manual and e2e demos can run side by side, including across worktrees.
- The proxy may keep running after the demo stops. This is by design.

## <a id="eng-4"></a>ENG-4 — Deliver trunk-based; hide unfinished work behind internal flags outside the domain

- Status: accepted
- History: 2026-10-26 decided (ADR 0042)

**Context.** Release Please cuts releases from `main`
([REL-2](release-and-distribution.md#rel-2)), so every merge reaches the VS
Code host, and later the WPS web app, with the next release. The domain-model
rework reshapes the core over many weeks ([ARC-7](architecture.md#arc-7)). Long-lived
branches would conflict with each other and would integrate late. Three
existing decisions constrain where a flag can live:

- Any option on `EgonClientConfig` is a public promise
  ([API-1](public-api.md#api-1)).
- Runtime state must be instance-scoped ([ARC-5](architecture.md#arc-5)).
- Every editor session builds its own injector
  ([ARC-6](architecture.md#arc-6)).

**Decision.** Work lands on `main` in small PRs from short-lived branches. A
PR is merged within about two days and passes the full CI gate. There are no
long-lived feature branches.

Unfinished work is hidden by the cheapest technique that works, in this order:

1. **Inert code.** A new domain object merges unwired. Nothing calls it, so no
   flag is needed.
2. **Branch by abstraction.** Once characterization tests pass, a
   behavior-preserving change swaps the implementation behind the existing
   seam. No flag is needed.
3. **Internal feature flag.** Only for a user-visible behavior change that
   cannot land in one small PR.

Bug fixes land directly with their regression test and never go behind a
flag.

Feature flags follow these rules:

- **One typed registry.** All flags are defined in one typed registry outside
  every `domain/` folder, and every flag defaults to `false`.
- **Instance-scoped.** The registry is a value in the client's injector, like
  `config.textRenderer`, and it reaches every editor session.
- **Read outside the domain.** Only service and infrastructure code read
  flags. The adapter or service chooses between two domain implementations,
  and each implementation has a single behavior.
- **Not public API.** Flags are not in `EgonClientConfig` or `src/index.ts`.
  Tests switch them on through the internal injection point. Exposing a flag
  to hosts is a public API change and needs its own decision.
- **Tested in both states.** While a flag exists, the affected tests run with
  the flag off and on.
- **Removed on schedule.** Each flag is created together with the issue that
  removes it. The flag and the old path are deleted once the flipped default
  has shipped in one release without regressions.

Commit types follow the user-visible effect. Inert code, branch by
abstraction, and flag removal are `refactor:`. The PR that flips a default is
`feat:` or `fix:`, so the changelog describes the change once.

The registry arrives with the first change that needs a flag. Until
then, no flag code exists.

**Rejected alternatives.**

- **Long-lived feature branches per phase:** late integration, merge
  conflicts with sibling work, and reviews too large to read.
- **Host-facing runtime flags in `EgonClientConfig`:** each flag would be a
  semver promise on a frozen API, and hosts would see half-finished behavior.
- **Build-time flags (Vite `define`):** one published build serves all hosts,
  and one test run could not exercise both states.
- **Flags inside domain code:** Stryker mutates both branches, so tests must
  kill mutants in both ([TST-4](testing.md#tst-4)), and one branch is deleted
  later anyway.
- **A third-party flag service:** it adds a runtime dependency and network
  access to a host-independent library.

**Consequences.**

- Diffs stay small, and `main` is always releasable.
- Existing architecture rules already enforce the key constraints. Domain
  purity keeps the registry out of `domain/`, and the public-surface freeze
  keeps it out of `src/index.ts`.
- While a flag exists, published packages contain an unreachable code path,
  and the affected tests run twice.
- Flag debt is possible if removal slips. Only the removal issue and review
  guard against it; no tool does.
- Hosts cannot try a flagged change before its default flips. This is
  accepted.

## <a id="eng-5"></a>ENG-5 — Comments explain why; no issue or PR references

- Status: accepted
- History: 2026-10-26 decided; 2026-12-01 the exception that kept upstream
  method names in comments removed, because there are no sync rounds left to
  pair them for ([FND-3](foundations.md#fnd-3))
- Enforced by: rule K in `src/architecture.spec.ts`

**Context.** Comments had grown into multi-paragraph change logs. About one
line in nine was a comment. They retold how a bug was found ("until issue N the
renderer…"), restated what the next line does, and cited issues and PRs over a
hundred times. History in a comment goes stale with the next change and
duplicates `git log`. Issue numbers mean nothing without a lookup, and they
break when the code moves to the WPS repository.

**Decision.** A comment exists only to explain **why**: an invariant, a
library quirk, why the obvious approach fails, a file-format constraint. Names
carry the **what**. A vague name gets renamed instead of a comment. Comments,
code, and documentation carry no issue or PR numbers and no links to issues or
pull requests.

These stay:

- ADR IDs (`ADR ARC-4`), as [the log](README.md#decision-ids) requires.
- The spec header that explains a spec's tier ([TST-2](testing.md#tst-2)).
- Pragmas and their reasons (`Stryker disable`, `eslint-disable`).
- JSDoc on the public surface, because it ships in the `.d.ts`.

History that the code still has to handle stays, for example the legacy file
shapes that import repair translates. `CHANGELOG.md` is generated by Release
Please and is exempt.

**Rejected alternatives.**

- **Keep issue references for traceability:** `git blame` reaches the commit,
  and the commit reaches the PR. A comment adds a second copy that is not kept
  up to date.
- **A lint rule instead of an architecture rule:** no maintained ESLint rule
  matches issue numbers in comments. The raw-source scans in
  `architecture.spec.ts` already do this kind of check.

**Consequences.**

- Reading a fix's history means `git log -L` or `git blame`, not the comment.
- The rule matches `#` plus up to five digits, so a comment or doc that
  needs a short hex colour has to spell it with six digits.

## <a id="eng-6"></a>ENG-6 — Agent guidance is layered: ADRs decide, path rules constrain, skills hold procedures, permissions and hooks lock

- Status: accepted
- History: 2026-12-01 decided
- Enforced by: the permissions and hooks in `.claude/settings.json`

**Context.** Claude Code is this repository's primary coding agent.

- `.claude/skills` was one symlink with the target `.agents/skills`. The
  target resolved to `.claude/.agents/skills`, which does not exist, so Claude
  Code loaded no skill from this repository. Claude Code documents a symlink
  for a single `<skill-name>` entry, not for the `skills` directory.
- `AGENTS.md` is loaded in every session. A per-layer rule written there costs
  context on every task, including tasks that never touch that layer.
- Guidance that the model reads is advice. A constraint such as the npm ban
  ([ENG-1](#eng-1)) holds only if something outside the model applies it.
- An upstream skill pack (`mattpocock/skills`, MIT) was evaluated. Some of its
  skills are procedures this repository lacked. Others contradict decisions
  recorded here.

**Decision.** Guidance is layered by mechanism. Each layer holds one kind of
content:

| Mechanism                                        | Holds                                                 | Takes effect                                       |
| ------------------------------------------------ | ----------------------------------------------------- | -------------------------------------------------- |
| ADRs in `docs/adr/`                              | decisions and their reasons; the only source of truth | when read                                          |
| `AGENTS.md`                                      | repo-wide facts every session needs; tool-neutral     | every session                                      |
| Path-scoped rules in `.claude/rules/*.md`        | short per-layer constraints, each citing decision IDs | when Claude reads, writes or edits a matching file |
| Skills in `.agents/skills/<name>/`               | procedures                                            | when invoked or matched by description             |
| Permissions and hooks in `.claude/settings.json` | locks that must not depend on the model               | always                                             |

- **Path rules.** A rule file names its files in YAML frontmatter (`paths:`).
  There is one rule for each layer (`domain/`, `service/`,
  `infrastructure/`) and one for browser specs. A rule states constraints and
  cites the decisions that own them. It does not repeat their reasons. Rule
  files are documentation, so they carry no issue or PR references
  ([ENG-5](#eng-5)).
- **Skills.** A skill lives in `.agents/skills/<name>/` and is linked from
  `.claude/skills/<name>`, one link per skill.
- **Third-party skills.** They are vendored at a pinned commit and are not
  installed as a plugin. `.agents/skills/THIRD-PARTY.md` lists each one with
  its source, commit, license, and local edits. A vendored skill stays
  byte-for-byte identical to its source except for the edits listed there.
- **Permissions.**
    - npm and npx are denied ([ENG-1](#eng-1)).
    - Claude asks before it edits `src/architecture.spec.ts`
      ([ARC-2](architecture.md#arc-2)), `vite.config.mts` (the coverage
      thresholds, [TST-1](testing.md#tst-1)), or `mutation-baseline.json`
      (the per-file floors, [TST-4](testing.md#tst-4)).
    - Edits to `CHANGELOG.md` and `.release-please-manifest.json` are denied
      ([REL-2](release-and-distribution.md#rel-2)).
- **Hooks.**
    - After each file edit, the edited file is formatted with Prettier
      ([ENG-2](#eng-2)).
    - Before Claude stops, if files under `src/` differ from `origin/main`,
      committed or not, and that state has not been checked yet, typecheck,
      lint, and the architecture spec run. A failure is handed back to Claude
      once for each state of those files.
- **No hook enforces test-first.** No tool can prove the order, and a gate
  misfires on refactors and wiring ([TST-5](testing.md#tst-5)).

**Rejected alternatives.**

- **Install the upstream pack as a plugin:**
    - Individual plugin skills cannot be hidden.
    - Its ADR format, one numbered file per decision, contradicts
      [this log](README.md#how-this-log-works).
    - Its `tdd` skill drops the refactor step and asks the user to confirm
      test seams. [TST-4](testing.md#tst-4) removes equivalent mutants by
      simplifying the code, and [TST-2](testing.md#tst-2) already decides the
      tier and the harness.
    - A plugin updates itself, so guidance would change without a reviewed
      diff.
- **Keep all guidance in `AGENTS.md`:** every session would pay for every
  layer's rules, and the repo-wide facts would be harder to find among them.
- **A hook that blocks production edits until a spec changed:** it cannot
  tell a behaviour change from a refactor or from wiring, and it proves only
  that a spec file was touched ([TST-5](testing.md#tst-5)).
- **One symlink for the whole `.claude/skills` directory:** Claude Code
  documents a symlink for a single skill entry only, so a directory link
  relies on behaviour that is not documented. The earlier link was broken,
  so it shows nothing about a correct one, and none was tested.

**Consequences.**

- Rules, permissions, and hooks are specific to Claude Code. Other agents see
  `AGENTS.md`, the ADRs, and the skills. CI stays the gate for every
  contributor, whatever tool they use.
- A rule can drift from its decision. Each rule therefore cites decision IDs,
  and it changes in the same PR as the decision.
- A rule whose YAML frontmatter does not parse is applied to every file, and
  nothing reports it.
- Permission rules guard against slips. They are not a security boundary.
- The hooks cost well under a second per edit, and a few seconds per stop
  when source files changed.
- Updating a vendored skill is a manual, reviewed change to the skill and to
  `THIRD-PARTY.md`.
