# Testing

Test tiers, coverage, the domain mutation gate, test-first, timing specs,
and how the published package is validated.

## <a id="tst-1"></a>TST-1 — Two test tiers with merged, per-layer coverage gates

- Status: accepted
- History: 2026-07-24 decided (ADR 0013); 2026-09-14 Vitest 4 provider and
  explicit coverage inputs (ADR 0036); 2026-10-26 coverage merges both tiers
  and gates each layer, the exclusions are explicit; 2026-12-01 the unit
  project is no longer described as the place where ports and diagram-js are
  mocked, because [TST-5](#tst-5) decides test doubles per layer;
  2026-12-02 the unit tier splits into a node `domain` project and the jsdom
  `unit` project, every project restores spies and global stubs before each
  test, and the shared harness gains the story builder, held to domain
  purity by the builder-purity rule, and the port fakes, because domain
  specs must run without a DOM and every tier should build stories and
  replace ports through one harness instead of per-spec copies;
  2026-12-09 the coverage report moves from a PR comment to the CI job
  summary, because a comment on every push buried the PR conversation
- Enforced by: `coverage.thresholds` in `vite.config.mts`, checked by the CI
  `test` job; the builder-purity rule in `src/architecture.spec.ts`

**Context.** A real `EgonClient.create()` boot cannot run under jsdom.
diagram-js measures SVG with `getBBox`, which jsdom reports as zero, so the
canvas never renders and the boot path goes untested. The local `yarn test`
loop must stay fast. Downloading a browser and rendering for real on every run
would push people to skip tests.

Vitest collects coverage from the browser tier as well, but CI ran coverage
over the unit project only. At `32075e3` that reported 62.8% statements while
both tiers together covered 92.9%. The unit-only number pushed contributors toward brittle unit mocks for
adapter behaviour that browser specs already exercised. The only gate,
`src/**/domain/**` at 80% statements, sat 19 points below the measured 99.1%,
so it never caught a regression. Vitest's default coverage exclude list is
empty, so test helpers and fixtures counted as production code.

**Decision.**

- The unit tier is two Vitest projects, and `yarn test` and `test:watch` run
  both. Neither runs the real canvas. What a spec may replace with a test
  double depends on its layer ([TST-5](#tst-5)).
    - `domain` runs `src/**/domain/**/__tests__/**` and the story builder's
      spec under Node, without a DOM. Domain files import no DOM
      ([ARC-1](architecture.md#arc-1)), so these specs need no jsdom setup.
      `yarn test:domain:watch` runs it alone.
    - `unit` runs every other non-browser spec under jsdom.
- The browser tier is the `browser` project. It runs headless Chromium through
  `@vitest/browser-playwright` and includes only `*.browser.spec.ts` files. It
  runs alone with `yarn test:browser`.
- Every project sets `restoreMocks` and `unstubGlobals`, so a spy or a global
  stub never leaks into the next test and no spec resets them by hand.
- Shared helpers and fixtures live in `src/__tests__/`, which the architecture
  scans skip. `importFixture` loads fixtures as JSON modules and clones them on
  every call, so the same registry works in Node, jsdom, and the browser.
    - The story builder in `src/__tests__/builders/` builds element records,
      linked elements and story documents without a canvas. It imports only
      domain files, which an architecture rule enforces, so specs in every
      project can use it.
    - The port fakes in `src/__tests__/fakes/` are the in-memory fakes with
      real semantics that [TST-5](#tst-5) prefers for service specs.
- Coverage:
    - `yarn test:coverage` runs all three projects, `domain`, `unit` and
      `browser`, and merges their coverage into
      one report. CI runs it in a single `test` job that installs Chromium.
      Shard with blob reports only once the browser tier takes more than about
      60 seconds.
    - It includes every file under `src/`, so untested production files count.
      It excludes, explicitly, `src/**/__tests__/**`, `src/**/*.d.ts`,
      `src/types/**`, and the re-export entries `src/index.ts` and
      `src/icons.ts`.
    - Each layer has its own thresholds in `vite.config.mts`:
      `src/**/domain/**`, `src/*/service/**`, and `src/*/infrastructure/**`.
      Each starts at its measured merged value, rounded down.
    - **Ratchet.** A PR that raises a layer by one point or more raises its
      threshold in the same PR. `yarn test:coverage:ratchet` does this
      locally through Vitest's `autoUpdate`, rounded down to whole points.
      `autoUpdate` never runs in CI.
    - Lowering a threshold, or excluding production files, requires changing
      this decision.
    - The CI job summary of a PR shows the coverage and its delta against
      the newest green `main` run, which uploads its coverage summary as an
      artifact. There is no PR comment. A layer below its threshold fails
      the `test` job.
- Vitest, its browser provider, and its coverage packages are pinned to the
  same version.

**Rejected alternatives.**

- **One environment for everything (happy-dom or a heavier jsdom shim):** no
  DOM shim computes real SVG geometry.
- **Domain specs under jsdom:** environment setup made up about 70% of the
  unit run's time, and every domain spec file paid it without using a DOM.
  It would also let a domain spec lean on a DOM that domain code may not
  use.
- **Unit-only coverage (the original decision):** it understated coverage by
  30 points and rewarded mocking diagram-js over driving it.
- **One threshold for all of `src`:** the layers differ by up to 17 points
  (branches), so a single number is either slack for the domain or out of
  reach for infrastructure.
- **`autoUpdate` in CI:** it rewrites the config in a throwaway checkout.
  Thresholds change only through a reviewed diff.

**Consequences.**

- `yarn test` stays a fast loop over the domain and unit projects.
  `yarn test:coverage` needs Chromium
  locally (`yarn playwright install chromium`), and the CI coverage job
  downloads it.
- A browser spec must end in `.browser.spec.ts`. Otherwise it runs under jsdom
  and fails on `getBBox`.
- Browser specs count toward coverage, so adapter behaviour can be tested
  through the real canvas ([TST-2](#tst-2)). The mutation gate
  ([TST-4](#tst-4)) still runs only the unit tier, so domain logic needs
  unit specs.
- A flaky browser spec now also blocks the coverage gate.

## <a id="tst-2"></a>TST-2 — Specs that drive the canvas are browser tier

- Status: accepted
- History: 2026-07-26 decided (ADR 0014); 2026-10-26 adapter specs may move
  to the browser tier without losing coverage; 2026-12-02 `createTestDiagram()`
  exposes services and host events, the harness sets the host-event window to
  zero, fixed sleeps are out, and a leaked canvas fails its spec;
  2026-12-27 `createTestModeler()` boots `EditorEngine`, the assembly both
  facades run on, because it wired the adapters itself
- Enforced by: `src/__tests__/setup/browserLeakGuard.ts` (leaked canvases and
  icon stylesheets)

**Context.** The modeling-command suite was meant to use a real
`Diagram` in jsdom, but jsdom cannot support it:

- `canvas.addShape` reaches tiny-svg's `translate()` and then
  `SVGSVGElement.createSVGTransform`, which jsdom does not implement. No
  modeling command can run at all.
- `getBBox` returns zero, so label bounds and annotation resizing produce
  numbers no browser would.
- `canvas.viewbox().outer` is `{0,0}`, so `fitToScreen()` returns `NaN`.

**Decision.** A spec belongs in the browser tier if it causes
`canvas.addShape` or `canvas.addConnection` to run. That includes calls
through `modeling.*`, `commandStack.execute`, `copyPaste.*`, or `import()`.
Specs that never touch the canvas stay in the unit tier, for example event-bus
listeners, numbering arithmetic, and policies.

Coverage merges both tiers ([TST-1](#tst-1)). An adapter spec that mocks
diagram-js in the unit tier may move to the browser tier and drive the real
canvas instead, without losing coverage. Domain specs stay in the unit tier,
because the mutation gate ([TST-4](#tst-4)) runs only there.

There are two harness entry points:

- `createTestDiagram()` boots `EgonClient`, for specs that start from the
  public API. `services.get(token)` resolves a service in the editor session
  the client currently shows, never in an import candidate or a visual-export
  render. `events.next(name)`, `events.flush()` and
  `events.none(name, action)` observe host events.
- `createTestModeler()` boots the same assembly, `EditorEngine`
  ([ARC-6](architecture.md#arc-6)), without `EgonClient`, and exposes the
  injector, for command-level specs that build content with the story builder.

Never hand-roll a `new Diagram(...)`. A harness that boots differently from
the app tests something that does not exist. A spec that must see exactly
what a host gets may boot `EgonClient.create()` itself and clean up after
itself. By convention, each spec's header comment explains why the spec is in
its tier.

Host callbacks for `story.changed`, `viewport.changed` and `icons.changed`
are debounced by a window of 100 ms. The adapters read it from the internal
didi value `config.domainStoryHostEvents`. That value is test-only: it is not
on `EgonClientConfig`, and setting it through `additionalModules` does not make
it part of the [API-1](public-api.md#api-1) contract. `createTestDiagram()`
sets it to 0, so a debounced callback is one queued zero-delay timer and
`events.flush()` delivers it. The default window is held by the unit specs of
the debounce helpers and by one browser spec that boots `EgonClient.create()`
without the value.

Browser specs wait on observable state (`vi.waitFor`, `expect.poll`, an
event, or a promise the code under test settles), never on diagram-js timers
and never on a fixed sleep. A spec reaches hidden services through
`services.get` or the `createTestModeler()` injector, not through a probe
module of its own. A module passed in `additionalModules` is for what those
cannot do: replacing a port, setting an internal config value, injecting a
failure into a lifecycle step, or recording every editor session a client
creates.

**Rejected alternatives.**

- **A real `Diagram` in jsdom:** no command runs.
- **Mock `SvgTransformUtil` across an integration suite:** this mocks away the
  thing under test while looking like coverage.
- **Put everything in the browser tier:** this slows the default loop and takes
  specs out of the mutation gate's unit run.
- **Sleep past the debounce window:** every such spec pays the window, and a
  sleep sized for an idle machine fails under load.
- **Put the window on `EgonClientConfig`:** it would turn a test need into a
  host-facing option, and API-1 keeps test hooks off `EgonClient`.

**Consequences.**

- Modeling regressions show up in the browser tier. To keep that tier cheap,
  create one harness per `it` and clean it up in `afterEach`. Leaked canvases
  slow the tier down far more than the number of spec files, so the browser
  setup file fails a spec that leaves a canvas or an icon stylesheet behind.
- Waiting on diagram-js timers fails under load. For example, the post-drag
  click trap expires after 400 ms, so a step that relies on it fails on a busy
  machine.
- Harness specs run with a host-event window no host uses. A regression that
  shows only with the default window is caught by the unit specs and the one
  direct-boot browser spec, not by the rest of the tier.

## <a id="tst-3"></a>TST-3 — Public journeys run against the installed package

- Status: accepted
- History: 2026-09-06 Playwright journeys against the source demo (ADR 0021);
  2026-09-11 the same journeys run through an isolated package consumer (ADR
  0028); 2026-09-15 tree-shaking checks for the icons entry (ADR 0039);
  2026-12-02 the consumer type check covers a host test double
  ([API-1](public-api.md#api-1)); 2026-12-07 a collaborative journey on its
  own demo page and the contract package's absence from `EgonClient`
  bundles, because the `egon-core/collaborative` entry is published
  ([API-4](public-api.md#api-4)); 2026-12-10 journeys for replay, group
  removal, copy and paste, and the SVG export, and CI fails a journey that
  passes only on its retry, because a retry hid flaky journeys; 2026-12-21
  the consumer type check runs under NodeNext as well as Bundler, without
  skipping library checks, and a probe catches exports that degrade to
  TypeScript's error type, because declarations that NodeNext hosts could
  not resolve passed the Bundler-only check
  ([REL-1](release-and-distribution.md#rel-1)); 2026-12-27 a journey in
  plain Node for `egon-core/document`, because every other journey runs in a
  browser behind a bundler and could not tell that the entry loads without
  either

**Context.** Browser-tier fixtures may use infrastructure classes and the
injector. That is right for focused tests, but it does not prove that a host
can build an editor from the published contract. A demo built from source can
also pass while the package itself is broken, for example through:

- missing files
- wrong exports
- invalid CSS asset URLs
- undeclared runtime dependencies
- an incomplete `egon-core/style.css`
- type declarations that only the repository's own module resolution reads

**Decision.**

- `demo/__tests__/` holds a thin Playwright tier: user journeys plus focused
  stylesheet and asset checks. The journeys cover drawing and numbering,
  connecting with renumbering and undo/redo, label editing with autocomplete,
  recoloring, export/reset/import with malformed input, a replay through its
  replay steps, removing a group and other elements through the context pad
  and the Delete key, copy and paste with the keyboard, and the SVG export
  with its embedded story document. A collaborative
  journey on the demo page `collaborative.html` covers the
  `egon-core/collaborative` entry: drawing with a content change, exporting
  the text and importing it back byte for byte, a text merge with and
  without a conflict, a rejected text, and `destroy()`. A merge needs a
  second side, so the journey derives the outside text from a text the page
  exported and types it into the page; it never hands a story to the client
  past the page.
- Journeys use only the mouse and keyboard. They may inspect the DOM, rendered
  bounds, and exported JSON. They never reach into modeler internals or seed a
  story programmatically.
- The demo in `demo/` acts as a consumer. It imports only `egon-core`,
  `egon-core/icons`, `egon-core/collaborative`, `egon-core/document`, and
  `egon-core/style.css`, and ESLint enforces this. For
  local development, exact Vite aliases and TypeScript paths map those
  specifiers to the source.
- `yarn test:package` runs the same suite against the installed package:
    1. It packs the checkout, or takes an existing `.tgz`.
    2. It copies only the demo into a temporary project outside the repository.
    3. It installs the archive with exactly pinned Vite and TypeScript 7.
    4. It runs `demo/__tests__/documentJourney.mjs` in plain Node, without a
       bundler and without jsdom: the journey imports `egon-core/document`
       from the installed package, merges two edits of the cinema story and
       meets a conflict. Against `egon-core/collaborative` the same journey
       fails at the import, because diagram-js does not resolve in Node.
    5. It validates the asset URLs in the installed stylesheet.
    6. It type-checks the consumer, a host test double written only against
       the exported port types, and a probe that fails when an entry export
       degrades to TypeScript's error type. It does so once under Bundler and
       once under NodeNext resolution, neither skipping library checks
       ([REL-1](release-and-distribution.md#rel-1)). Then it
       production-builds the consumer.
    7. It runs the same Playwright suite against that build on its own portless
       route.

    No workspace link, source alias, or repository `node_modules` takes part in
    resolving the consumer. The run also builds a client-only consumer and one
    that imports the icons entry, to prove that unused starter artwork is
    tree-shaken out ([ICO-5](icons.md#ico-5)) and that neither bundle
    contains `@miragon/modeler-api`. It checks in the installed package that
    only the collaborative and the document entry import the contract
    package, and that they import it rather than bundling it
    ([API-4](public-api.md#api-4)), and that the document entry's chunks
    import nothing else ([REL-1](release-and-distribution.md#rel-1)).

- Release archives go through the same runner
  ([REL-2](release-and-distribution.md#rel-2)).

**Rejected alternatives.**

- **Only extend the Vitest browser tier:** injector-level fixtures can pass
  while the public API or real interactions are broken.
- **Move integration coverage to Playwright:** focused cases are faster and
  clearer in Vitest. The journeys are an acceptance layer, not a replacement.
- **Keep source imports and add CSS assertions:** the package could still be
  unusable.
- **Maintain a second, package-only demo or suite:** the two would drift and
  weaken the comparison between source mode and installed mode.
- **No retries in CI:** a flaky journey fails the run as well, but the report
  can no longer show whether the journey fails every time or only sometimes.

**Consequences.**

- Each journey gets a fresh browser context, and CI uploads screenshots and
  traces on failure. CI retries a failed journey once and still fails the
  run when the retry passes (Playwright's `failOnFlakyTests`): the retry
  only tells a flaky journey from a broken one in the report. A journey that
  is flaky under load is a defect of the journey. Package mode costs an
  extra install and production build in CI.
- The acceptance environment is Chromium, Node 24, Yarn 4, and portless.
- The demo also serves for manual exploration, but deliberately has no
  persistence, dialogs, downloads, or clipboard integration. It shows the
  SVG export in its side panel instead of downloading it, and drives the
  replay with its own buttons, as a host would.

## <a id="tst-4"></a>TST-4 — Gate domain code on per-file mutation scores

- Status: accepted
- History: 2026-10-26 decided (ADR 0041); Stryker setup and rollout pending;
  2026-12-01 the test-first rule moved to [TST-5](#tst-5), which applies it
  to every layer; 2026-12-02 the runner config names both unit-tier
  projects, since domain specs moved to the `domain` project; 2026-12-10
  Stryker, the per-file gate and the CI job are in place, and the global
  `break` threshold starts one point below the first full run (92.4%);
  2026-12-10 the global `break` threshold rose from 91 to 95, one point
  below the full run's score rounded down (96.19%), because removing the
  equivalent mutants of the label geometry and the color conversion raised
  the score; 2026-12-10 the surviving mutants outside the files then under
  refactoring are killed or simplified away, the full run scores 99.5%, and
  `break` rises from 95 to 98 with `high` at 99 and `low` at 98;
  2026-12-11 the last floor below 100% goes, because the unused filename
  sanitizer, a host concern under [ICO-1](icons.md#ico-1), is deleted; the
  full run scores 100%, and `break` rises from 98 to 99 with `high` at
  100 and `low` at 99
- Enforced by: `scripts/mutation-gate.mjs` against `mutation-baseline.json`,
  run after a full Stryker run (`stryker.config.mjs`) by the CI job
  `mutation-domain`; a raw-source rule for disable comments in
  `src/architecture.spec.ts`

**Context.** At `32075e3` the domain layers had 99.1% statement coverage but
an 85.1% Stryker mutation score: 124 surviving mutants, 52 of which pointed at
missing assertions. Coverage cannot detect a missing rule. The
group-as-activity-source bug sat in a domain function with 99% branch
coverage.

Stryker's `thresholds.break` applies to a whole run only. A global threshold
lets a new file at 60% pass behind the legacy average, and raising it to 100%
would block every PR until the existing survivors are resolved.

Outside the domain, mutation testing is not ready to act as a gate. The
service layer scores 69.4% in the unit tier, with 166 mutants that no unit
test reaches, and the browser tier costs about one second per mutant per
worker.

**Decision.** Stryker (`@stryker-mutator/core`, `vitest-runner`, and
`typescript-checker`, exactly pinned per [ENG-1](engineering-practices.md#eng-1))
is the quality gate for `src/**/domain/**` only.

- **Runner setup.**
    - Stryker uses its own Vitest config that contains only the unit-tier
      projects, `domain` and `unit`.
    - It uses `perTest` coverage analysis, the TypeScript checker, and
      `ignoreStatic: false`.
    - `src/architecture.spec.ts` is excluded, because it scans raw sources.
- **Per-file gate.** A script reads Stryker's JSON report and checks every
  domain file against `mutation-baseline.json`. The score is
  `(killed + timeout) / (killed + timeout + survived + no coverage)`. Ignored
  mutants and compile errors do not count.
    - A file missing from the baseline (a new file) must score 100%.
    - A listed file must not fall below its floor.
    - Stale entries fail the gate.
    - The global `break` threshold stays as a backstop.
- **Ratchet.** Floors only move up. A PR that raises a file's score raises its
  floor in the same PR. Lowering a floor requires a decision here. A moved
  file keeps its floor only through a visible baseline edit.
- **Equivalent mutants.** First remove them by simplifying the code: delete
  redundant guards and use exact comparisons. If that is not possible,
  annotate the line with
  `// Stryker disable next-line <Mutator>[,<Mutator>]: <reason>`. Block-wide,
  file-wide, and `all` disables are not allowed in domain code.
- **Test-first.** Domain code follows the test-first rule that applies to
  every layer ([TST-5](#tst-5)). No tool can prove test-first. Surviving
  mutants are the evidence that code was written ahead of its tests.
- **Where it runs.**
    - Locally, use incremental runs for the TDD loop.
    - In CI, every PR gets a full, non-incremental domain run plus the gate, as
      a job under the `ci` aggregate.
    - Incremental mode is not used in CI because it cannot see changes to
      dependencies, or to unmutated files that domain specs import.

**Rejected alternatives.**

- **Coverage thresholds only:** they measure execution, not assertions. The
  domain already had 99% coverage and still contained the
  group-as-activity-source bug.
- **Only a global `break` threshold:** new files can hide behind the average,
  and a global threshold cannot require new code to reach 100%.
- **Mutate service and infrastructure code on every PR:** rejected for now.
  Most of that code is reachable only from the browser tier, which costs too
  much per mutant. A weekly, non-gating run may follow.
- **Incremental runs in CI:** the gate could go stale without anyone
  noticing.

**Consequences.**

- Assertion strength is measured where logic is pure and tests are cheap.
  This rewards moving policy into the domain ([ARC-3](architecture.md#arc-3),
  [ARC-7](architecture.md#arc-7)).
- The opposite pressure is real: keeping logic out of `domain/` avoids the
  gate. Reviewers counter it with ARC-3's classification.
- Domain code that only browser tests reach scores as "no coverage" and needs
  unit specs. This is intended.
- CI gains a job of several minutes (about 3 minutes locally at `32075e3`) and
  three pinned dev dependencies.
- Production code carries a reviewed comment for each annotated equivalent
  mutant.

## <a id="tst-5"></a>TST-5 — Every behaviour change starts with a failing spec, in the tier its layer dictates

- Status: accepted
- History: 2026-12-01 decided; replaces the domain-only test-first rule that
  [TST-4](#tst-4) and [ARC-7](architecture.md#arc-7) used to state
- Enforced by: review only. No tool proves the order in which a spec and its
  code were written. In domain code, surviving mutants of the per-file
  mutation gate ([TST-4](#tst-4)) expose code written ahead of its specs.

**Context.** Test-first was recorded for domain code only ([TST-4](#tst-4),
[ARC-7](architecture.md#arc-7)), although most of the repository's
logic-bearing defects and their fixes sit in service and infrastructure code.
TST-4 already names the incentive problem: keeping logic out of `domain/`
avoids the gate. A domain-only test-first rule adds the same incentive.

The specs in the layer folders at `bff224f`:

| Layer and tier          | Specs | Test doubles | Call assertions | Expectations |
| ----------------------- | ----- | ------------ | --------------- | ------------ |
| domain, unit            | 17    | 0            | 0               | 238          |
| service, unit           | 11    | 62           | 56              | 344          |
| service, browser        | 10    | 24           | 40              | 349          |
| infrastructure, unit    | 31    | 112          | 131             | 652          |
| infrastructure, browser | 16    | 6            | 4               | 572          |

A single browser spec runs in a few seconds. Infrastructure behaviour can
therefore be specified first against the real canvas with almost no test
doubles. The mock-heavy unit specs are the cost [TST-1](#tst-1) already
rejected: unit-only coverage "rewarded mocking diagram-js over driving it".

**Decision.**

- **Spec first, in every layer.** A behaviour change starts with a failing
  spec that fails for the intended reason. A bug fix starts with its
  regression test ([ENG-4](engineering-practices.md#eng-4)).
- **One behaviour per cycle.** Each red-green cycle adds one behaviour, and
  refactoring happens on green. A rule matrix whose expected verdicts come
  from the notation may be written as one table.
- **Independent expected values.** An expected value comes from an
  independent source: a literal, a worked example, or the notation. It is
  never recomputed the way the code computes it.
- **Assert outcomes.** A spec asserts outcomes through the subject's public
  interface. It asserts on calls only where the call itself is the contract,
  for example event order.
- **Tier and test doubles follow the layer.**
    - `domain/`: unit tier, no test doubles, mutation-gated per file
      ([TST-4](#tst-4)).
    - `service/`: unit tier, unless the spec makes the canvas run
      ([TST-2](#tst-2)); then it is a browser spec. Ports are replaced by
      in-memory fakes with real semantics where such fakes exist, and
      otherwise by test doubles at the port only. Specs assert outcomes.
    - `infrastructure/`: behaviour that makes `canvas.addShape` or
      `canvas.addConnection` run gets a browser spec against real diagram-js,
      booted through `createTestDiagram()` or `createTestModeler()`
      ([TST-2](#tst-2)). diagram-js is not mocked to keep such a spec in the
      unit tier. Code that never touches the canvas stays in the unit tier.
- **Exempt.** Wiring (didi module definitions, re-exports, composition
  roots), type-only changes, and presentation with no independent expected
  value, for example a stroke width or a corner radius, where a spec could
  only repeat the constant from the code. The browser specs of the behaviour
  they serve cover them.
- **No new gate.** The mutation gate stays domain-only ([TST-4](#tst-4)). No
  tool enforces test-first. Review does, and in the domain surviving mutants
  are the evidence.

**Rejected alternatives.**

- **Test-first for the domain only (the previous wording):** most defects sit
  outside the domain, and the rule rewards keeping logic out of `domain/`.
- **Mock diagram-js in the unit tier:** such a spec asserts the calls the
  code makes, not what the canvas does. TST-1 rejected the incentive, and
  [TST-2](#tst-2) rejected mocking away the thing under test.
- **A hook or CI check that enforces spec-before-code:** no tool can prove
  the order, and a gate on touched spec files misfires on refactors and
  wiring.
- **Extend the mutation gate beyond the domain:** [TST-4](#tst-4) gives the
  numbers. Most of that code is reachable only from the browser tier, which
  costs too much per mutant.

**Consequences.**

- The rule is the same in every layer, so keeping logic out of `domain/` no
  longer avoids test-first. It still avoids the mutation gate
  ([TST-4](#tst-4)).
- A red-green cycle in infrastructure takes a few seconds per browser spec
  and needs Chromium installed locally ([TST-1](#tst-1)).
- Outside the domain nothing measures compliance. Until the Stryker setup
  lands ([TST-4](#tst-4)), the same holds inside it. This is accepted.
- The exemptions need judgement, and "no independent expected value" can be
  stretched. Review decides.
- The decision governs changes. It does not by itself rewrite the existing
  unit specs that mock diagram-js; [TST-2](#tst-2) allows moving them to the
  browser tier.
- The `tdd` skill carries the procedure, and the path rules repeat the
  per-layer constraints ([ENG-6](engineering-practices.md#eng-6)). Both
  change in the same PR as this decision.

## <a id="tst-6"></a>TST-6 — A timing spec judges how the time grows, never how long it takes

- Status: accepted
- History: 2026-12-22 decided, because the growth cases of
  [ARC-11](architecture.md#arc-11) failed linear passes on a busy machine:
  "building a replay" measured 20.0× to 28.4× for 8× the size against a
  limit of 20× in four changes of one series, although it performs the
  same number of operations per element at every size; and a 1,000 ms test
  timeout that stood for linear time failed under the mutation run on CI
- Enforced by: architecture rule AF ([ARC-2](architecture.md#arc-2));
  `src/__tests__/growth/__tests__/expectNearLinearGrowth.spec.ts`, whose
  quadratic canaries must fail and whose simulated machine pins each
  verdict

**Context.** The growth harness compared the fastest of 3 wall-clock runs
at a calibrated size and at 8 times it, and failed above 20 times the time.
Two effects moved that ratio that the pass does not decide:

- **Caches.** A larger input outgrows the CPU caches, so a linear pass takes
  longer per element. `createReplayStory` performs 12.67 map, set and array
  operations per element at 1,000, 8,000 and 64,000 sentences, yet its
  time per element rises from 1.4 µs to 2.9 µs, as a bare `Map` over the
  same ids does. On a quiet machine that alone takes linear passes to 11×
  to 14×.
- **The scheduler.** On an oversubscribed machine the wall clock counts
  the time in which other processes run. A short run can end within one
  time slice, a long run never does, so the ratio rises with the load.
  With 12 busy loops and 8 cache-thrashing processes beside it, the merge
  of two story documents measured 25×.

Specs that stood for linear time with a test timeout had the same flaw: a
1,000 ms timeout failed under the instrumented mutation run and was raised
to 5,000 ms, which a fast machine would also meet for a quadratic walk.

**Decision.**

- No spec asserts how long code takes. A spec reads no clock, not even
  through a reference or `new Date()`, and sets no timeout at or below the
  runner's default of 5,000 ms on a test, a suite or a hook, neither as a
  literal, nor through a `const`, nor through `vi.setConfig`. A longer
  timeout is an allowance for a slow spec, not a claim about the code.
  Only the growth harness `src/__tests__/growth/expectNearLinearGrowth.ts`
  reads a clock.
- A claim about cost is a growth case ([ARC-11](architecture.md#arc-11)),
  which judges how the time grows with the size of the input:
    - **Clock:** the calling thread's processor time where the engine
      reports it, as Node does; the wall clock in a browser, which does not.
    - **Sizes:** calibration doubles the size until the fastest of 3 runs
      takes at least 10 ms. The pass is then timed at that size n and at
      2n, 4n and 8n, in 5 rounds that alternate their direction, each run
      on a freshly built input after a garbage collection. The fastest run
      of each size counts.
    - **Small runs:** a case keeps each run of its pass small, a few
      thousand elements at most at n. Where one run that small is too
      cheap to time, the case times many: `repeat` for a pass that leaves
      its input unchanged, several inputs built for one run for a pass
      that changes it.
    - **Exponent:** the slope of the least-squares line through
      `(log size, log time)`.
    - **Reference:** a loop that is linear by construction runs right after
      each run of the pass, sized to take 10 ms at n. Where its exponent
      lies above 1, the machine stretched the longer runs, and the pass is
      judged by its exponent less that excess. Where it strays more than
      0.25 from 1, the measurement is disturbed and taken again, up to 3
      times; then the case fails as too busy to measure. A verdict is never
      retried.
    - **Limit:** the corrected exponent may not exceed 1.5, which lies
      between a linear pass with its cache effects, up to about 1.3, and a
      quadratic pass at 2. A case cannot change the limit.

**Rejected alternatives.**

- **Raise the limit:** 20× already sat close to linear passes. More room
  fails fewer of them but lets cheap quadratic terms through: the story
  graph's former `indexOf` read grew only 32× to 37× for 8× the size.
- **Retry a failed case:** repeating until the noise agrees lets a
  quadratic pass through as well.
- **Count operations instead of time:** each pass would need its own
  instrumentation, and the cost of the engine's built-ins stays invisible.
- **Wall clock with a reference only:** under oversubscription the
  reference's own runs were as disturbed as the pass's; its exponent
  ranged from 0.4 to 1.3, too noisy to correct by.
- **A reference that touches memory as the passes do:** its cache effects
  follow its own footprint, not the pass's. It grew as size^1.3 to size^1.5
  and left a quadratic canary only 0.6 above it.
- **One large run per size:** a single run of `createReplayStory` over 8,000
  to 64,000 sentences grew as size^1.31 to size^1.43 on a quiet machine,
  and above size^1.5 beside the other workers of a full test run: the
  memory and the garbage collection of one large run grow with its size
  and with what else the machine runs. Eight runs over 1,000 to 8,000
  sentences grow as about size^1.15 to size^1.2, under load as well.
- **3 rounds:** beside the other test workers, the fastest of 3 runs at a
  size was often still a disturbed one, and single sizes strayed by half.

**Consequences.**

- A linear pass passes beside 12 busy loops and 8 cache-thrashing
  processes, beside a Stryker run, and in a full test run beside 12 busy
  loops and 6 processes that saturate the memory. The quadratic canaries
  fail at size^1.95 and above.
- The growth specs take about three times as long: the domain spec about a
  minute instead of 20 s, the browser spec about two minutes instead of
  40 s, on a quiet machine. The browser spec keeps one client per size
  during a case, so the rounds do not redraw a canvas at every run.
- Thread processor time resolves to about 1 ms, which the 10 ms minimum
  covers. The browser tier has only the wall clock, so there the reference
  carries the load.
- Cache effects are real time and stay in the exponent; small runs keep
  them small. Small runs also hide a cheap quadratic term longer: a term
  that costs a third of the linear work at n is the least the limit
  catches, so a pass whose quadratic risk is a cheap lookup keeps its n in
  the thousands.
- Waiting for an asynchronous condition with a timeout, such as
  `vi.waitFor`, is no timing claim and stays outside this decision.
