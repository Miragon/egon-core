---
name: tdd
description: >-
    Test-first workflow for every layer of egon-core's `src/` (domain,
    service, infrastructure). Write the failing spec first, in the tier the
    layer dictates (a unit spec, or a browser spec against the real diagram-js
    canvas), make it pass, refactor, and deliver in small trunk-based PRs. Use
    this skill whenever you build, change or fix behaviour in `src/`, even
    when the request only says "fix this bug" or "add this rule", and when you
    add a spec for behaviour that already exists. For domain work it also
    covers extracting notation policy or geometry out of adapters,
    interceptors or renderers into domain objects, killing surviving mutants,
    and running the per-file mutation gate. Use it as well to slice such work
    into PRs and to add or remove an internal feature flag. Not for
    wiring-only or type-only changes, and not for documentation.
---

# Test-first in every layer, mutation-gated in the domain

Every behaviour change under `src/` starts with a failing spec. Whether the
spec makes the canvas run decides the tier, and the layer decides which test
doubles are acceptable. Domain files carry an extra per-file mutation gate,
because they import nothing but other domain files and are cheap to test
exhaustively.

The ADRs decide; this skill is only the procedure
([ENG-6](../../../docs/adr/engineering-practices.md#eng-6)). If the two
disagree, the ADR wins and the skill is fixed in the same PR.

| ADR                                                       | Decision                                                                                   |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| [TST-5](../../../docs/adr/testing.md#tst-5)               | Every behaviour change starts with a failing spec, in the tier its layer dictates.         |
| [TST-2](../../../docs/adr/testing.md#tst-2)               | Specs that drive the canvas are browser tier.                                              |
| [TST-4](../../../docs/adr/testing.md#tst-4)               | Per-file mutation gate for domain code; rules for annotating equivalent mutants.           |
| [ARC-7](../../../docs/adr/architecture.md#arc-7)          | Domain objects own invariants and return decisions; diagram-js stays the system of record. |
| [ARC-3](../../../docs/adr/architecture.md#arc-3)          | Which conditionals belong in the domain at all.                                            |
| [ENG-4](../../../docs/adr/engineering-practices.md#eng-4) | Trunk-based delivery; feature flags only outside the domain.                               |
| [ARC-11](../../../docs/adr/architecture.md#arc-11)        | A pass over a story document is at most O(n log n) and never recursive.                    |
| [TST-6](../../../docs/adr/testing.md#tst-6)               | A timing spec judges how the time grows, never how long it takes.                          |

## 1. Classify the change first

The class decides how the work is delivered, and whether a flag is involved at
all. Most work needs none. When you reach for a flag, say why the change
cannot land atomically.

| Change                                                                                                                                                                                                                | Delivery                                                                                                                               | Flag? |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| New domain object, not yet called                                                                                                                                                                                     | Merge it unwired (inert code).                                                                                                         | No    |
| Moving logic out of an adapter or interceptor, same behaviour                                                                                                                                                         | Branch by abstraction: write characterization tests (specs that pin today's behaviour before the code moves), then swap the call site. | No    |
| Spec for behaviour that already exists (a missing case, a characterization test)                                                                                                                                      | Write it in the layer's tier. It passes at once: break the code once, see it fail, then revert.                                        | No    |
| Bug in any layer                                                                                                                                                                                                      | Write the regression test first, in the layer's tier, then fix it directly.                                                            | Never |
| New behaviour in any layer that fits one small PR                                                                                                                                                                     | Failing spec and change in the same PR.                                                                                                | No    |
| User-visible behaviour change too big for one small PR                                                                                                                                                                | Wire the new path behind an internal flag.                                                                                             | Yes   |
| Wiring (didi module definitions, re-exports, composition roots), type-only, or presentation with no independent expected value (a stroke width, a corner radius: a spec could only repeat the constant from the code) | Exempt from test-first. The browser specs of the behaviour it serves cover it and must stay green.                                     | No    |

If a service or infrastructure change needs many cases, check whether the
logic is notation policy or pure geometry (ADR ARC-3). If it is, move it into
the domain first and test it there; the adapter keeps a few specs for the
translation.

## 2. The loop, in every layer

1. **Red.** Write the spec first, in `__tests__/` next to the subject and in
   the tier from section 3. Name the tests in domain language ("an activity
   from a group is denied"), not in implementation terms. Run only that spec:

    ```bash
    yarn test src/story/domain/__tests__/activitySequence.spec.ts
    yarn test:browser src/modeler/infrastructure/__tests__/ModelingCommands.browser.spec.ts
    ```

    The paths are examples. Check that the spec fails for the reason you
    intended. An import error is not a red test.

2. **Green.** Write the least code that passes. In the domain, code without a
   test asking for it becomes a surviving mutant later.
3. **Refactor**, with the tests green. Then start the next cycle.

Three rules hold for every spec:

- **One behaviour per cycle.** A rule matrix whose expected verdicts come from
  the notation may be written as one `it.each` table.
- **Expected values come from an independent source**: a literal, a worked
  example, the Domain Storytelling notation. Never recompute them the way the
  code computes them.
- **Assert outcomes through the subject's public interface.** Assert on calls
  only where the call itself is the contract, for example event order.

## 3. What the layer dictates

| Layer                                      | Tier and command                                                                                                                       | Test doubles                                                                                                                                                                                                                                                                                                                    | Boot                                                                                                                               | Gate                                                                     |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Domain (`src/**/domain/**`)                | Unit, `domain` project (node): `yarn test <path>`                                                                                      | None. Needing one means a dependency belongs behind a port.                                                                                                                                                                                                                                                                     | Construct the subject from plain records, built with `aStory()` from `src/__tests__/builders/` where it fits.                      | Per-file mutation score (section 4), plus the domain coverage threshold. |
| Service (`src/*/service/**`)               | Unit: `yarn test <path>`, unless the spec makes the canvas run (ADR TST-2); then browser: `yarn test:browser <path>`.                  | Use the in-memory port fakes in `src/__tests__/fakes/` (`FakeModelerPort`, `FakeColorPickerBridge`, `FakeIconPort`, `FakeEditorSessionPort`, `FakeVisualRenderingPort`, `RecordingErrorReporter`) or the stand-in `passThroughIconSanitizer` in `src/__tests__/helpers/` where one exists; otherwise a double at the port only. | Unit: construct the service with its ports. Browser: `createTestDiagram()` or `createTestModeler()`, as in the infrastructure row. | The `src/*/service/**` coverage threshold in `vite.config.mts`.          |
| Infrastructure (`src/*/infrastructure/**`) | Browser when the behaviour makes `canvas.addShape` or `canvas.addConnection` run: `yarn test:browser <path>`. Unit when it never does. | diagram-js is never mocked to keep a canvas spec in the unit tier. Canvas-free code may stub the collaborators it is constructed with (an event bus, a registry service).                                                                                                                                                       | `createTestDiagram()` (public API) or `createTestModeler()` (injector) from `src/__tests__/helpers/`. Never `new Diagram(...)`.    | The `src/*/infrastructure/**` coverage threshold in `vite.config.mts`.   |

- The canvas runs through `modeling.*`, `commandStack.execute`, `copyPaste.*`
  and a story import (`client.import(document)`). A spec in any layer that
  triggers one of them is a `*.browser.spec.ts` (ADR TST-2), and its header
  comment says why it is in that tier.
- In a browser spec, create one harness per `it` and call `cleanup()` in
  `afterEach`. With `createTestModeler()`, build content with the
  `storyBuilder` functions (`addActor(modeler)`,
  `connect(modeler, source, target)`, …). With `createTestDiagram()`, load a
  story with `client.import(importFixture(name))`, reach hidden services with
  `services.get(token)`, and observe host events with `events.next(name)`,
  `events.flush()` and `events.none(name, action)`: the harness sets the
  host-event debounce to zero, so no spec sleeps. Wait on observable state,
  never on diagram-js timers. The browser setup file fails a spec that leaves
  a canvas or icon stylesheet behind.
- A fake whose rules a service spec relies on is held to the real port by a
  shared contract that runs against both: the fake in the unit tier, the
  diagram-js implementation in a browser spec. `editorSessionPortContract.ts`
  in `src/__tests__/fakes/` does this for `FakeEditorSessionPort`. Add a
  rule there before a service spec depends on it.
- `yarn test:coverage` checks the thresholds over both tiers. When a layer
  gains a whole point, run `yarn test:coverage:ratchet` and commit the config
  change (ADR TST-1).

### Growth cases (ADR ARC-11)

A pass over a story document, in the domain or once per import, draw,
export or cut in infrastructure, gets a growth case when you add or change
it. Add it to the matrix of its tier: `src/story/domain/__tests__/storyPassGrowth.spec.ts`
for a domain pass, and for one that needs the canvas the browser spec of
its area, `src/__tests__/<area>Growth.browser.spec.ts` (import, icon set,
replay, story graph), declared through `describeCanvasGrowth` from
`src/__tests__/growth/canvasGrowth.ts`. An area of its own gets a file of
its own, so the browser project runs the areas in parallel.

- Build the input with `src/__tests__/builders/largeStories.ts`, whose
  builders are linear, and time the pass with `expectNearLinearGrowth` from
  `src/__tests__/growth/` (ADR TST-6). It calibrates the size, times the
  pass at 1, 2, 4 and 8 times it in alternating rounds beside a linear
  reference loop, fits the exponent of the growth and fails above
  size^1.5. The limit is no option: a case near it moves its sizes, never
  the limit.
- Never assert a wall-clock budget: no clock in a spec, and no test timeout
  at or below the default 5,000 ms (rule AF). It flakes on a slow runner and
  passes a quadratic pass on a fast one.
- Keep one run small. A single run that builds or walks tens of thousands
  of elements grows as size^1.3 or more while linear, and more beside
  other test workers. Time many runs of a smaller input instead: `repeat`
  with `pure: true` for a pass that leaves its input unchanged (the harness
  checks it), several inputs built for one run for a pass that changes
  its input. In Chromium a read of more than a few thousand diagram-js
  elements already outgrows the caches: cap a canvas case with
  `largestSize`, and time a lookup whose regression only shows on larger
  inputs in the unit tier over plain stand-ins, where the pass never makes
  the canvas run, as `storyGraphGrowth.spec.ts` does for the story graph.
- A pass that recursed gets a depth spec as well: 20,000 levels, asserting
  the first and last ids of the result.
- A bug fix of a quadratic pass starts by watching its growth case fail:
  add the case, or, for a canvas pass, remove it from the `pending` list
  its browser spec hands `describeCanvasGrowth`. Every domain growth case runs, so the domain spec has no such
  list.

## 4. Domain files only

### Tooling status

The mutation gate runs through `yarn test:mutation`, `yarn test:mutation:full`
and `yarn test:mutation:gate`. The flag registry does not exist yet (see
`references/feature-flags.md`). Never report a mutation score you did not run.

### Shape of a domain object (ADR ARC-7)

- **Own an invariant.** If nothing needs protecting, a pure function is fine;
  don't wrap functions in classes for style.
- **Return a decision.** That is the set of changes a command should apply. The
  infrastructure command handler applies it through diagram-js so undo keeps
  working. The domain never mutates elements.
- **Take snapshots as input.** Use plain records built by infrastructure, not
  `businessObject` bags, `host`, `attachers`, or anything typed `any`.
- **Have one behaviour.** Never pass a feature flag or a "legacy mode" boolean
  into a domain object. When old and new behaviour must coexist, write two
  implementations and let the caller choose (see
  `references/feature-flags.md`).

### Mutate after green

1. **Mutate the file**, after green or refactor, never after red:

    ```bash
    yarn test:mutation --mutate src/story/domain/activitySequence.ts
    ```

    Runs are incremental locally, typically 20–40 s. Survivors are listed in
    the clear-text output and in `reports/mutation/mutation.html`. The
    file's floor judges this run, not the global `break` threshold.

2. **Triage every survivor** with `references/mutant-triage.md`. Either add the
   assertion it reveals, or simplify the code so the mutant disappears.
   Annotate only as a last resort.
3. Repeat until the file reaches **100%** (new file) or **at least its floor**
   in `mutation-baseline.json` (existing file).
4. **Run the gate** over the full domain set with `yarn test:mutation` and
   `yarn test:mutation:gate`. If a score went up, run
   `yarn test:mutation:full`, then `yarn test:mutation:gate --update`, and
   commit the raised floor. An incremental run can reuse results that a
   changed spec helper would no longer give, so `--update` refuses its
   report. Floors only go up; lowering one needs an ADR.

### Writing specs that kill mutants

- **Assert exact values.** Use `toEqual(...)` and `toBe(3)`. `toBeTruthy()` and
  `toBeDefined()` let most mutants survive.
- **Test boundaries on both sides.** Cover n − 1, n and n + 1 for every
  comparison, and the empty, one and many cases for collections.
- **Cover rule matrices completely.** Write source × target × verdict tables
  with `it.each`. Partial matrices let the group-as-activity-source bug survive 99%
  coverage.

## 5. Slicing into trunk-based PRs (ADR ENG-4)

Each PR stays small, merges within about two days, and passes the full CI gate
on its own. A bug fix is one `fix:` PR in any layer: the regression test and
the fix together. Work that reshapes behaviour across layers is sliced:

1. `refactor:` adds the domain object and its specs at 100%, not wired in.
2. `refactor:` wires it in.
    - If behaviour stays the same, the characterization and browser tests prove
      that.
    - If behaviour changes, put the new path behind a flag, default off, with
      tests in both states (see `references/feature-flags.md`).
3. `feat:` or `fix:` turns the flag on by default. This is the one changelog
   entry users see.
4. `refactor:` deletes the flag, the old path, and the tests for both states.
   Do this once the flipped default has shipped in one release.

## 6. Done checklist

- [ ] The spec was written first and failed for the intended reason; or it
      covers behaviour that already exists and you saw it fail against
      deliberately broken code; or the change is exempt and you said which
      exemption applies.
- [ ] Each spec is in the tier its layer dictates. No spec mocks diagram-js to
      stay in the unit tier, and no domain spec uses a test double.
- [ ] Expected values come from an independent source. Call assertions appear
      only where the call is the contract.
- [ ] `yarn test:coverage` passes after a change in any layer. It runs the
      unit and the browser tier, which also drives domain and service code,
      and holds every layer's threshold. `yarn typecheck`, `yarn lint` and
      `yarn format:check` pass too.
- [ ] Domain files only: the file scores 100% (new) or at least its floor,
      which you raised if the score went up. Every
      `// Stryker disable next-line <Mutator>: <reason>` names a mutator and
      gives a reason; there are no block, file, or `all` disables.
- [ ] The domain contains no flag, framework type, or `any`-typed snapshot
      field.
- [ ] A lasting design decision got an ADR (`docs/adr/`).
