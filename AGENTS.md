# AGENTS.md

## What this is

The standalone core for drawing and editing domain stories, built on
[diagram-js](https://github.com/bpmn-io/diagram-js) and extracted from
[WPS/egon.io](https://github.com/WPS/egon.io). It must stay **host-independent**:
the core owns canvas, model, and domain logic; persistence, dialogs,
notifications, and file downloads belong to hosts (VS Code webview today, the
WPS web app as the end goal). `EgonClient` is the public API, and
`egon-core/collaborative` its facade for collaborative-modeler hosts
(ADR API-4); hosts import only from the package entries `src/index.ts`,
`src/icons.ts`, `src/collaborative.ts` and `src/document.ts` (ADR API-1).

## Commands

- `yarn build` — vite library build (ESM + `.d.ts` via vite-plugin-dts + style.css)
- `yarn test` / `yarn test:watch` — vitest unit tier: the `domain` project
  (node, `src/**/domain/**/__tests__/**`, and the growth specs of
  infrastructure passes over plain stand-ins) and the `unit` project (jsdom);
  `yarn test:domain:watch` watches the domain project alone. Config lives in
  `vite.config.mts`
- `yarn test:browser` / `yarn test:browser:watch` — vitest browser project
  (headless chromium, `*.browser.spec.ts`); `yarn test:all` runs all
  three projects without coverage
- `yarn test:coverage` — domain, unit and browser projects with merged coverage and
  per-layer thresholds (needs `yarn playwright install chromium`).
  `yarn test:coverage:ratchet` raises a layer's threshold once it gains a
  whole point (ADR TST-1); commit that config change with the PR.
- `yarn test:mutation` — Stryker over every domain file, incremental, for the
  local loop; `yarn test:mutation --mutate <file>` mutates one file, which
  its floor judges, not the global `break` threshold.
  `yarn test:mutation:full` is the full run CI does. Reports land in
  `reports/mutation/`
- `yarn test:mutation:gate` — checks the last run over every domain file
  against the floors in `mutation-baseline.json` (ADR TST-4);
  `--update` raises them, from a `yarn test:mutation:full` report only.
  Commit the raised floors with the PR
- `yarn lint` / `yarn format` — eslint / prettier
- `yarn typecheck` — checks library, spec, and demo tsconfigs; run it, not bare `tsc`
- Yarn 4 (pinned via `packageManager`) — never use npm/npx

## Architecture (enforced, not just documented)

- ADRs in `docs/adr/` are the source of truth. They are grouped into topic
  files (`architecture.md`, `public-api.md`, `testing.md`, …), and each
  decision has a stable ID such as `ARC-4`. Read the relevant topic before
  structural changes. Record new lasting decisions in their topic, or edit the
  existing decision in place with a `History` entry, as described in
  `docs/adr/README.md`. Cite decisions by ID (`ADR ARC-4`).
- `src/architecture.spec.ts` runs executable layout rules (archunit graph +
  raw-source scans) in the normal test suite. **Rules are regression locks:
  fix the code, never relax a rule to make CI pass.**
- Domain purity is path-based: every `**/domain/` folder imports only relative
  modules and only other domain files — no diagram-js, no DOM, no packages.
  Framework access goes through ports defined in `domain/`, implemented outside.
- Flat DDD feature layout (ADR ARC-1): `modeler/ story/ iconSet/
labelDictionary/ shared/`, each feature with up to three layers (`domain/`,
  `service/`, `infrastructure/`).
- Multi-instance safety: no module-level mutable state (ADR ARC-5, rule H).
  State lives on didi-instantiated services.

## Test-first in every layer; mutation gate on the domain

Use the `tdd` skill (`.agents/skills/tdd/`) for any behaviour change under
`src/`.

- **Test-first in every layer** (ADR TST-5). Write the failing spec before
  the code. A bug fix starts with its regression test. Wiring (didi module
  definitions, re-exports, composition roots), type-only changes, and
  presentation with no independent expected value are exempt; the browser
  specs of the behaviour they serve must stay green.
- **The canvas decides the tier, the layer decides the test doubles**
  (ADR TST-2, ADR TST-5). Domain specs are unit specs without test doubles.
  Service specs replace ports only. A service or infrastructure spec that
  makes the canvas run is a browser spec against real diagram-js, not a unit
  spec that mocks it.
- **Domain objects own invariants and return decisions** (ADR ARC-7).
  Infrastructure applies those decisions through diagram-js commands, so
  undo stays with diagram-js.
- **Mutation gate on domain files only** (ADR TST-4). The `tdd` skill has
  the scores and the procedure. Service and infrastructure code are held by
  their layer's coverage threshold (ADR TST-1).

## Agent guidance (ADR ENG-6)

- ADRs in `docs/adr/` decide. Guidance that restates a decision cites its ID
  and changes in the same PR as the decision.
- `.claude/rules/` holds path-scoped, per-layer constraints for Claude Code.
- Skills are procedures in `.agents/skills/<name>/`, linked per skill from
  `.claude/skills/<name>`. A new skill needs its own link.
- `.claude/settings.json` holds the permissions and hooks: locks that must
  not depend on the model.
- Vendored third-party skills are listed in `.agents/skills/THIRD-PARTY.md`.

## Language (ADR FND-4)

The project's terms are defined in the root `GLOSSARY.md`.

- Use its terms in code, tests, docs, issues and PRs. Do not use a word that
  an entry lists under _Avoid_ for that entry's concept; it stays free for
  any other meaning and as part of another term.
- An existing identifier that disagrees with the glossary is renamed when a
  domain-object refactor touches it, not in a sweep (ADR FND-3).
- A rename that retires a spelling adds it to `RETIRED_NAMES` (rule AA in
  `src/architecture.spec.ts`), which keeps it out from then on (ADR FND-4).
- Change the glossary through the `domain-modeling` skill
  (`.agents/skills/domain-modeling/`).

@GLOSSARY.md

## Delivery: trunk-based (ADR ENG-4)

- Use short-lived branches and small PRs, merged within about two days. There
  are no long-lived feature branches.
- Hide unfinished work in this order:
    1. inert code (unwired domain objects);
    2. branch by abstraction;
    3. an internal feature flag, only for a user-visible change that cannot land
       in one PR.
- Bug fixes never go behind a flag.
- Flags are instance-scoped and default off.
    - They are never in `domain/`, `EgonClientConfig`, or `src/index.ts`.
    - The service or infrastructure caller chooses between two domain
      implementations.
    - Every flag has a removal issue.

## Relationship to upstream (ADR FND-3)

This repo is a fork of `WPS/egon.io` that owns its code and every name in it.
There are no sync rounds. Reading every supported egon.io file version and
writing files egon.io can open stays a hard promise. A host, egon.io included,
integrates through `EgonClient` and the file format, not through matching
source. Upstream adoption is welcome, but it is not a design constraint.

## Conventions

- Tests are colocated in `__tests__/` folders next to their subjects.
- Comments explain only **why**; names carry the what. No issue or PR
  numbers or links in code or docs (ADR ENG-5, enforced by
  `architecture.spec.ts`).
- PR titles must be conventional-commit style — `feat|fix|refactor|docs|chore`
  (enforced by CI); commits follow the same pattern.
- License is GPL-3.0-or-later — only compatible code may be ported in.

## Gotchas

- `yarn tsc` uses TypeScript 7 via `@typescript/native`; the `typescript`
  alias supplies the TypeScript 6 JavaScript API for linting and declarations.
  Shared configs use ESNext modules with Bundler resolution; the declaration
  emit rewrites relative specifiers to explicit `.js` paths, so the published
  `.d.ts` also resolve under Node16 and NodeNext (ADR REL-1).
- Yarn resolves no npm version younger than 7 days (`YN0016 … quarantined`),
  and a new dependency with an install script fails `yarn install` (`YN0004`)
  until `dependenciesMeta` in package.json lists it (ADR ENG-1).
- `sideEffects` in package.json only lists styles — keep runtime modules free
  of import-time side effects or bundlers will tree-shake incorrectly.
