# Architecture

How the code is laid out, which dependencies are allowed, and the runtime
invariants that every feature relies on.

## <a id="arc-1"></a>ARC-1 — Organize code as flat DDD features with three layers

- Status: accepted
- History: 2026-07-20 two-ring layout (ADR 0005); 2026-07-22 replaced by the
  flat feature layout (ADR 0010); 2026-10-26 features named as modules of one
  bounded context (ADR 0040); 2026-12-11 no service layer adds a package
  import, and the `story` and `labelDictionary` services' imports of the day
  are frozen to shrink ([ARC-9](#arc-9)); 2026-12-11 the `labelDictionary`
  service imports no package any more, so only the `story` service is left;
  2026-12-12 the `story` service draws through a port, so no service layer
  imports a package and rule Q's frozen list is empty
- Enforced by: architecture rules B–F and Q ([ARC-2](#arc-2))

**Context.** The extraction inherited two structures side by side:
diagram-js feature modules around a shared domain, and a hexagonal client
context. Code was organized by where it came from in the extraction rather
than by domain concept. Each concept (icons, labels, the story) was split
across three places.

**Decision.** Features are top-level folders under `src/`. They are modules
of **one** bounded context, Domain Storytelling, not separate bounded
contexts:

- `modeler/`: the application and adapter layer for the canvas, and
  `EgonClient`.
- `story/`: the domain story, with its model, grammar, import, and export.
- `iconSet/`: the icon dictionary and icon-set import/export.
- `labelDictionary/`: activity and work object labels.
- `shared/`: the shared kernel. It is not a feature.

Each feature has up to three layers:

- `domain/` is the framework-free core: model, policy, and ports. It imports
  only relative modules and only other domain files, so it uses no diagram-js,
  no DOM, and no packages. Framework access goes through ports defined here and
  implemented in infrastructure.
- `service/` holds use cases and didi services.
- `infrastructure/` holds diagram-js, DOM, and SVG adapters that implement
  domain ports.

Dependency rules:

- No import cycles anywhere in `src/`. Mutually recursive domain types share
  one file instead of being split into a cycle.
- No `service` file depends on `infrastructure`, except a feature's
  composition root. The allowlist is exactly `modeler/service/EgonClient.ts`
  (dynamic `import()` of the diagram-js adapters),
  `iconSet/service/index.ts`, and `story/service/importModule.ts`.
- `modeler/service` is also framework-free: the only framework reference it
  may make is didi types in the composition root. No other service layer
  imports a package either. The `story` service reaches the canvas through
  the drawing port `StoryDrawingPort`, implemented by `CanvasStoryDrawer`
  in `story/infrastructure`.
- A feature's public surface is its `domain/**` plus exactly its `service`
  barrel. Another feature's `infrastructure/` and concrete `service/<file>`
  are off-limits. Nothing inside `src/` imports `src/index.ts`.
- `shared/domain` (pure helpers) can be imported from anywhere.
  `shared/infrastructure`, `src/types`, and `src/assets` can be imported only
  from `infrastructure/` files.

**Rejected alternatives.**

- **Keep the two-ring layout:** it organizes code by extraction origin and
  scatters each concept.
- **One feature-root `index.ts` barrel as the only public surface:**
  re-exporting service and infrastructure creates a service→infrastructure
  edge. It also pulls didi modules and diagram-js into every importer, which
  defeats `EgonClient`'s lazy adapter loading. Domain files are safe to expose
  directly because domain purity is enforced.
- **Framework-free services in every feature at once:** the `story` and
  `labelDictionary` services were written as diagram-js services. Their
  imports were removed one refactor at a time behind a ratchet instead
  ([ARC-9](#arc-9)).

**Consequences.**

- Everything about a concept lives under one feature folder.
- To give domain code framework access you must add a port and wire it in a
  composition root. This friction is intentional.

## <a id="arc-2"></a>ARC-2 — Architecture rules are executable regression locks

- Status: accepted
- History: 2026-07-20 decided (ADR 0005); rules added with ADRs 0010 (E–G),
  0012 (H), 0016 (I), 0020 (J) and 0039 (G, icons entry); 2026-12-02 rule G
  also freezes the main entry's type names and forbids star re-exports there
  ([API-1](public-api.md#api-1)); 2026-12-07 rule G covers three entries and
  keeps `@miragon/modeler-api` to the collaborative entry, because that entry
  is published ([API-4](public-api.md#api-4)); 2026-12-11 the table lists
  rules L and M, which it had left out, and the semantic ratchets N–R
  ([ARC-9](#arc-9)); 2026-12-11 the table lists rule S, which it had left
  out, and rule T, which keeps the clear, the renewal and the promotion of a
  session to the import ([ARC-6](#arc-6)); 2026-12-11 rule U keeps group
  membership to one applier, `DomainStoryUpdater` ([ARC-7](#arc-7));
  2026-12-11 the row of rule T names holding a session still and drawing
  into it in place, which the rule has checked since the session port
  offers them instead of the clear ([ARC-6](#arc-6)); 2026-12-11 the row of
  rule T names announcing a session where it named renewing it, because the
  session port's renewal became the announcement ([ARC-6](#arc-6));
  2026-12-12 rule V keeps the fields of diagram-js's element graph out of
  domain types ([ARC-7](#arc-7)); 2026-12-12 rule W keeps every file outside
  the domain from writing a field the canvas holds into the live element
  record ([ARC-4](#arc-4)); 2026-12-21 rule X keeps every registration on
  the diagram-js event bus in the listener module ([ARC-10](#arc-10));
  2026-12-21 rule Y keeps the resolving of an element record's references
  in `story/domain/elementReferences.ts`, because the import and the text
  merge had each restated its rules and disagreed
  ([DOC-2](documents.md#doc-2), [DOC-7](documents.md#doc-7)); 2026-12-21
  rule AA keeps every spelling a rename retired out of the code and the
  host documentation ([FND-4](foundations.md#fnd-4)); 2026-12-21 rule Z
  forbids recursion in production code outside a stated bound
  ([ARC-11](#arc-11)); 2026-12-21 rule AB keeps raw fires on the event bus
  in the listener module and the installer of completing events, and a
  diagram's creation, clear and teardown in `EditorSessionOwner`, because a
  raw fire passes a name no type classified ([ARC-10](#arc-10)); 2026-12-21
  rule O gains a type-aware half that forbids comparing a whole element
  type with a string ([ARC-9](#arc-9)); 2026-12-21 rule Z is no ratchet any
  more, because no production file recurses outside its stated bound
  ([ARC-11](#arc-11)); 2026-12-22 rule AC keeps the copies a
  conflicted merge leaves out of the repository, because one was committed;
  2026-12-22 rule AD keeps an identifier derived from text to
  `derivedIdentifier` and every other fold of text to a listed reason,
  because folded icon names and colors shared one identifier
  ([ARC-12](#arc-12)); 2026-12-22 rule AE makes every listener on the page
  name the signal that ends it, because a listener that waited for the end
  of an interaction kept a destroyed client reachable ([ARC-6](#arc-6));
  2026-12-22 rule AF keeps clocks and timeout budgets out of every spec but
  the growth harness, because budgets flaked under the mutation run and
  passed what a growth case would have failed ([TST-6](testing.md#tst-6));
  2026-12-22 rule AG keeps diagram-js's markers to the files that mark one
  element per user action, because the replay marked every element through
  them and took time quadratic in the connections ([ARC-11](#arc-11));
  2026-12-22 rule AH keeps diagram-js's bendpoints module to the core's own
  `bendpoints` module, which replaces a service that took time quadratic in
  the selected connections ([ARC-13](#arc-13));
  2026-12-22 rule AI keeps the preparing of artwork to be drawn inline to
  the files that give each drawing its own ids, because drawn artwork
  referred to the definitions of another icon, element or client
  ([ARC-12](#arc-12));
  2026-12-22 rule AD counts texts joined by a separator, in a template or
  with `+`, `concat` or `join`, as a fold, because the text merge joined
  keys with `.` and named two conflicts alike ([ARC-12](#arc-12));
  2026-12-22 rule AE gains a type-aware half that finds the page under any
  name, a media query list, an observer and a repeating timer, because its
  scan by name let all of them pass ([ARC-6](#arc-6)); 2026-12-26 rule AJ
  keeps elements without an interpolation out of the templates, because the
  template tag kept them, and through them a destroyed client
  ([ARC-6](#arc-6)); 2026-12-27 rule G covers four entries and keeps what the
  document entry loads to domain files, the text merge's adapter and
  `@miragon/modeler-api`, because that entry loads in plain Node
  ([API-1](public-api.md#api-1))

**Context.** Rules kept by discipline alone were already eroding at the
extraction: a domain service imported diagram-js, and the domain entities had
import cycles. Rules that exist only in people's heads do not survive new
contributors, agents, or time.

**Decision.** `src/architecture.spec.ts` runs the rules as part of the normal
unit suite. Graph rules (cycles, folder dependencies) use archunit's import
graph. Raw-source scans cover what the graph cannot see: under this tsconfig,
external package imports and dynamic `import()` calls produce no edges. A
sanity rule fails loudly if the graph degrades to having no edges.

When a rule fails, fix the code, never the rule. Allowlists only shrink.
Widening a frozen list is a deliberate change to both the list and the
decision that owns it.

| Rule | Locks                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Decision                                                   |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| A    | the import graph is not empty (sanity check)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | ARC-2                                                      |
| B    | no import cycles                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | [ARC-1](#arc-1)                                            |
| C    | domain purity                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | [ARC-1](#arc-1)                                            |
| D    | the modeler service is framework-free                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | [ARC-1](#arc-1)                                            |
| E    | service → infrastructure only in composition roots                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | [ARC-1](#arc-1)                                            |
| F    | sibling isolation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | [ARC-1](#arc-1)                                            |
| G    | frozen public surface: each of the four entries' specifiers and runtime values, their type names except the icons entry's, no star re-exports, the contract package reached only from the collaborative and the document entry, no diagram-js, Preact, name of a page or stylesheet behind the document entry, package `exports`/`files`                                                                                                                                                                                                                                   | [API-1](public-api.md#api-1), [API-4](public-api.md#api-4) |
| H    | no module-level mutable state                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | [ARC-5](#arc-5)                                            |
| I    | renderers do not write to the model                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | [ARC-4](#arc-4)                                            |
| J    | infrastructure imports of element predicates only shrink                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | [ARC-3](#arc-3)                                            |
| K    | comments carry no issue or PR references                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | [ENG-5](engineering-practices.md#eng-5)                    |
| L    | domain code disables a Stryker mutant only per line, with its mutators and a reason                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | [TST-4](testing.md#tst-4)                                  |
| M    | the rule that an activity is numbered when it starts at an actor is written once                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | [ARC-7](#arc-7)                                            |
| N    | no `any` in domain code, a ratchet                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | [ARC-9](#arc-9)                                            |
| O    | no element type composed or parsed by hand outside `story/domain`, and no call of `is()`, a ratchet; no element type compared whole with a string outside `elementTypes.ts` and `elementPredicates.ts`                                                                                                                                                                                                                                                                                                                                                                     | [ARC-9](#arc-9)                                            |
| P    | no lookup on the global document in production code, a ratchet                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | [ARC-9](#arc-9)                                            |
| Q    | no package import in any feature's service layer, a ratchet                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | [ARC-1](#arc-1), [ARC-9](#arc-9)                           |
| R    | a file over 450 lines may not grow, and no other file exceeds 450, a ratchet                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | [ARC-9](#arc-9)                                            |
| S    | only `prepareStoryDocument` runs the steps of preparing a story document                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | [DOC-2](documents.md#doc-2)                                |
| T    | only the import holds a session still, draws into it in place, promotes it or announces it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | [ARC-6](#arc-6)                                            |
| U    | only `DomainStoryUpdater` moves an element between containers in infrastructure                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | [ARC-7](#arc-7)                                            |
| V    | no domain type declares `attachers`, `host`, `incoming`, `outgoing` or `labelTarget`, the fields of diagram-js's element graph                                                                                                                                                                                                                                                                                                                                                                                                                                             | [ARC-7](#arc-7)                                            |
| W    | no file outside the domain writes position, size, group, ends or waypoints into the live element record                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | [ARC-4](#arc-4)                                            |
| X    | no `eventBus.on` or `eventBus.once`, and no `CommandInterceptor` import or subclass, outside `shared/infrastructure/eventBusListeners.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                  | [ARC-10](#arc-10)                                          |
| Y    | in `story/domain`, only `elementReferences.ts` decides whether an element record's `parent` resolves; four allowlisted files name it without deciding, and the import's nesting and prune and the text merge import it                                                                                                                                                                                                                                                                                                                                                     | [DOC-2](documents.md#doc-2), [DOC-7](documents.md#doc-7)   |
| Z    | no recursive call cycle in production code; recursion outside the domain only with a bound listed in `BOUNDED_RECURSION`                                                                                                                                                                                                                                                                                                                                                                                                                                                   | [ARC-11](#arc-11)                                          |
| AA   | retired names stay retired: no spelling that a rename retired in `src`, `demo`, `scripts`, `README.md` or `docs/Client.md`, a list that only grows                                                                                                                                                                                                                                                                                                                                                                                                                         | [FND-4](foundations.md#fnd-4)                              |
| AB   | no raw `.fire(` or `.createEvent(` on an event bus outside `eventBusListeners.ts` and `completingEvents.ts`, and no `new Diagram(` or `clear()`/`destroy()` on a diagram outside `EditorSessionOwner.ts`                                                                                                                                                                                                                                                                                                                                                                   | [ARC-10](#arc-10), [ARC-6](#arc-6)                         |
| AC   | no file a conflicted merge or a rejected patch leaves (`*.orig`, `*.rej`) is tracked                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | ARC-2                                                      |
| AD   | no fold of text (case, a replace by a fixed string, a split joined again, texts joined by a separator) unless listed with its reason, no assertion to a `DerivedIdentifier` type outside `derivedIdentifier.ts`, the icon class prefix only in `iconCssClass.ts`                                                                                                                                                                                                                                                                                                           | [ARC-12](#arc-12)                                          |
| AE   | no `addEventListener` on the document, the window, their body or root element, or an `ownerDocument` or `defaultView` without a `signal` in its options literal, and no min-dom `event.bind` or `on…` handler there; type-aware, the same for a document, its head, a window, the global object, a media query list or another target that lives as long as the window, under any name, a `signal` for a listener on a target typed `EventTarget` or `Node`, no observer constructed outside `pageListeners.ts`, no `setInterval` and no timer that schedules itself again | [ARC-6](#arc-6)                                            |
| AF   | no spec outside `src/__tests__/growth/`, nor `canvasGrowth.ts` there, which declares growth specs, reads a clock (`Date.now`, `performance.now`, `process` timers, `new Date()`) or sets a test, suite or hook timeout at or below the runner's default of 5,000 ms, literal, `const` or `vi.setConfig`                                                                                                                                                                                                                                                                    | [TST-6](testing.md#tst-6)                                  |
| AG   | no `addMarker`, `removeMarker` or `toggleMarker` on a canvas outside the files in `ONE_ELEMENT_MARKERS`, each of which marks one element per user action                                                                                                                                                                                                                                                                                                                                                                                                                   | [ARC-11](#arc-11)                                          |
| AH   | no import of diagram-js's bendpoints module or its `Bendpoints` outside `modeler/infrastructure/bendpoints/index.ts`, and the package's third-party notices carry diagram-js's license                                                                                                                                                                                                                                                                                                                                                                                     | [ARC-13](#arc-13)                                          |
| AI   | no `prepareForRendering`, which prepares artwork to be drawn inline, called or taken from a sanitizer outside the files in `INLINE_ARTWORK`, and each of them makes an `ArtworkIdScope` and applies it for every preparation                                                                                                                                                                                                                                                                                                                                               | [ARC-12](#arc-12)                                          |
| AJ   | no template for diagram-js's Preact runtime has an element that the template tag keeps between two evaluations, which is one with no interpolation in it                                                                                                                                                                                                                                                                                                                                                                                                                   | [ARC-6](#arc-6)                                            |

**Rejected alternatives.**

- **ESLint rules (`no-restricted-syntax`) for structural invariants:** keeping
  invariants and their rationale in one place matters. A second mechanism
  would split enforcement.

**Consequences.**

- Boundary regressions break CI immediately instead of accumulating.
- The raw scans are syntactic. They catch the realistic patterns but are not
  complete: an aliased write slips past rule I, and some mutable shapes slip
  past rule H. They are ratchets, not proofs. Where proof matters, behavioral
  specs provide it.
- The scans skip `__tests__/` folders. Test helpers may legitimately import
  `EgonClient` and diagram-js.

## <a id="arc-3"></a>ARC-3 — Domain decides; infrastructure translates

- Status: accepted
- History: 2026-07-26 typed rule verdicts (ADR 0015); 2026-09-06 extended to
  all adapters with the predicate-import ratchet (ADR 0020); 2026-10-26
  extended to domain objects that own invariants ([ARC-7](#arc-7));
  2026-12-21 the rule path of a pasted connection made explicit;
  2026-12-21 what an element is gets asked of `story/domain`, because
  decisions outside it compared the whole element type and missed a type
  with a suffix
- Enforced by: the compiler (`noImplicitReturns`, an exhaustive `switch`);
  architecture rules J and O

**Context.** The grammar lives in `story/domain/modelingRules.ts`, and
`modeler/infrastructure/rules/DomainStoryRules.ts` wires it into diagram-js.
That seam was untyped, and diagram-js distinguishes four rule results:

- `true` or `{ type }`: allowed.
- `false`: denied.
- `undefined`: no opinion, which `Rules.allowed` reads as **allowed**.
- `null`: ignore.

Because of the `undefined` case, a forgotten `return` silently allowed an
action the notation forbids. More broadly, infrastructure adapters
imported domain predicates and made notation policy themselves, and pure
geometry lived in infrastructure.

**Decision.** A branch is classified by its effect. Notation policy and pure,
framework-free geometry belong in domain. Framework translation,
presentation, and type dispatch stay in infrastructure.

At the rules seam:

- The domain returns a `RuleVerdict` (`story/domain/ruleVerdict.ts`) with four
  kinds: `allowed` (with an optional connection type), `denied`, `noOpinion`,
  and `ignored`. Each deferral carries a named reason. The grammar functions
  are named `judge*` because they no longer answer yes or no.
- `modeler/infrastructure/rules/ruleVerdictAdapter.ts` is the only place that
  translates verdicts into diagram-js values. It is an exhaustive `switch` with
  no `default` arm. Rules can be registered only through
  `DomainStoryRules.addVerdictRule`, so a raw `return false` or
  `return undefined` does not compile.
- `noImplicitReturns: true` in `tsconfig.json` and the missing `default` arm
  are both load-bearing: together they turn a deleted case into error TS7030.

For all other adapters:

- What an element is, its element type, its icon name and whether it
  refers to an icon, is asked of `story/domain/elementTypes.ts` or an
  element predicate. Architecture rule O forbids composing, parsing or
  comparing a whole element type anywhere else ([ARC-9](#arc-9)).
- Direct infrastructure imports of `story/domain/elementPredicates` are frozen
  in an allowlist that can only shrink. A stale entry also fails the rule. A
  new adapter gets a domain-facing decision API instead of a predicate
  import, even when it only needs legitimate type dispatch.
- `docs/infrastructure-decision-audit.md` classifies the remaining adapter
  branches and lists candidates for extraction.

**Rejected alternatives.**

- **Return raw diagram-js values from the domain:** this puts wire semantics
  in domain code and keeps the trap where `undefined` means allowed.
- **Fold `null` and `undefined` into one kind, or use three kinds plus a
  flag:** this hides a difference diagram-js acts on. `GlobalConnect` skips its
  marker on `null`, but `undefined` would let a global-connect drag start from
  a label.
- **An architecture-test scan for `undefined` returns:** the invariant is a
  type relationship. The compiler checks it precisely, at the call site.
- **Ban conditionals, or all predicate imports, in infrastructure:** adapters
  must branch on framework state and concrete types. A one-off ban would also
  bundle unrelated redesigns into a single change.

**Consequences.**

- A forgotten `return` can no longer default to "allowed". Every deferral is
  named, so adding one means a visible edit to a domain type.
- A `noOpinion` collapses to "denied" under `elements.create` but stays a
  deferral under `elements.move`. This behavior predates the decision and is
  now explicit where the result is folded. Changing it is a separate decision.
- Under `elements.create`, which only a paste reaches with connections, an
  annotation link is judged by its ends and an activity by where it lands, as
  a shape is. The paths differ only for an activity whose ends the grammar
  denies, which an imported story can hold; judging it by its ends would
  silently refuse the whole paste. This behavior predates the decision, and
  the `DomainStoryRules` specs pin it. Changing it is a separate decision.
- Rule J limits only direct dependencies. It cannot prove that adapters are
  free of policy, so review and the audit are still needed.

## <a id="arc-4"></a>ARC-4 — Rendering is read-only; model writes are commands

- Status: accepted
- History: 2026-07-27 decided (ADR 0016); 2026-12-04 the dirty flag also
  counts an icon-set edit, which changes the story document without a
  command ([ICO-6](icons.md#ico-6)); 2026-12-07 the dirty flag also stays
  set for a story drawn again with its unsaved changes restored, and an
  import applied in place begins the editor session anew without a new
  session ([ARC-8](#arc-8)); 2026-12-10 the dirty flag is gone, because no
  host could read it and its "clean" meant "nothing changed since the
  editor session began", not "saved"; hosts track saved state themselves
  ([API-6](public-api.md#api-6)); 2026-12-11 the commands that change an
  activity's source ask `ActivitySequence` for the sequence numbers and one
  writer applies them, `activity.directionChange` included, which had its
  sequence number computed before the command ([ARC-7](#arc-7));
  2026-12-12 no command mirrors where an element lies, its size, its group,
  or a connection's ends and waypoints into the element record any more:
  the export projects them from the canvas, so a new command cannot leave
  the story document behind the canvas; the per-command mirror of the
  updater and of the direction change is gone ([DOC-3](documents.md#doc-3),
  [DOC-4](documents.md#doc-4))
- Enforced by: architecture rules I and W;
  `RendererModelPurity.browser.spec.ts`; `UndoRedoSymmetry.browser.spec.ts`

**Context.** `DomainStoryRenderer` wrote to the model it painted. Some writes
were corrections (the activity overlap nudge, the default color). Others
assigned ownership (element type, sequence numbers, annotation height, the
dirty flag). Each was a defect, for three reasons:

- A repaint is not a user action, so the write bypassed undo and
  transactions.
- Repaints run an unbounded number of times, so a correction that reads its
  own output accumulates: an activity's start point crept 5 px per open.
- Imported stories share business objects with the file, so drawing wrote
  directly into the next export.

**Decision.** Drawing is a read. No file under a `renderer/` folder may mutate
an element, its business object, or any service that records state. Every
model mutation belongs to one of three places, all visible to undo and review:

- a command handler or command interceptor
- an import repair
- the export projection

The renderer may read session-local presentation state, such as color
previews ([EDT-2](editor-features.md#edt-2)), but never writes it.

What the canvas holds, where an element lies, its size, the group it lies
in and a connection's ends and waypoints, a command writes onto the canvas
element alone. The export projection takes it from there
([DOC-3](documents.md#doc-3)); no command copies it into the element record
as well (architecture rule W).

**Consequences.**

- Behavior that existed only because a repaint ran had to move somewhere
  explicit:
    - Sequence numbers are written inside the command that changes an
      activity's source: a `CommandInterceptor` on `connection.create` and
      `connection.reconnect`, and the `activity.directionChange` handler.
      Each asks `ActivitySequence` and hands the changes to
      `SequenceNumberWriter`, which also reverts them.
    - Missing sequence numbers in hand-made files are filled once, on import.
    - Any new path that changes an activity's source must also ask the
      sequence. `popup/__tests__/ActivityNumbering.browser.spec.ts` covers
      this.
- The core keeps no dirty flag. Whether a story document is saved is the
  host's to track, through `story.changed` or by comparing the export with
  what it saved last ([API-6](public-api.md#api-6)).
- A repaint that needs new artwork
  ([ICO-4](icons.md#ico-4)) fires `elements.changed` without a command. It is a
  read of unchanged business objects.
- Rule I is syntactic. The browser spec, which repaints and diffs every
  business object, is the proof.
- A new command that moves, resizes or reconnects an element needs nothing
  beyond its diagram-js command for the export to follow it. Rule W is
  syntactic too; `UndoRedoSymmetry.browser.spec.ts` replays moving,
  resizing, reconnecting and moving points on the exported story document.

## <a id="arc-5"></a>ARC-5 — Mutable state is per instance; module scope stays pure

- Status: accepted
- History: 2026-07-23 decided (ADR 0012); 2026-12-11 isolation is also
  proven with two clients rendered on one page in Chromium, since the
  browser tier exists ([TST-2](testing.md#tst-2))
- Enforced by: architecture rule H; `MultiInstanceIsolation.spec.ts`;
  `EgonClient.browser.spec.ts`; `LabelEditorIsolation.browser.spec.ts`

**Context.** Several `EgonClient` instances must work on one page: multiple
VS Code webview editors, route reuse, side-by-side diffs. Each client gets its
own didi injector. Mutable state at module scope (the icon catalog, the id
list, the renderer's marker counter, a number stash) was shared by every
instance anyway, so clients contaminated each other.

**Decision.**

- Mutable state lives on didi-instantiated classes, so each injector, and
  therefore each editor session ([ARC-6](#arc-6)), owns its own copy. Module
  scope holds only pure functions and frozen configuration.
- When code is ported from upstream, its module-level state becomes an
  injected service ([FND-3](foundations.md#fnd-3)).
- Instance-scoped work never queries the global document. Replay, for example,
  uses its session's registry and canvas, not document-wide selectors.
- Rule H bans column-0 `let`/`var`, `const x = new …`, and `const x = []` in
  non-test source. Its allowlist is empty, and any entry would be a reviewed
  exception.

**Rejected alternatives.**

- **Keep module state and reset it between instances:** there is no reliable
  teardown hook, and shared state is a bug even with one instance.

**Consequences.**

- Clients no longer contaminate each other. Isolation is proven at the
  injector level in the unit tier, and with two clients rendered on one page
  in the browser tier.
- Rule H is pattern-based. It does not catch every shape, for example a
  `const o = {}` that is mutated later. Extend the patterns when a new shape
  appears.

## <a id="arc-6"></a>ARC-6 — Editor sessions are the lifecycle unit; whole-document work is built in a candidate first

- Status: accepted
- History: 2026-09-08 decided for imports (ADR 0024); 2026-09-11 reused for
  visual export, replay and color picking (ADRs 0026, 0030, 0031, 0034);
  2026-12-02 the import and visual export became application services
  against a session port, with the swap as a replaceable promotion strategy,
  because the import's failure matrix could only be tested in Chromium while
  it lived in the diagram-js adapter; 2026-12-02 the reason for keeping the
  import in the adapter now cites the exported role ports after the
  `ModelerPort` split ([API-1](public-api.md#api-1)); 2026-12-04 a candidate
  receives only the host's icon registrations, not the whole icon catalog,
  so no story document's artwork reaches the next one
  ([ICO-7](icons.md#ico-7)); 2026-12-04 a candidate is laid out in an
  off-screen staging element attached to the document and sized from the
  live canvas's content box, and a canvas without a size keeps its last good
  view, because an import into a hidden, detached or padded container threw,
  drew the story at zoom 0 or changed the zoom; 2026-12-04 a committed import
  reopens the interaction the user had open in the new session, uncommitted
  ([EDT-7](editor-features.md#edt-7)); 2026-12-07 a held gesture is
  cancelled and the open interaction suspended once the rehearsal succeeded,
  before the promotion, and a promotion strategy reports a commit or a
  rejection after a change, because [ARC-8](#arc-8)'s apply in place clears
  the live session inside the strategy; 2026-12-07 the rehearsal also tells
  the strategy whether the live session was held still, because
  [ARC-8](#arc-8)'s apply in place may clear it only then; 2026-12-07
  [ARC-8](#arc-8) accepted: its apply in place is the promotion strategy in
  force for imports, so an import keeps the canvas element, the injector and
  the live view, and the swap serves only the imports ARC-8 sends to it;
  a size change a read of the view finds is checked again in the next
  frame, because a canvas no longer gets a fresh resize observer with each
  import; 2026-12-11 the promotion strategy is no longer exchangeable,
  because since [ARC-8](#arc-8) only the apply in place is in force:
  `ImportTransaction` applies in place itself, the swap is its private
  fallback, and architecture rule T keeps the clear, the renewal and the
  promotion of a session to the import; `EditorSessionPort` stays the seam,
  with the diagram-js and the in-memory adapter; 2026-12-11 the import
  returns the EGN version it read and the connections the import repair
  dropped, taken from the prepared story, and the collaborative engine takes
  its import data from that return value instead of listening for the
  repair; 2026-12-11 the session port draws a copy of a prepared story, so
  one prepared story can be drawn into any number of sessions and the
  import prepares each document once, because the rule that a prepared
  story is drawn only once was a fact every caller of the port had to
  know, and the in-memory session port checked it while the diagram-js
  one did not; 2026-12-11 the session port draws a new session in one
  operation, which restores the host's registrations, draws a copy of the
  prepared story and shows the view it is given, and leaves no session
  behind when it fails; it no longer hands out an empty candidate, because
  the rehearsal, the last fallback and the visual export each repeated
  that order and its cleanup; 2026-12-11 the session port holds a session
  still in one operation, which cancels the held gesture, suspends the
  open interaction and checks that no command runs, never throws, and
  alone hands out a session as still; it no longer offers the gesture and
  the command stack, nor suspending an interaction on its own, because the
  import repeated that order and its failure handling itself, and
  architecture rule T now keeps holding a session still to the import too,
  because only the import reopens the interaction it suspends; 2026-12-11
  the session port draws into a session held still in place in one
  operation, which clears it, restores the host's registrations and draws
  a copy of the prepared story, and takes only a session that holding it
  still handed out; it no longer offers clearing a session, drawing a story
  or restoring the host's registrations on their own, because the apply in
  place and the redraw repeated that order, and the in-memory session port
  had to check that a session was cleared only once held still and drawn
  into only once empty, which the operation now makes impossible to get
  wrong; architecture rule T names drawing in place where it named the
  clear; 2026-12-11 the session port hands on the host's registrations and
  the view of a session in one read, and takes what drawing its story
  again needs, its export, the host's registrations, the view and the
  version it was imported with, in another; it no longer offers the icon
  catalog, reading the view or reading the imported version on their own,
  because the rehearsal, the visual export and the import before the clear
  each repeated those reads; 2026-12-11 the session port's lifecycle checks
  hold for both adapters: it promotes only a candidate that was neither
  promoted nor disposed, disposes only a session that is not live, once, and a
  disposed session refuses to be drawn in place, to reopen an interaction
  or to restore its story state; `EditorSessionOwner` refuses all of
  that too, and the shared contract checks it against both, because only
  the in-memory session port refused it, while the diagram-js one promoted
  a session promoted before and disposed the live one; the in-memory port
  keeps no rule of its own, and a spec makes one of its operations fail
  rather than a step inside one, except the steps of holding a session
  still, whose failures the port hands back; 2026-12-11 the import
  announces the live session once per run that changed it, on a commit and
  on a rejection, a swap and a redraw in place included, after the previous
  session's work expired and before anything is published; the session
  port's renewal became that announcement, and the host's icon
  subscriptions follow it instead of the promotion and the renewal, because
  on the swap they moved inside the promotion, before the import cancelled
  the previous session's color-picker request, while the host's other
  subscriptions moved after it; architecture rule T names announcing a
  session where it named renewing it; 2026-12-11 the host's other
  subscriptions and the replay follow the announcement too, subscribed at
  `EditorSessionOwner` where `DiagramJsModelerAdapter` composes them, and
  the import carries no follower ports any more, because it moved them
  itself through two ports of its own at the moment it already announced;
  the color-picker request of the previous session is still cancelled
  before the announcement, so the host hears it close; 2026-12-11 the
  collaborative engine follows the announcement too and moves only when it
  names a session other than the one before, and `EditorSessionOwner` no
  longer tells anyone of a promotion, because the engine was the last to
  move inside the promotion; a redraw in place still leaves the engine
  where it is, so a selection that was empty is not reported again
  ([ARC-8](#arc-8)); every follower of the live session now hears one
  signal at one moment; 2026-12-14 the core cancels the palette tooltip
  diagram-js still has pending when a session is destroyed, because
  diagram-js does not, and its timer then threw from a destroyed canvas;
  2026-12-21 an extension module's listener on `diagram.destroy` or
  `diagram.clear` returns nothing, because a value skips the rest of the
  teardown or the clear ([ARC-10](#arc-10)); 2026-12-21 a stop of
  `diagram.destroy` or `diagram.clear` by an extension module is ignored
  and reported, so a session's teardown always completes, because a stopped
  destroy left its listeners, its resize observer, a held gesture and an
  open popup alive on the destroyed session ([ARC-10](#arc-10)); 2026-12-22
  a listener a session adds to the page ends with the session at the
  latest, through `listenOnPage()` or the signal of an owner the teardown
  releases, because the label editor's suggestions removed their listener
  on the document only when the editor completed or cancelled, which a
  teardown never fires, so a client destroyed with the label editor open
  on a work object stayed reachable from the document; 2026-12-22 an
  observer a session starts ends the same way, through `observeSize()` or
  `observeMutations()`, and a listener on the page needs its signal under
  any name, on a media query list or another target that lives as long as
  the window too, and no timer repeats or schedules itself again, because
  rule AE found the page only by its name and no observer at all, so the
  next one could outlive its session unnoticed; 2026-12-26 no template has
  an element without an interpolation, because the template tag kept such an
  element, and through it the first activity popup and the first color picker
  drawn on the page, so the client they belonged to stayed reachable after
  its destroy; the teardown spec checks the first client on the page on its
  own and collects asynchronously, because a client before it hid the leak
  and a synchronous collection now and then found a session that nothing
  kept; 2026-12-27 each session's injector says what the session is for, and
  a promoted session hears `dst.session.live`, because an extension module
  could not tell the live session from a rehearsal or a visual export, and
  a host told them apart by where the core lays out a candidate;
  2026-12-27 a second service, `ImportLifecycle`, tells every import's
  start and end on the live session ([ARC-10](#arc-10)) and refuses an
  import inside another one from the start on, because the events have to
  include the parse of a text and the fit, which the transaction does not
  know; 2026-12-27 `EditorEngine` assembles the session owner, the modeler
  port, the icon port and the color picker and tears them down, for both
  facades and the test harness, because each of the three wrote that
  assembly down itself and reached past the adapters to do it;
  2026-12-27 `EditorEngine` holds the client's read-only lock and every
  session reads it, because a candidate that starts unlocked would become an
  editable story when it is promoted
- Enforced by: architecture rules T, AE and AJ ([ARC-2](#arc-2)),
  `ImportTransaction.spec.ts` (the failure matrix, against the in-memory
  session port), `editorSessionPortContract.ts` (against both session
  ports), `EditorSessionOwner.browser.spec.ts` (one case per follower of
  the announcement), `AtomicImport.browser.spec.ts`,
  `PaletteTooltip.browser.spec.ts`, `ClientTeardown.browser.spec.ts`
  (every stop of `diagram.destroy` against everything the user can have
  open: a gesture, an interaction, the popup menu or the color picker, and
  the first client on the page with each of them),
  `EditorSessionPurpose.browser.spec.ts`, `ImportLifecycle.spec.ts`,
  `EditorEngine.browser.spec.ts` (the assembly and its teardown)

**Context.** A diagram-js injector owns its stateful modules, DOM, listeners,
command stack, icon registries, and renderers as one unit. The importer used
to clear the active diagram and rebuild it in place. Any exception after the
clear left a partial replacement and destroyed the original elements and the
undo history. Restoring an exported snapshot cannot bring back object
identity, undo/redo state, extension state, pending notifications, viewport,
or icon catalog.

**Decision.** `EditorSessionOwner` (modeler infrastructure) owns the active
session. Work that replaces or renders a whole document first builds a
complete candidate session in an off-screen staging element of its own, which
the core creates: hidden, attached to the host container's document, laid
out, and as large as the live canvas's content box, with a fixed fallback
size while the container has none. The candidate is never staged in the
host's container, because it may be hidden or not in the document, and then
nothing in it can be measured. The candidate
uses the same configuration, text renderer, and additional modules as the
active session. It has its own DOM, inactive icon stylesheet, and injector,
and a sanitized copy of what the host registered in the active session's
icon catalog: its artwork and the icon set the host chose last. The artwork
the active session's story document brought stays behind
([ICO-7](icons.md#ico-7)).

The import is an application service, `ImportTransaction` in
`modeler/service`. It works against the `EditorSessionPort` domain port,
which `DiagramJsEditorSessions` implements over `EditorSessionOwner`, and
reports errors after a change through the `ErrorReporter` port. Visual
export, `VisualExportService` in `modeler/service`, builds and destroys its
candidate through the same port. The port promotes only a candidate that
was neither promoted nor disposed, disposes only a session that is not live,
once, and does not draw into a disposed session, reopen an interaction in
it or restore its story state. It builds a candidate in one operation: it
restores the host's registrations, then draws the story and
shows the view it is given, and it destroys a candidate whose drawing
failed before the failure reaches the caller. What a candidate takes from
the live session, the host's registrations and the view, the port hands on
in one read. It draws into the live session in place the same way, in one
operation that clears the session first and takes only a session held
still (below). A failure there leaves the session as it was, cleared or
partly drawn, so the import draws it again or replaces it
([ARC-8](#arc-8)). What drawing the live story again needs, its export,
the host's registrations, the view and the version it was imported with,
the port takes in one snapshot, which changes nothing. Only after every
step succeeds does the
import, synchronously, make the rehearsed document what the user sees. It
applies the document in place to the live session, which keeps its canvas
element, its injector and its view, and draws the previous document again
when that fails ([ARC-8](#arc-8)). The swap, which promotes the candidate
instead, is the import's private fallback: ARC-8 sends an import to it when
the live session cannot be cleared, and the last fallback promotes a
candidate built from the previous document the same way. No other service
holds a session still, draws into it in place, promotes it or announces it. A committed import returns what it
read, the EGN version and the connections the import repair dropped
([DOC-2](documents.md#doc-2)), taken from the prepared story before
anything is published, so the collaborative engine reads them from that
return value and not from a session a host callback may have destroyed.
Before the import changes the live session, a gesture the user holds is
cancelled, and the label editor or activity popup the user had open is
suspended without committing; `ImportDuringGesture.browser.spec.ts` pins
what an `EgonClient` host sees of the cancel. The port does both in one
operation that holds the session still: it then checks that no command
runs, never throws but hands back what failed, and hands out the session
as still only when every step succeeded and no command runs. After it:

1. Subscriptions follow the live event bus, which an import applied in
   place keeps. The import announces the live session for that once, after
   the previous session's work expired, also on a rejection after a
   change; a swap that fails announces nothing. The host's subscriptions,
   the replay and the collaborative engine hear the announcement from
   `EditorSessionOwner`, and nothing else tells them of a promotion.
2. Pending deliveries that no longer apply are cancelled.
3. Public notifications are published.
4. The suspended label editor or activity popup is reopened, uncommitted,
   on the element with the same id in the live session, with the input the
   user changed ([EDT-7](editor-features.md#edt-7)).
5. The candidate is destroyed, and the previous session too when it is no
   longer live.

Each session's injector holds the service `editorSessionPurpose`, whose
`current` says what the session is for: `"live"`, the one the user sees;
`"rehearsal"`, a candidate an import drew and may promote, the one of
[ARC-8](#arc-8)'s last fallback included; or `"visualExport"`. It is
there before the first module is constructed, and an extension module can
read it, not change it. A promotion makes it `"live"`. The announcement of
step 1 then fires `dst.session.live` on the promoted session's event bus,
once, after the core's own followers moved there. A listener that throws is
reported and keeps no other module from hearing it. An import applied in place
and a session that is live from the start fire none: the session's modules
read `"live"` in their constructor. A replaced session keeps `"live"` until
the import destroys it, in the same call.

The injector of every session holds the service `editorReadOnly` the same way.
Its `current` says whether the user may not change the story. The value is the
client's, not the session's: `EditorEngine` owns the one lock, and a live
session, a rehearsal, the candidate of [ARC-8](#arc-8)'s last fallback and a
visual export all read it, so it holds before the first module of a session is
constructed and needs no step of the import. A change of the lock fires
`dst.readOnly.changed` on the live session only, and on a candidate that was
built before the change once it is live
([EDT-11](editor-features.md#edt-11)).

A failure in the rehearsal destroys only the candidate and touches neither
the gesture nor the interaction. A swap that throws before it changed
anything destroys the candidate too and reopens the interaction in the
live session; the cancelled gesture does not come back. Session-scoped work
(color-picker requests, replay, pending PNG exports) is invalidated by a
successful import or by destruction. A failed import does not invalidate
it, except for what ARC-8's fallbacks stop.

The page outlives every session: the document, the window, their body and
root element. A listener a session adds there keeps whatever it refers to
reachable for as long as the page lives, so it ends with the session at
the latest. It goes through `listenOnPage()` (shared infrastructure), which
removes it when its owner releases it or on `diagram.destroy`, whichever
comes first, or it names the `signal` of an owner the session's teardown
releases, as the built-in color picker does with its disposal. A media
query list, the visual viewport, a document's fonts and the like live as
long as their window, so a listener on one of them is one on the page. An observer keeps its callback until it is disconnected: it starts
only through `observeSize()` or `observeMutations()` in the same module,
which disconnect it when the signal they are handed aborts, the picker's
or the session's from `untilDestroyed()`. A timer that repeats keeps its
callback until it is cleared, and one that schedules itself again never
lets go of it, so the core starts neither; a timer that runs once lets go
of its callback after it ran. Its removal
never waits for an event that only the end of an interaction fires, such
as the label editor's complete or cancel: a teardown ends the interaction
without it.

A module outlives every session too. The template tag of `diagram-js/lib/ui`
(htm) builds an element without an interpolation, in itself or in anything
inside it, once per template and hands out the same object at every drawing.
Preact links that object to its parents in the first drawing, and drops the
link only if the first drawing is also the last: the next one works on a
copy. The parents carry the callbacks of the popup or picker, and those
reach the session. So every element of a template has an interpolation, a
fixed text included: `<h3>${"Edit Activity"}</h3>`.

A destroyed client therefore leaves nothing on the page that reaches it,
whatever the user had open and whatever an extension module does to
`diagram.destroy`; `ClientTeardown.browser.spec.ts` checks this with a
forced garbage collection.

The import hands the live session's viewport to the candidate. Each
session's view is owned by a `ViewportKeeper` (modeler domain), whose
decisions `CanvasViewport` applies to the canvas. A canvas without a size,
because its container is hidden or not in the document, never gets a
viewport without an area: it keeps the last good view and shows it once it
has a size again, and a fit, `fitToScreen()` included, waits the same
way. The last good view is the last view the canvas showed, also
when nobody navigated. A session that keeps no view, because its canvas never
had a size and none was set, hands none on; a host that reads its view gets a
placeholder the keeper decides. The swap calls `canvas.resized()` once the
candidate's canvas is in the host's container, and a `ResizeObserver` reports
when a hidden container is shown again. The observer compares with the size
it reported last, so a container that a read found hidden and that is shown
again before the next frame would go unreported: a size change a read of
the view finds is therefore checked again in the next frame. Restarting the
observer instead would make it report inside its own callback, which the
browser announces as an error on the window.

`ImportLifecycle` in `modeler/service` stands around the transaction. It tells
the live session that an import starts and, once the import is over, how it
ended, on the session that is live by then: the promoted one after a swap or
the last fallback, which hears the end without a start. Everything a facade
counts to its import runs in between, for the collaborative one the parse
before the transaction and the fit after it. An import from a listener of
either event is an import inside another one and is refused, as one from any
other callback of an import is. A listener that destroys the client in between
leaves no session to tell the end to, and one that does so at the start keeps
the import from drawing: it throws before the rehearsal.

`EditorEngine` in `modeler/infrastructure` is the one place that knows how the
editor of a client is put together. It creates the `EditorSessionOwner`, puts
the modeler port, the icon port and the color picker on it, and lets go of
them in one order: the picker, which answers through the modeler port, then
the icon port and the modeler port, which read the live session, then that
session. A step that fails stops none after it. An assembly that fails
destroys the session it created, so the container is left empty. `EgonClient`,
the collaborative engine and the test harness each put their interface on an
`EditorEngine` and wire nothing themselves; they read the live session and
follow its announcements through it, never through an adapter. What holds for
the client in every editor session, such as its extension modules, its text
renderer and whether it has a color picker, is given to the engine, which
hands it to each session through the owner.

`DiagramJsModelerAdapter` composes these services and calls them from
`ModelerPort.import` and the visual exports, because their role ports
(`StoryDocumentPort`, `VisualExportPort`) are exported types
([API-1](public-api.md#api-1)) and moving the import out of them would
change the public surface.

**Rejected alternatives.**

- **Snapshot and restore the active editor:** a snapshot does not contain the
  undo history, object identity, extension state, or pending deliveries.
- **Validate first, then import into the active editor:** sanitizers, custom
  modules, renderers, and DOM operations can still throw after validation.
- **Make import asynchronous:** this changes the public contract, and
  construction and promotion are synchronous anyway.
- **Hand out a lookup into the live session's services, such as
  `diagram.get(name)`:** [API-4](public-api.md#api-4) keeps every internal
  object out of a host's reach. An extension module reaches its session's
  services anyway, so the purpose adds no power, while a lookup would.
- **A fixed didi value for the purpose:** the injector hands out a value once,
  so the module of a promoted session would keep reading `"rehearsal"`.
- **Fire `dst.session.live` inside the promotion:** the last fallback has not
  restored the imported version then, the previous session's work has not
  expired, and the host's subscriptions still follow the previous session.

**Consequences.**

- An import whose rehearsal fails leaves the active editor and its
  subscriptions untouched. What a failure after the rehearsal leaves,
  [ARC-8](#arc-8) decides.
- During import and visual export, the core briefly holds two complete
  sessions, roughly doubling peak memory and construction work. This is
  accepted in exchange for true atomicity.
- `additionalModules` are session-scoped and are constructed for every
  rehearsal and visual export, also for attempts that fail, so they must
  clean up on `diagram.destroy`. An instance in the live session sees
  `diagram.clear` on each import applied in place instead
  ([ARC-8](#arc-8)). The core can roll back only effects the session owns.
  Extensions manage their own external effects. A listener on either event
  cannot stop it: the teardown of the core, of diagram-js's canvas and
  event bus and of every other module completes, and the stop is reported
  ([ARC-10](#arc-10)).
- A listener on the page that does not show its `signal` in an options
  literal fails architecture rule AE, and so does min-dom's `event.bind`
  or an `on…` handler on the page, which take no signal at all. Its
  type-aware half finds a document, a window, the global object, a media
  query list and the window's other long-lived targets by their type,
  under any name, and the body, head and root element through the names
  they were given. A listener on a target typed `EventTarget` or `Node`
  needs its signal too, since the page passes as either. An element of the
  page handed in as a parameter or kept in a field assigned later slips
  past, as do a timer that reschedules itself through a second function
  and a signal that nobody aborts; the teardown spec's forced collection
  catches what the rule misses for what it opens.
- Architecture rule AJ asks the template tag itself: it evaluates every
  template of the core twice, with stand-ins for the interpolations, and
  fails for an element that both evaluations return. An element built once
  and kept in a module's own binding slips past it. The templates of
  diagram-js are out of its reach: the search field, the tabs, the nested
  entries with their breadcrumbs and the documentation links of its popup
  menu have such elements, and the core uses none of them.
- The label editor focuses its box in the next task, a timer that runs once;
  the teardown spec destroys a client in the task that opened it, so a later
  end of that timer would fail it.
- diagram-js's palette tooltip keeps its show timer running when its
  session is destroyed, so the core cancels it on `diagram.destroy`
  (`PaletteTooltipTeardown`). It reads a private field of diagram-js; an
  update that renames it fails `PaletteTooltip.browser.spec.ts`, and once
  diagram-js cancels the timer itself the teardown goes.
- Errors in host observers or in cleanup of the old session happen after the
  swap. They are reported through browser error reporting (with a console
  fallback) and do not make a successful import look like a failure.
- The import's failure matrix, a failure at each operation of the session
  port before and after the swap, is unit-tested against an in-memory fake
  session port, which a shared contract keeps in step with
  `DiagramJsEditorSessions`. Atomicity inside one operation is shown by
  that contract and the browser specs, no longer by one unit spec per step.
  `AtomicImport.browser.spec.ts` proves the same against real diagram-js.
- A `ModelerPort` that a host passes to `EgonClient.create` does not run
  through `ImportTransaction`.
- The import prepares each document once. The session port draws a copy
  of a prepared story, so the rehearsed one is drawn again in place, and
  the previous document, prepared before the clear, serves both the redraw
  and the last fallback. The import clears the live session only when the
  gesture was cancelled and the interaction suspended. A rejection after the import
  changed or replaced the live session publishes neither the commit nor
  the repair. It still drops the host deliveries the attempt scheduled and
  moves the replay to the session live afterwards, because the clear
  removed the elements the replay's steps name. It invalidates
  session-scoped work only when a rebuilt session replaced the live one: a
  redraw's clear already closed the color-picker request, and pending
  visual exports still apply. After a commit or a rejection, the import
  lets go the previous session and the candidate whenever they are not
  live.
- An import works the same while the host's container is hidden, not in the
  document, or padded and bordered: padding and border do not change the
  zoom, and `getViewport()` never returns zeros or `NaN`. A view shown again
  in a container of another size keeps its box, so its zoom follows the new
  size. `ContainerLayout.browser.spec.ts` and, for the collaborative facade,
  `HiddenHost.browser.spec.ts` pin this.
- Showing a kept view or a waiting fit, once a hidden container has a size
  again, fires `viewport.changed`. It can fire without any host call, or
  inside a `getViewport()` that notices the new size first, so hosts must
  not read it as navigation by the user. A client whose container never had
  a size reports a placeholder view, `{0, 0, 1024, 768}`, which is scale 1
  only in a canvas of that size; handed back while a fit waits, it replaces
  the fit like any viewport set later.
- The candidate is drawn outside the host's container, so host CSS scoped
  under the container does not reach it; an import applied in place draws
  the story again inside the container. Label text was already measured
  outside it, by diagram-js in the document body.
- [ARC-8](#arc-8)'s apply in place keeps the live session and its kept view,
  so nothing is handed on; rehearsals and visual exports keep the staging
  element.

## <a id="arc-7"></a>ARC-7 — Domain objects own invariants and return decisions; diagram-js stays the system of record

- Status: accepted
- History: 2026-10-26 decided (ADR 0040); 2026-12-01 test-first is no longer
  stated here as a domain-only rule, because
  [TST-5](testing.md#tst-5) applies it to every layer; 2026-12-01 the rule
  that upstream names survive moves replaced by naming in the project's
  domain language, because there are no sync rounds left to pair the names
  for ([FND-3](foundations.md#fnd-3)); 2026-12-04 `IconCatalog` exists and
  owns the session's artwork and the host's registrations, while the icon set
  stays planned ([ICO-7](icons.md#ico-7)); 2026-12-04 `ViewportKeeper` owns
  a session's view while its canvas has no size, which diagram-js cannot
  hold ([ARC-6](#arc-6)); 2026-12-11 `ActivitySequence` exists and owns the
  sequence numbers: it alone states that an activity is numbered when it
  starts at an actor, and one writer applies and reverts its changes for
  create, reconnect, reversing the direction and the activity popup, while
  import repair applies them to the element records; 2026-12-11 architecture
  rule M locks that rule to `isNumberedActivity`, and null is the one value
  for no sequence number in every input and output of the domain;
  2026-12-11 the label-dictionary projection exists: it owns deduplication,
  empty labels, ordering and rename resolution, and the label dictionary
  service only gathers its snapshot and adds the artwork; 2026-12-11 the
  service has a rename applied through `LabelRenamePort`, which
  `labels.renameBatch` implements on the canvas; 2026-12-11 `GroupTree`
  exists and decides where a group lands, which members a group takes in and
  which members a removal keeps; `DomainStoryUpdater` applies its decisions,
  and the hint flags between it and a second interceptor are gone;
  architecture rule U keeps it the only infrastructure file that moves an
  element between containers; 2026-12-12 the label dictionary service reads
  its snapshot from the `StoryGraph` instead of a port of its own, so one
  snapshot of the domain story serves it; 2026-12-12 `StoryGraph` exists:
  infrastructure builds it from the element registry on every call of
  `StoryGraphPort`, and the queries over it are domain functions beside the
  decisions they feed; `CanvasObject` and `ElementRegistryService` are gone,
  the export reads element records through `ElementRecordsPort`, and the
  element record types are one per element type, with no `children` on a
  group; architecture rule V keeps the fields of diagram-js's element graph
  out of domain types; 2026-12-12 `LiveElementRecord`, the type of the
  record a canvas element holds, leaves out the fields the canvas holds,
  because no command writes them there any more ([ARC-4](#arc-4));
  2026-12-21 `ElementType` exists: the element type enum is renamed after
  it, its members name the annotation link, the work object and the
  annotation in the glossary's terms, and the element record types take
  their prefixes from it ([FND-4](foundations.md#fnd-4))
- Enforced by: architecture rule M (the rule that an activity is numbered
  when it starts at an actor is written once); architecture rule U (only
  `DomainStoryUpdater` calls `moveShape`, `moveConnection` or
  `moveElements`, or executes a `shape.move`, `connection.move` or
  `elements.move` command, in infrastructure); architecture rule V (no
  domain type declares `attachers`, `host`, `incoming`, `outgoing` or
  `labelTarget`); the per-file mutation gate ([TST-4](testing.md#tst-4))

**Context.** The domain layers were a functional core of interfaces and free
functions, and no domain object owned an invariant. An architecture review
found the cost of that:

- Activity numbering was spread over seven or more sites, and three
  infrastructure sites each restated "a step is an actor-sourced activity".
- Group nesting, cycle prevention, and adoption lived entirely in
  `DomainStoryUpdater`, a diagram-js `CommandInterceptor`.
- `CanvasObject` (`story/domain/canvasObject.ts`) mirrored diagram-js's
  element graph (`host: any`, `attachers: any`, `incoming`, `outgoing`). The
  import-based purity rule cannot detect framework leakage through a type's
  shape.
- `BusinessObject`, the type of an element record, served as the wire DTO,
  the domain record, and the diagram-js attribute bag at once. This is the
  root of the bugs where drawing wrote to the persisted model.

diagram-js owns element identity, mutation, and undo through its command
stack.

**Decision.** Domain objects own invariants and return **decisions**: the
changes a command should make. Infrastructure command handlers and
interceptors apply those decisions through diagram-js, so identity, mutation,
and undo stay with diagram-js. This extends [ARC-3](#arc-3) from free
functions to objects that protect an invariant.

- **Inputs are domain snapshots**, not framework-shaped objects.
  Infrastructure builds the `StoryGraph` from the element registry on every
  call of `StoryGraphPort`, so a command handler gets one per command. It
  holds every element with its id, type, label, container and place in its
  container's drawing order, its bounds, a connection's ends by id and an
  activity's sequence number. The queries over it are domain functions
  beside the decisions they feed: `sequencedActivitiesOf`,
  `labeledElementsOf`, `usedIconsOf`, `placedStoryOf` and
  `createReplayStory`. The export reads copies of the element records
  through `ElementRecordsPort`. `ElementRecord` has one type per element
  type, each declaring only the fields the core reads or writes; a group
  record has no `children`, because the import drops it
  ([DOC-2](documents.md#doc-2)) and an export never writes it
  ([DOC-1](documents.md#doc-1)). `LiveElementRecord`, the record a canvas
  element holds, leaves out where the element lies, its size, its group and
  a connection's ends and waypoints: the export takes those from the canvas
  ([ARC-4](#arc-4)). No domain type declares a field of
  diagram-js's element graph (architecture rule V).
- **A classic aggregate only where diagram-js does not own the state.**
  `IconCatalog` owns the icon catalog of an editor session: its artwork and
  the host's registrations, kept apart from the artwork a story document
  brought ([ICO-7](icons.md#ico-7)). Moving the icon set into it is still
  open. `ViewportKeeper` owns the view of a session's canvas while the canvas
  has no size and decides what the canvas shows once it has one again
  ([ARC-6](#arc-6)). Everything element-shaped stays in the registry.
- **Decisions without state.** `ActivitySequence` gets a snapshot of the
  activities and one event, such as a confirmed activity popup, and returns
  the sequence number changes. `SequenceNumberWriter` applies them inside the
  command that asked and reverts them on undo, so no registry beside
  diagram-js keeps sequence number state. Only `isNumberedActivity` asks
  whether an activity starts at an actor; every other reader asks it or
  `shownSequenceNumber`. "No sequence number" is null in every input and
  output of the domain, and undefined only means a field the element record
  leaves out.
- **The label-dictionary projection** (`labelDictionaryOf`,
  `workObjectLabels`, `resolveRename`) gets the labeled activities and work
  objects that `labeledElementsOf` picks from the `StoryGraph`, which the
  label dictionary service reads through `StoryGraphPort`. It decides which
  labels the label dictionary lists, in which order, and which elements a
  rename changes, by element id. The label dictionary service adds the
  artwork and hands the changes to `LabelRenamePort`, whose adapter applies
  them as one `labels.renameBatch` command, one undo step.
- **Group decisions over a nested snapshot.** `GroupTree` gets the domain
  story nested from the background, in drawing order, and answers where a
  dropped group lands without a cycle, which elements a group takes in and
  which members a removal keeps ([EDT-6](editor-features.md#edt-6)). It
  holds no state between questions. `DomainStoryUpdater` asks it afresh for
  each question and applies the answers through `modeling.moveShape` and
  `modeling.moveConnection`, inside the user action's command, so undo
  reverts them with it ([EDT-5](editor-features.md#edt-5)).
- **Element types.** `ElementType` in `story/domain/elementTypes.ts` names
  the six element types in the project's terms, and the functions beside it
  compose and take apart an element's `type`. Each element record type
  takes its prefix from it, so the two cannot drift apart. Its values are
  the file format's and never change ([DOC-1](documents.md#doc-1)).
- **Planned objects:** the icon set inside `IconCatalog`.
- **Classes only for invariants.** Pure functions that own no invariant stay
  functions.
- **Names follow the domain language.** A domain object, and the logic that
  moves into it, is named in the project's own terms, not after the upstream
  code it replaces ([FND-3](foundations.md#fnd-3)).
- **Test-first and mutation-gated.** Domain objects are written test-first,
  as code in every layer is ([TST-5](testing.md#tst-5)), and are gated per
  file ([TST-4](testing.md#tst-4)). Unfinished objects land through
  trunk-based delivery without flags in the domain
  ([ENG-4](engineering-practices.md#eng-4)).

**Rejected alternatives.**

- **A `DomainStory` aggregate that owns elements alongside diagram-js:** every
  built-in diagram-js command would need two-way synchronization, and undo
  would have to be reimplemented.
- **A domain event bus:** the command stack already is the event source. Typing
  the existing events is enough.
- **Keep the functional core unchanged:** without an owner, invariants keep
  being restated at each call site. That is how the group-source and
  hidden-number bugs slipped through near-total line coverage.
- **Move ports into an `application/` folder:** a rename with no behavioral
  gain, which would churn imports.

**Consequences.**

- Invariants become testable without a canvas, and the mutation gate applies
  to them.
- Adapters and interceptors shrink to translation. Adapter size is a progress
  measure alongside the mutation score.
- Snapshots must be built from the registry for each decision. Build them per
  command, not per render, to keep large domain stories responsive.
- There are two representations, snapshot and element, and their mapping
  lives in infrastructure. The mutation gate does not cover that mapping, so
  it needs its own browser-tier tests ([TST-2](testing.md#tst-2)).
- Logic leaves the files that came from upstream and takes new names, so
  the code can no longer be compared with egon.io's source line by line.

## <a id="arc-8"></a>ARC-8 — An import is rehearsed in a candidate session, then applied in place

- Status: accepted
- History: 2026-12-02 decided for the collaborative-modeler contract
  ([API-4](public-api.md#api-4)); 2026-12-04 a suspended interaction is
  reopened after the import, as the swap already does
  ([EDT-7](editor-features.md#edt-7)); 2026-12-07 settled what an import in
  place means for extension modules, focus and the selection, that only
  gestures are cancelled, what the redraw fallback stops and restores, and
  that an import requested inside a running command falls back to the swap,
  because the design of the switch found these open; recorded that an
  import from a listener at a drag's start is safe on neither path;
  corrected the consequence that only the peak memory and work of ARC-6
  stay, since every import applied in place draws the story twice;
  2026-12-07 the list of changes when accepted names only what is still
  pending, because the session seams for the apply in place already wrote
  into ARC-6 and EDT-7 that a held gesture is cancelled and the interaction
  suspended before the promotion, that a promotion strategy reports a
  commit or a rejection after a change, and that the interaction is
  reopened in the session live afterwards, also after such a rejection;
  2026-12-07 settled, while the strategy was built, how a running command
  is told (diagram-js's execution state, since the public command events
  do not bracket a command), that an import takes the swap instead of a
  rejection when its live session could not be held still, when the
  command stack cannot be read, or when the snapshot of the previous
  document or a preparation before the clear fails, that the rehearsed
  document is prepared again from the same parsed document, which
  preparing does not change, how long a restored dirty state lasts, that a
  session that imported no story document shows no version after a
  redraw, that the last fallback restores the version and the dirty state
  too, and which failure an import rejects with when the fallbacks fail;
  2026-12-07 accepted: every import, through `EgonClient` and through the
  collaborative facade, is applied in place; a hand-tool pan goes on from
  the view an import or the host left, because diagram-js's hand tool
  would put the view from before back; the collaborative engine reports
  the selection the clear empties once the import has drawn, as it did
  after a promotion; a command whose `colorPicker.closed` listener imports
  was verified to finish in the discarded session without an error; the
  clear closes an open popup menu, because diagram-js closes one only on
  `diagram.destroy`; [ARC-4](#arc-4), [ARC-6](#arc-6), [ICO-6](icons.md#ico-6),
  [DOC-2](documents.md#doc-2), [DOC-3](documents.md#doc-3),
  [EDT-2](editor-features.md#edt-2), [EDT-4](editor-features.md#edt-4),
  [EDT-7](editor-features.md#edt-7), the glossary's Editor session entry
  and `docs/Client.md` were edited to match; 2026-12-09 a replaced canvas
  hands its focus to the new canvas element, because losing it to the body
  stopped the user's keyboard shortcuts until they clicked the canvas;
  2026-12-10 a redraw and the last fallback restore only the imported
  version, because the core keeps no dirty flag any more
  ([API-6](public-api.md#api-6)); 2026-12-11 the apply in place, its
  fallbacks and the swap are steps of `ImportTransaction` itself, no longer
  a promotion strategy ([ARC-6](#arc-6)); what an import does is unchanged;
  2026-12-11 the rehearsed document is no longer prepared a second time
  before the clear, because the session port draws a copy of a prepared
  story ([ARC-6](#arc-6)), so its failure no longer sends an import to the
  swap; 2026-12-21 an extension module's `diagram.clear` listener must
  return nothing, because a value skipped `Canvas._clear` after the user
  copied an element and the import drew the next story on top of the
  previous one ([ARC-10](#arc-10)); 2026-12-21 a clear that an extension
  module stops throws, so the import rejects through the fallbacks instead
  of drawing the next story on top of the previous one, because the
  core's own rule against such a listener reaches no host code;
  2026-12-21 a clear that an extension module stops completes: the stop is
  ignored and reported, and the import shows only the new story, because
  [ARC-10](#arc-10) now makes every event the core relies on complete, and
  a rejection failed every import while the module stopped each clear; the
  public command events no longer lose their generic end event to a
  returned value, which leaves the order of the start events as the reason
  to read diagram-js's execution state
- Enforced by: `InPlaceImport.browser.spec.ts` (through `EgonClient`),
  `CollaborativeKeys.browser.spec.ts`,
  `DiagramJsCollaborativeEngine.browser.spec.ts` and the conformance kit's
  keys case (through the collaborative facade), `ImportTransaction.spec.ts`
  (the failure matrix, through the import transaction),
  `runningCommand.browser.spec.ts`, `PanAnchor.spec.ts`

**Context.** [ARC-6](#arc-6) promoted a complete candidate session on every
import, so every import replaced the canvas `<svg>`. Focus and selection
on the canvas were lost, and an open label editor or activity popup had to be
rebuilt in the new canvas ([EDT-7](editor-features.md#edt-7)). The collaborative-modeler contract does not state
that the canvas element survives an import, but it assumes it: the canvas is
mounted once, a host hands it focus with `focus()` on the canvas element, and
a running pan must keep running across an import. The contract's conformance
kit finds the canvas once per case and then imports again.
`@miragon/modeler-shell` binds to one diagram-js instance and tears itself
down on that instance's `diagram.destroy`: zoom, palette, viewport and, in its
IDE host, the document sync. Every suite renderer imports in place on one
diagram. They stay atomic by checking the text before the clear, or by
drawing the previous document again when the import throws. An `EgonClient`
host can import from a listener that fires while a diagram-js command runs,
or while diagram-js starts a drag. In both cases diagram-js goes on after the
listener with the elements it started on.

**Decision.**

- Every import, through `EgonClient` and through the contract alike, first
  builds the document in a candidate session as [ARC-6](#arc-6) describes. A
  text or document the candidate rejects leaves the live session untouched.
- After the candidate succeeds, the import is applied in place to the live
  session: its diagram is cleared and the document is drawn into it. The
  canvas element, the injector and its subscriptions stay. An extension
  module (`additionalModules`) of the live session therefore sees
  `diagram.clear` on each import instead of `diagram.destroy`; an instance
  built for a candidate is still destroyed with it.
- A canvas that had the focus keeps it across an import applied in place.
  Where the canvas element is replaced (every import that takes the swap
  below, and the last fallback), the promotion hands the focus to the new
  canvas element when the replaced one had it, without scrolling the page,
  and leaves it where it is otherwise. A host's reference to the canvas
  element still points to the removed one.
- The import clears the selection and selects nothing again afterwards. A
  host that watches the selection sees a selection that was not empty
  reported as empty exactly once, and nothing when it was empty already.
  The collaborative client reports it once the import has drawn the story,
  so a listener that reads the elements reads the imported ones.
- Before the live canvas is cleared, an open label editor or activity popup
  is suspended without committing, and a running gesture is cancelled, and
  so is a held press that has not reached the drag threshold yet. The cancel
  applies only when the drag that runs is a gesture or would start one: diagram-js runs an
  armed tool and a pan on the same dragging service, and both are spared. A
  running pan goes on from the current view, the one the import left or one
  the host sets after it, also when the hand tool runs it, which diagram-js
  would otherwise move back to the view from before. A pan on the empty
  canvas already moves by the pointer's way since its last move; a hand-tool
  pan whose view something else moved starts again from the diagram point
  that view shows under where the pointer last was.
- The clear closes an open popup menu, such as the replace menu of the
  context pad. It is no interaction ([EDT-7](editor-features.md#edt-7))
  and is not carried across: its entries name an element the clear
  removed, and diagram-js closes a popup menu only on `diagram.destroy`.
- After the import, also one rejected after the clear, the suspended
  interaction is reopened with the input the user changed on the element
  with the same id, when that element still takes it
  ([EDT-7](editor-features.md#edt-7)). The undo history is cleared without a
  `commandStack.changed` event, so the import adds no undo step and fires no
  `story.changed`.
- A successful import invalidates session-scoped work (color-picker
  requests, replay, pending PNG exports) as the swap did. A rejected import
  does not, except for what the redraw fallback below stops.
- If applying in place throws, the previous document is drawn again in
  place, and the import is rejected. The clear has already closed an open
  color-picker request, and the redraw does not bring it back. The redraw
  stops a running replay ([EDT-4](editor-features.md#edt-4)), whose steps
  name elements the clear removed; nothing in diagram-js stops it, because
  the clear empties the undo history without a `commandStack.changed`
  event. Pending PNG exports are kept. The imported version of the previous
  document is restored, so the redraw does not report the version the
  export writes. A session that imported no story document shows no
  version afterwards, as before. The previous document's changes are in
  the story drawn again, but no longer on the undo history.
- If drawing the previous document again also throws, a candidate session is
  built from the previous document, with its view and its imported version,
  and promoted as [ARC-6](#arc-6) describes. The import is
  still rejected with the failure of applying, the failure of the redraw is
  reported, and session-scoped work is invalidated.
- A clear that an extension module stops still completes. `diagram.clear`
  is an event the core relies on ([ARC-10](#arc-10)): a listener that
  returns a value, calls `stopPropagation()` or `preventDefault()` skips
  no listener after it, neither `Canvas._clear` nor the per-document reset
  of another module. The stop is reported once per client, and the import
  shows only the new story in the same canvas, the first import into a new
  client included.
- An import requested while a diagram-js command is running is not applied
  in place. The rest of the command would go on against the imported
  document, act on elements the clear removed, and leave its step on the
  fresh undo history. That one import falls back to the [ARC-6](#arc-6)
  swap: its candidate is promoted, and the rest of the command touches only
  the discarded session. `EgonClient` can reach this, for example from a
  `colorPicker.closed` listener, which the color picker fires inside a
  command that removes the element of its request. The collaborative facade
  does not reach it from its own listeners, because its import queue
  defers an import called during a delivery of those listeners to a later
  task. An extension module of the facade that imports from inside a
  command reaches it too. A running command is read from diagram-js's
  execution state, because the public `commandStack` events do not bracket
  one: a command's own start event reaches its listeners before the
  generic one. The generic end event reaches its listeners whatever a
  hook returns ([ARC-10](#arc-10)). `runningCommand.browser.spec.ts` pins
  both. diagram-js never ends
  a command that threw, so the next import takes the swap too, which
  discards that broken command stack.
- An import also takes the swap when the live session could not be held
  still, because cancelling the gesture or suspending the interaction
  threw, when the command stack cannot be read, and when the snapshot of
  the previous document or its preparation fails. Each of these is a failure
  inside the core or an extension module, found before anything changed.
  The swap is what such an import did before ARC-8, so the import goes on
  as it did; a rejection would fail an import the host could not avoid
  ([DOC-2](documents.md#doc-2)). The swap does not make a held gesture
  safe: a gesture still held on the discarded session meets the error at
  `diagram.destroy` that the drag-start case below describes. The failure
  is reported.
- Only on the swap and in the last fallback is the canvas element
  replaced.
- An import from a listener that fires while diagram-js starts a drag is
  safe on neither path, and this decision leaves it open. Dragging empties
  the selection at a drag's start, so `colorPicker.closed` fires there
  outside any command. Applied in place, the import cancels the gesture that
  is starting, and diagram-js then reads the ended drag and throws in its
  pointer handler. On the swap, diagram-js ends the drag on `diagram.destroy`
  of the discarded session, with the same error. The collaborative facade's queue defers such an import from its own
  listeners. An `EgonClient` host, or an extension module of either client,
  that imports there meets that error; this is a known gap.

**Rejected alternatives.**

- **Keep the swap and carry focus, selection and editors across it:** the
  shell would disconnect at every import, and the kit's keys and delete legs
  would keep aiming at a detached canvas.
- **Import in place without a rehearsal:** a document that throws while it is
  drawn would leave a partial canvas, the failure [ARC-6](#arc-6) was made to
  prevent.
- **Leave the client broken when drawing the previous document again
  throws:** the host would have to recreate the client, and the user would
  lose the document they were editing.
- **Cancel every drag before the clear:** it would end a pan and an armed
  tool, which the contract leaves running because neither is a gesture.
- **Reject an import whose live session could not be held still:** it keeps
  the canvas element and clears nothing, but an import that succeeds on the
  swap would fail, for a failure the host did not cause and cannot avoid
  ([DOC-2](documents.md#doc-2)).
- **Tell a running command from the public `commandStack` events:** a
  counter on them misses a listener of a command's own start event.
- **Reject an import whose clear an extension module stops:** the core
  detected the stop with one more listener, last and at the lowest
  priority, and the import rejected through the fallbacks. Every import
  failed while the module stopped each clear, the first one into a new
  client included, although the core can finish the clear itself
  ([ARC-10](#arc-10)). Checking that the canvas is empty would miss a stop
  after `Canvas._clear`, which still skips the reset of every module after
  it.
- **Take the swap when the clear is stopped:** every import would replace
  the canvas element and disconnect a `@miragon/modeler-shell` host.
- **Reject or defer an import requested inside a running command:**
  `EgonClient.import` is synchronous and has never failed for that reason
  ([DOC-2](documents.md#doc-2)), so a rejection would break hosts and a
  deferral would change the contract.

**Consequences.**

- Hosts may keep references to the canvas element and the diagram across
  imports, except across an import that takes the swap and the last
  fallback.
- An extension module that resets per-document state on `diagram.destroy`
  must also reset it on `diagram.clear`. A stop of either event by its
  listener is ignored and reported ([ARC-10](#arc-10)).
- Every import applied in place draws the story twice, in the rehearsal and
  in place, so it costs about twice the drawing work of the swap, and the
  peak memory of two sessions from [ARC-6](#arc-6) stays. The redraw
  fallback draws a third time; an import that takes the swap and a
  rejected rehearsal draw once.
- In the rare case where applying throws after the rehearsal succeeded, the
  previous document comes back without its undo history, selection and
  element object identity, and a cancelled gesture does not come back. This
  is accepted, because the alternative swap disconnects the host.
- In the rarer case where drawing it again throws as well, the canvas
  element is replaced and a `@miragon/modeler-shell` host disconnects, as on
  every import under [ARC-6](#arc-6). This is accepted, because it keeps the
  user's document.
- An import requested inside a running command also replaces the canvas
  element and disconnects a `@miragon/modeler-shell` host. This is
  accepted, because only an `EgonClient` host or an extension module can
  request one, and the collaborative facade's own listeners cannot. So
  does every other import that takes the swap, which only a failure inside
  the core or an extension module causes.
- The command check reads a private field of diagram-js. An update of
  diagram-js that renames it makes every import take the swap, which is
  safe, and fails `runningCommand.browser.spec.ts`.
- On that swap the running command finishes in the discarded session: its
  effect does not reach the imported story. For the color picker's case,
  a command that removes the element of the open request, it finishes
  there with no error thrown or reported, and the imported story starts
  with an empty undo history (`InPlaceImport.browser.spec.ts`). Other
  commands a listener could import from are not verified.
- If building or promoting that last candidate throws too, the import
  rejects with that last failure, the failures of applying and of the
  redraw are reported, and the host has to destroy the client and create a
  new one.
- The import without a command-stack event, the kept focus, the single
  empty selection, the cancelled gestures, the closed popup menu, the kept
  pan from the current view, the stopped replay, the restored version after a
  redraw, and the swap inside a running command, with no error escaping the
  command, are behaviour the swap gave for free or did not need; this
  repository pins each in the browser tier.
- A hand-tool pan is re-anchored by changing the start point of the drag
  diagram-js's dragging service holds. An update of diagram-js that
  renames it brings back the jump to the view from before, which
  `InPlaceImport.browser.spec.ts` catches.
- The canvas no longer gets a fresh resize observer with each import, so a
  size change a read of the view finds is checked again in the next frame
  ([ARC-6](#arc-6)).

## <a id="arc-9"></a>ARC-9 — Semantic ratchets freeze the offenders of their day and only shrink

- Status: accepted
- History: 2026-12-11 decided, with five ratchets: no `any` in domain code,
  no element type composed or parsed by hand outside `story/domain`, no
  lookup on the global document, no package import in a service layer, and
  no growth of a file over 450 lines; 2026-12-21 rule O reads the name of
  the element type enum from the file that declares it, because the
  renamed enum would otherwise have silently disarmed its patterns;
  2026-12-21 rule O gains a type-aware half without a list, because a
  whole element type compared with a string passed the raw scan, and an
  annotation or group whose element type carries a suffix lost its
  annotation links on recolor and its own default size
- Enforced by: architecture rules N–R in `src/architecture.spec.ts`
  ([ARC-2](#arc-2)); rule M is the first lock of a rule that is written once
  ([ARC-7](#arc-7))

**Context.** The rules of [ARC-2](#arc-2) lock imports and folder
boundaries. Erosion inside those boundaries passes them: a domain file typed
with `any`, an element type built from its prefix in the palette, a lookup
on the global document that finds another client's element on the same page
([ARC-5](#arc-5)), a service that names diagram-js, a file that keeps
growing. An architecture review found each of these in more than one place.
A rule that fails until every offender is gone cannot land before the
refactors that remove them, and a list that is only documented erodes like
any rule kept by discipline.

**Decision.**

- A semantic ratchet is a source scan in `src/architecture.spec.ts`, a raw
  text scan or, where comments and strings must not count, a parse with the
  TypeScript compiler API, with a frozen list of the offenders found on the day it lands: each file
  with its number of sites, or with its specifiers, never a line number, so
  an unrelated edit to a listed file breaks nothing.
- A ratchet only shrinks. It fails when a file gets more sites than its
  entry, an unlisted file counting as frozen at zero, and it fails when a
  file has fewer sites than its entry, so the PR that removes an offender
  lowers or removes its entry. Two PRs that both shrink a list resolve it
  when the second one merges.
- The line limit is 450. A file over it on the day the ratchet landed may
  not grow above its frozen count, and leaves the list once it is at 450
  lines or fewer; every other production file stays at 450 or fewer.
- Each ratchet that parses source tests its detector with tables of code it
  rejects and code it allows, and its failure message says how to fix the
  code, not how to edit the list.
- Rule O has two halves. The raw half is a ratchet over the source of every
  file outside `story/domain`: no element type composed or taken apart by
  hand, and no call of `is()`. The type-aware half asks the TypeScript
  checker, over every production file except `elementTypes.ts` and
  `elementPredicates.ts`, where a whole element type meets a plain string,
  which includes a value typed `any` or `unknown`, as diagram-js types an
  element's `type` and `businessObject`: an equality, a `case` of a
  `switch`, a lookup among element types, a search for one inside a
  string, an index into a table keyed by them, or a table built from them
  that any string may key. An element type is the
  enum declared in `elementTypes.ts`, found by its declaring file, or a
  string literal type in the `domainStory:` namespace. It landed with no
  site left, so it has no list; a site found fails at once.
- A rule that is written once stays written once. Its lock lands in the PR
  that brings its sites to one, as rule M did for the numbered-activity rule
  ([ARC-7](#arc-7)), not before.

**Rejected alternatives.**

- **Line numbers in the lists:** any edit above an offender would break the
  list without changing what it locks.
- **A ratchet that only fails on new offenders:** a removed offender would
  leave room for a new one in the same file, so the list would never shrink
  to what is left.
- **ESLint rules with a baseline:** as for [ARC-2](#arc-2), one mechanism
  keeps the rules and their reasons in one place.

**Consequences.**

- Erosion inside the boundaries breaks CI at once, while the refactors that
  remove today's offenders land one at a time.
- The raw scans are syntactic: an alias, such as an element type composed
  through a helper outside `story/domain`, slips past. They are ratchets,
  not proofs. The type-aware half of rule O follows an element type
  through aliases and helpers, but only into the forms it names.
- A PR that removes an offender has to touch the architecture spec as well.
  This friction is deliberate: it records the progress where it is checked.

## <a id="arc-10"></a>ARC-10 — A listener on the event bus stops an event only by calling for it, and never an event the core relies on

- Status: accepted
- History: 2026-12-21 decided, because a listener that forwarded a call
  returned the value of that call: after the user copied an element, the
  clipboard's `diagram.clear` listener returned what was copied, and the
  import drew the next story on top of the previous one; 2026-12-21 a
  host's listener that stops `diagram.clear` is detected, and the import
  rejects ([ARC-8](#arc-8)); 2026-12-21 the events the core relies on
  complete: a catalogue in `shared/infrastructure` names them, an installer
  on each event bus ignores a stop of one and reports it, and the check of
  `diagram.clear` goes, because an extension module's listener that stopped
  `diagram.destroy` left the client's teardown half done, one that stopped
  `commandStack.changed`, a command hook or a `dst.*` event hid story
  changes from the host, and the check could only detect a stop of one
  event, not finish it; 2026-12-21 every name the core listens to or fires
  is typed and classified at compile time, raw fires and a diagram's
  lifecycle are confined to their owners, and `busEvents.ts` holds the
  stoppable names too, because a listener on a name nobody classified, or
  a fire whose payload drifted from `EditorEventMap`, compiled;
  2026-12-22 `element.marker.update` and `element.updateId` complete, and
  `element.hover`, `element.out` and `element.mousemove` are classified as
  stoppable, because the core's own `bendpoints` service listens to them
  ([ARC-13](#arc-13));
  2026-12-22 the browser tier fails every spec in which a listener that no
  spec registered, of diagram-js or of the core, stops an event the core
  relies on, because the installer only reports such a stop, which a spec
  that stubs the report never sees, and only the core's own journeys were
  checked for one; the whole browser suite runs under that guard and finds
  none; 2026-12-27 the core fires `import.render.start` and `import.done`
  around every import, the two names outside its `dst.` prefix, and both
  complete, because code written for diagram-js reads these names to tell an
  import's view changes and element events from the user's, and a host that
  fired them itself knew neither when a queued import runs nor its warnings
  nor the session live afterwards; 2026-12-27 `askBusEvent()` asks a question
  whose answer the core reads, because the activity popup asks before it opens
  ([EDT-8](editor-features.md#edt-8)) and `fireBusEvent()` returns nothing;
  2026-12-27 the questions diagram-js asks before it runs an editor action,
  opens the context pad, the label editor or the popup menu, a key press and
  the steps of a drag are listed as stoppable, because a read-only story
  refuses them ([EDT-11](editor-features.md#edt-11))
- Enforced by: architecture rules X and AB ([ARC-2](#arc-2)), the types of
  `listen()`, `listenOnce()`, `fireBusEvent()`, `askBusEvent()` and
  `fireEditorEvent()`, `busEvents.types.spec.ts`, `editorEvents.types.spec.ts`,
  `eventBusListeners.spec.ts`, `busEvents.spec.ts`,
  `completingEvents.spec.ts` (the diagram-js internals the installer relies
  on), `ImportEvents.browser.spec.ts` (an import's two events, through both
  facades), `CompletingEvents.browser.spec.ts` (one case per event the core
  relies on), `CompletingEventsGuard.browser.spec.ts` (the core's own
  journeys stop nothing), `src/__tests__/setup/catalogueStopGuard.ts` (no
  module of diagram-js or of the core stops such an event in any browser
  spec)

**Context.** diagram-js reads anything a listener on its event bus returns
other than `undefined` as "stop this event": it skips every later
listener, those of a lower priority and those of the same priority
registered later. `false` also cancels the event. For a command hook, a
stopped specific event (`commandStack.<command>.<hook>`) skips the generic
one as well. Its types do not say so: a listener is typed to return
anything, and a function that returns a value stands in for one typed to
return `void`. The usual carrier is an arrow that forwards a call, such as
`() => clipboard.clear()`, whose value comes from a return type nobody
checked. diagram-js's `Clipboard.clear()` returns what was copied. The
clipboard's listener was the last of its priority on `diagram.clear`, so
after a copy it skipped `Canvas._clear` and every extension module's
listener. Forty registrations in nineteen files and two command
interceptors each had to avoid this by care alone. [ARC-8](#arc-8) already
had to work around it: it reads a running command from diagram-js's state
because a value can stop the generic end event.

**Decision.**

- egon-core registers on a diagram-js event bus only through
  `shared/infrastructure/eventBusListeners.ts`. `listen()` and
  `listenOnce()` register a wrapper that discards whatever the listener
  returns, and return the function that ends the registration.
  `QuietCommandInterceptor` extends diagram-js's `CommandInterceptor` and
  wraps every hook the same way; `canExecute` keeps its value, because it
  is the verdict of a rule. The editor events of `editorEvents.ts` go
  through `listen()`.
- A listener stops an event only with `event.stopPropagation()` and
  cancels it only with `event.preventDefault()`. Both say in the code that
  the stop is meant.
- The value protocols that diagram-js names in its own API stay as they
  are and do not go through the module: `RuleProvider.addRule` (a verdict),
  `Keyboard.addListener` (`true` for a handled key), the render hooks of
  `BaseRenderer`, and command handlers (the changed elements).
- Host code, such as an extension module, is out of the module's reach,
  so the events the core relies on complete. Such an event is a fact the
  core keeps state from, and `shared/infrastructure/busEvents.ts` names
  them: `diagram.clear` and `diagram.destroy`; the changes to elements and
  their graphics (`elements.changed`, `element.changed`, `shape.changed`,
  `connection.changed`, `root.changed`, the `shape.*` and `connection.*`
  additions and removals, `element.marker.update` and
  `element.updateId`); `commandStack.changed` and every
  command hook but `canExecute`, generic and per command; the changes to
  the view and the selection (`canvas.viewbox.changed`, `canvas.resized`,
  `selection.changed`); the end of a gesture, a pan, the label editor or
  the context pad (`drag.ended`, `drag.canceled`, `drag.cleanup`,
  `hand.move.cleanup`, `bendpoint.move.cleanup`, `directEditing.activate`,
  `complete`, `cancel` and `deactivate`, `contextPad.close`); the start and
  the end of an import (`import.render.start` and `import.done`); and every
  name that starts with `dst.`, a naming convention for the core's own
  signals. The catalogue imports no feature ([ARC-1](#arc-1)).
- The start and the end of an import are the one exception to the `dst.`
  prefix. diagram-js leaves the import to the notation, and bpmn-js named
  its events; chrome that drives every notation through diagram-js listens
  for those names. Every import fires `import.render.start` (`{}`) on the
  live session before anything changes, before the parse of a text too, and
  `import.done` once, on the session live afterwards, after the
  collaborative client's fit: with the `warnings` that `importText`
  resolves with, or with the `error` it was rejected with and no warnings.
  A pair never lies inside another ([ARC-6](#arc-6)). A listener that throws
  on either is reported and keeps no other from hearing it, because a module
  that misses the end takes every later change for the import's. Every other signal
  of the core keeps the prefix.
- The catalogue is also the type of every name the core uses on the bus.
  `busEvents.ts` lists, beside the completing names, the stoppable names
  the core listens to, and derives `CompletingEventName` (the exact names,
  `commandStack.<hook>`, `commandStack.<command>.<hook>` for every hook but
  `canExecute`, and `dst.*`) and `StoppableEventName` (the exact names and
  every `canExecute`). `listen()`, `listenOnce()` and `fireBusEvent()` take
  only a `BusEventName`, the union of both, and check every element of an
  array. Type-level assertions keep the two exact lists disjoint, keep
  every name that ends in `.canExecute` out of the completing ones, and
  keep every key of `EditorEventMap` completing, so `onEditorEvent()` and
  the triggers of a host event name only events that reach every
  listener. A new name compiles only once it is in one list, by the
  criterion above.
- The core fires only through `fireBusEvent()`, or `fireEditorEvent()`,
  which checks the payload against `EditorEventMap` and stays with the
  modeler feature. A raw `fire` or `createEvent` on a bus belongs to the
  listener module and the installer; creating, clearing and destroying a
  diagram belongs to `EditorSessionOwner` (rule AB). A question whose answer
  the core reads goes through `askBusEvent()`, which takes only a stoppable
  name; a returned `false` or `event.preventDefault()` refuses. A
  question is named as diagram-js names its own, `<what>.<verb>.allowed`,
  because a `dst.*` name completes and its answers are ignored.
  `dst.config.changed`
  carries no payload: its listeners read the icon set from its service. A
  draw into a session fires it after the story is on the canvas, from the
  modeler feature, so the story feature fires nothing.
- `shared/infrastructure/completingEvents.ts` installs on each event bus,
  in the first module of every editor session, before the core and every
  extension module. It overrides `createEvent` and `fire` on that bus
  object, never on the prototype ([ARC-5](#arc-5)). While an event carries
  a completing name, its `cancelBubble` and `defaultPrevented` read
  `false` and ignore a stop, and `fire()` returns `undefined`. So a
  returned value, `stopPropagation()`, `preventDefault()` and a last
  listener's `false` change nothing, also when diagram-js fires the same
  event object again under another name, as `ChangeSupport` fires
  `element.changed` as `shape.changed`.
- A stop that was ignored is reported through `reportError`, once per
  event name and client, with the event's name; during a session's
  teardown through the teardown's error reporter. The teardown of a session
  whose creation failed reports none, and a later stop of the same event
  is still reported.
- Every other event stays stoppable: the questions and intermediate events
  that diagram-js, the core or a host stop on purpose, such as every
  `canExecute`, `error`, `drag.init` to `drag.end`, `create.*`,
  `copyPaste.*`, `element.mousedown`, `directEditing.resize`,
  `keyboard.keydown`, every `*.allowed` question,
  `canvas.viewbox.changing`, the `bendpoint.move.*` and `hand.move.*` steps
  before their cleanup, and `render.*`. A core listener that must run
  however its event ends listens to a completing event, such as a
  cleanup.

**Rejected alternatives.**

- **A listener type that must return `undefined`:** it still compiles a
  listener typed `any`, a block that returns a value of type `any`, and a
  value forwarded from a port, and it costs annotations on named members.
  The wrapper closes all of them.
- **Removal by identity (`off(listener)`):** the bus holds the wrapper, not
  the listener. Finding the wrapper again would need diagram-js's private
  key or a module-level map ([ARC-5](#arc-5)). A returned function to end
  the registration is the pattern `EditorSessionOwner.onSessionChanged`
  already followed.
- **A free function that re-implements the command hooks:** it would repeat
  diagram-js's event naming and priority defaults. Overriding the one
  method every hook reaches keeps both diagram-js's own.
- **A rule against arrows that forward a call:** it misses method
  references and `return` in a block body.
- **ESLint rules:** as for [ARC-2](#arc-2), one mechanism keeps the rules
  and their reasons in one place, and `no-confusing-void-expression` would
  not flag `() => clipboard.clear()`, whose value is not `void`.
- **Patching `EventBus.prototype.on` for every listener:** it would break
  the value protocols above and diagram-js's own listeners, and it is state
  shared across instances ([ARC-5](#arc-5)).
- **A check per event, like the one `diagram.clear` had:** it only detects
  a stop and cannot finish a teardown that was skipped; firing the event
  again would run the listeners that ran once more. For events that
  diagram-js fires itself, such as `commandStack.changed` and the command
  hooks, the core has no moment after the fire at which to check.
- **Ignoring only `stopPropagation()`:** `preventDefault()` and a last
  listener's `false` make `fire()` return `false`, and `Dragging` then
  skips the prefixed event, such as `hand.move.cleanup`.
- **Making every event complete:** diagram-js's rules, `create`,
  `copyPaste` and the drag steps rely on a stop, and so do the core's own
  `error` listener and its copy of a label.
- **Rejecting or throwing on a stop:** the core could not finish what the
  stop skipped, and a host's module would fail inside diagram-js's call.
- **`EditorEventMap` in the shared catalogue:** it would move the payloads
  of the modeler feature into the shared kernel without a decision of
  [ARC-1](#arc-1). The assertion that its keys complete holds it to the
  catalogue from where it is.
- **Name the import's events `dst.import.started` and `dst.import.done`:**
  chrome shared between notations would need code for this one, and a host
  would go on firing bpmn-js's names itself.
- **Fire `import.parse.start` as well:** the start already comes before the
  parse, so it would say nothing more.
- **Fire `import.done` with the commit:** the collaborative client's fit
  would change the view after it, which a listener then takes for the
  user's.
- **Let a listener of `import.done` import at once through `EgonClient`:**
  the listeners after it would hear the second import's start and end before
  the end of the first, whose outcome they then keep as the last one.
- **Typing only the editor events:** the names diagram-js fires, the
  command hooks and the arrays a listener takes would stay unchecked
  strings.

**Consequences.**

- No listener of the core can skip `Canvas._clear`, the teardown on
  `diagram.destroy`, a host's listener or the generic command hook by its
  return value.
- An author who returns `false` to cancel an event cancels nothing. The
  failure message of rule X and its failing spec ([TST-5](testing.md#tst-5)) point to
  `event.preventDefault()`.
- `QuietCommandInterceptor` relies on every hook method of
  `CommandInterceptor` reaching `on(events, hook, priority, handlerFn,
unwrap, that)`. An update of diagram-js that changes this fails
  `eventBusListeners.spec.ts`, which runs against the real class.
- Rule X is syntactic: a bus held under another name than `eventBus`
  slips past, and so does a hook other than `canExecute` that a
  `RuleProvider` subclass registers, as [ARC-2](#arc-2) accepts for its
  other scans. A rule provider registers through `addRule` alone. Rule AB
  is syntactic in the same way, for a bus or a diagram under another name.
- The names are checked, the payloads of listeners are not: a listener
  still states what it expects of its event, as with diagram-js's own
  `on<T>`. Only the editor events carry a checked payload.
- A hook of `QuietCommandInterceptor` names its command without the
  `commandStack.` prefix, so its names are not typed; the hook decides
  whether its event completes, and every hook but `canExecute` does.
- A host's listener can no longer stop an event the core relies on: the
  stop is ignored and reported, so the host learns of the broken module and
  the core, diagram-js and every other module keep their state. On any
  other event a host's listener still skips every listener after it, as
  diagram-js decides.
- A listener of the core or of diagram-js that returns a value on a
  completing event would be reported as an extension module's stop.
  `CompletingEventsGuard.browser.spec.ts` runs the core's journeys and
  expects no report.
- The installer relies on diagram-js building every event through the
  bus's `createEvent`, reading `cancelBubble` before each listener, passing
  an event object it is given through with only its type swapped, and
  turning `defaultPrevented` into `false`. An update of diagram-js that
  changes any of them fails `completingEvents.spec.ts`, which runs against
  the real `EventBus` and `CommandStack`.
- Each listener call reads `event.type` once more to decide; the
  classification of a name is cached per bus.

## <a id="arc-11"></a>ARC-11 — A pass over a story document scales with its size, and its stack depth does not depend on it

- Status: accepted
- History: 2026-12-21 decided, because an import of a chain of groups listed
  innermost first took time quadratic in its depth, other passes were
  quadratic as well, and passes that recursed once per level of a nesting
  threw RangeError at depths a story document can carry; 2026-12-21 the
  JSON nesting limit is named: `MAX_JSON_DEPTH`, 1,000 levels, in
  `story/domain/jsonValue.ts` ([DOC-4](documents.md#doc-4)), because the
  engines' own `structuredClone` and `JSON.stringify` recurse once per level
  of a JSON value, and the copy, the comparison and the canonical writer of
  unknown fields walk with loops now; 2026-12-21 the group nesting limit is
  named: `GROUP_NESTING_LIMIT`, 1,000 levels, in `story/domain/groupDepth.ts`
  ([EDT-9](editor-features.md#edt-9)), which editing keeps, because
  diagram-js removes a group by recursing once per level of nesting;
  2026-12-21 the import and the text merge keep the group nesting limit
  too, because a story the core held past it could be exported but not
  edited; 2026-12-21 every domain pass runs its growth case, the text merge
  among them, and rule Z has no ratchet left, because no production file
  recurses outside `BOUNDED_RECURSION`; starting a replay stays pending in
  the browser growth spec, because diagram-js answers every marker change on
  a connection with a lookup over the bendpoints of all connections;
  2026-12-22 a growth case judges the exponent of the pass's growth, fitted
  over four sizes as [TST-6](testing.md#tst-6) decides, instead of the
  ratio between two sizes, because that ratio failed linear passes on a
  busy machine; resolving the references of a chain or a cycle of groups
  and renumbering sequence numbers that lie far apart get growth cases in
  place of the timeout budgets their specs had; 2026-12-22 starting,
  stepping and stopping a replay take linear time and their growth cases
  run, because the replay writes its classes onto the elements' graphics
  instead of through diagram-js's markers, and rule AG keeps those markers
  to the files that mark one element per user action, because a replay of
  8,000 sentences took 5.7 s to start; 2026-12-22 selecting every element
  and clearing that selection are covered and take near-linear time,
  because the core's own `bendpoints` service finds a connection's handles
  by id ([ARC-13](#arc-13)); rule AG stays, because every marker change
  still runs every listener of `element.marker.update`; 2026-12-22 the
  canvas growth cases run in one browser spec per area (import, icon set,
  replay, selection), so they run in parallel, and the story graph's case
  moves to the unit tier, over plain elements in a stand-in registry,
  because its read never makes the canvas run, and over a real canvas a
  linear read of 4,000 to 32,000 diagram-js elements already grew as
  size^1.31 in Chromium from its caches alone, failed beside other test
  workers, and at 250 to 2,000 elements failed in CI while it no longer
  caught a drawing order looked up per element; 2026-12-26 deleting the
  selected elements is covered and takes near-linear time, because the core
  takes what a command is about to remove out of the selection in one step,
  where diagram-js deselected each element by itself and every listener
  read the whole remaining selection each time, so deleting 1,000 selected
  sentences took over a second
- Enforced by: architecture rules Z and AG ([ARC-2](#arc-2)); the growth specs
  `storyPassGrowth.spec.ts`, `storyGraphGrowth.spec.ts` and the
  `*Growth.browser.spec.ts` of each canvas area, which use
  `expectNearLinearGrowth` ([TST-6](testing.md#tst-6))
- Enforced by: architecture rules Z and AG ([ARC-2](#arc-2)); the growth specs
  `storyPassGrowth.spec.ts`, `storyGraphGrowth.spec.ts` and the
  `*Growth.browser.spec.ts` of each canvas area, which use
  `expectNearLinearGrowth` ([TST-6](testing.md#tst-6))

**Context.** A story document is untrusted input: a host hands the core
whatever a file holds. Nothing stated how a pass over a story document may
scale, so each pass picked its own data structures. Some looked an element
up by scanning a list once per element, rewrote the icon stylesheet once
per icon, or nested groups round by round, which takes one round per level
of a chain listed innermost first: 3,275 ms at 20,000 groups, against 41 ms
for the same chain listed outermost first. Other passes recursed once per
level of a nesting the story document chooses, through groups, JSON values
of unknown fields or activities in a row, and threw RangeError from about
2,000 levels in Node and 4,000 in Chromium. diagram-js recurses on its own
too: removing every group of a chain 2,000 deep throws RangeError in
Chromium inside its nested delete.

**Decision.**

- The decision covers every domain pass over the elements, JSON values or
  icon set of a story document: preparing, parsing and repairing it,
  resolving its references, nesting its groups, merging two of its texts,
  writing its canonical text, its replay, label dictionary, sequence
  numbers, group tree and placed story. It also covers every
  infrastructure pass that runs once per import, draw, export or cut over
  the canvas or the icon set: the story graph, the icon stylesheet and the
  cut; every pass that presents a replay on the canvas: its start,
  each of its steps and its stop; and selecting every element,
  clearing that selection and deleting the selected elements.
- Such a pass costs at most O(n log n) in the size of the story document,
  counted in elements, icons and JSON values.
- Production code does not recurse. Outside the domain, a recursion is
  allowed only with a bound in its input, listed with that bound in
  `BOUNDED_RECURSION` in `src/architecture.spec.ts` and named here. Today
  that is `DomPurifyIconSanitizer`, which drops data URLs nested more than
  3 deep. A new entry needs an edit of this decision that names its bound.
- Where diagram-js itself recurses once per level of a nesting, the core
  bounds that nesting where a story enters or changes, so that no pass of
  the core's own has to overflow in its place. Group nesting and JSON
  nesting get such limits, each recorded in the decision on the part of the
  story document it bounds. The engines recurse the same way:
  `structuredClone`, with which an import clones the story it draws, and
  `JSON.stringify` recurse once per level of a JSON value. JSON nesting is
  bounded at `MAX_JSON_DEPTH`, 1,000 levels, in `story/domain/jsonValue.ts`
  ([DOC-4](documents.md#doc-4)), which copies, compares and checks JSON
  values with loops. Group nesting is bounded at `GROUP_NESTING_LIMIT`,
  1,000 levels, in `story/domain/groupDepth.ts`
  ([EDT-9](editor-features.md#edt-9)); editing, the import and the text
  merge keep it.
- Every covered pass has a growth case: `expectNearLinearGrowth` fits the
  exponent `k` of `time ∝ size^k` over four sizes and fails above
  size^1.5, measured as [TST-6](testing.md#tst-6) decides. A linear pass
  grows as size^1, an n log n pass as about size^1.1, a quadratic pass as
  size^2. Every domain growth case runs. A browser growth spec lists a
  pass that is not near-linear yet as pending and skips it until the change
  that fixes it; today none is pending.
- A presentation over many elements, such as a replay, writes its classes
  onto the elements' graphics and leaves a class that is already right
  untouched. It never changes diagram-js's markers (`addMarker`,
  `removeMarker`, `toggleMarker` on the canvas): each marker change runs
  every listener of `element.marker.update`, diagram-js's overlays and
  context pad among them, and diagram-js's own bendpoints looked through
  the handles of all connections on each one until the core replaced
  them ([ARC-13](#arc-13)). Rule AG keeps those markers to the files
  listed in `ONE_ELEMENT_MARKERS`, each with the one element it marks per
  user action.
- Before `elements.delete` removes its elements, on its first run and on a
  redo, and before an undo of `elements.create` does,
  `RemovalDeselection` in `modeler/infrastructure/selection` takes them
  and their connections out of the selection with one `select()`.
  Everything the user removes, by key, context pad or cut, runs
  `elements.delete`. The step runs in the command's `execute`, when the
  members a removed group keeps have left it
  ([EDT-6](editor-features.md#edt-6)), so they stay selected, and after
  the color picker has closed. `RemovalDeselection.browser.spec.ts` pins
  the one selection change for each of these ways; only the delete has a
  growth case, because drawing a paste takes about 50 times as long as
  its undo.
- Rule Z finds recursion with the TypeScript checker: an edge runs from a
  function to each function a call in it resolves to, directly or through
  that function's `call` or `apply`, and to each function or inline
  callback it hands to a synchronous array method. A strongly
  connected component with two functions or more, or one that calls itself,
  is recursive. A function handed anywhere else, such as to `setTimeout`,
  is no edge. No production file outside `BOUNDED_RECURSION` holds such a
  component.

**Rejected alternatives.**

- **Larger stacks:** browsers offer no way to raise the stack size, and the
  depth of the input would still decide whether a pass completes.
- **Wall-clock budgets in specs:** they depend on the machine and on what
  else runs, so they flake on a slow runner and pass a quadratic pass on a
  fast one. How the time grows across sizes measured together does not
  ([TST-6](testing.md#tst-6)).
- **Review only:** each of the quadratic passes and recursions passed
  review.
- **Emptying the whole selection before a removal:** it is as cheap, but
  a removal of some of the selected elements would lose the others.
- **An owned `selection` service that reports once per command:** its
  listeners would see removed elements as selected until the command ends.

**Consequences.**

- A crafted story document can no longer make an import, a text merge or
  a replay take quadratic time, or a pass of the core overflow the stack.
  Starting a replay of 8,000 sentences takes about 0.1 s instead of 5.7 s.
- The replay's classes are not diagram-js markers: `canvas.hasMarker` does
  not report them, and diagram-js's overlays and bendpoints do not carry
  them. Nothing in the core reads them there.
- diagram-js marks a selection one element at a time through the same
  markers. That code is diagram-js's own, and rule AG covers only the
  core's marker changes; the selection is near-linear because the core
  owns the `bendpoints` service ([ARC-13](#arc-13)).
- A removal through `elements.delete` fires `selection.changed` at most
  once for the elements it names and their connections, while all of them
  are still on the canvas. An extension module that calls
  `modeling.removeShape` or `modeling.removeConnection` itself still gets
  diagram-js's deselection per element.
- An iterative walk with an explicit stack is longer than the recursive one
  it replaces.
- The growth specs cost one to two minutes per tier
  ([TST-6](testing.md#tst-6)), and rule Z adds the build of one TypeScript
  Program, about a second, to the architecture spec.
- Rule Z does not follow a function through a parameter: a production
  function that calls a callback it was handed, and is handed itself,
  slips past, as [ARC-2](#arc-2) accepts for its other scans. The growth
  specs and the depth specs of each pass catch what it misses.

## <a id="arc-12"></a>ARC-12 — An identifier derived from text keeps two texts apart

- Status: accepted
- History: 2026-12-22 decided, because the icon class and the replace entry
  id lowercased the icon name and the activity marker id folded a color's
  punctuation, so the icons `Folder` and `folder` showed one artwork and
  kept one replace entry, an icon named `tool-group` took the group tool's
  glyph, and the colors `rgb(10.5,2,3)` and `rgb(10,5.2,3)` shared one
  arrowhead; 2026-12-22 the ids inside drawn artwork are derived per
  drawing, because the canvas and the visual export kept the ids an
  artwork was given, so an icon painted with the gradient, clip path or
  shape of another icon that used the same id, an element with the
  recolored definitions of another element of its icon, and a client with
  the definitions of another client on the page; 2026-12-22 the names of
  the text merge's conflicts are derived identifiers spelled as JSON Pointers beside element ids, and a
  join of texts by a separator is a fold, because the merge joined keys
  with `.`, so an unknown field `domainStory.title` and the title, or an
  element `iconSet.name` and the icon set's name, shared one conflict name
  ([DOC-7](documents.md#doc-7)); 2026-12-26 the glyphs taken from `bpmn-font`
  get the prefix of the other built-in glyphs, because all are now masks of
  the core's stylesheet ([REL-1](release-and-distribution.md#rel-1))
- Enforced by: architecture rules AD and AI ([ARC-2](#arc-2)); the brand of
  `DerivedIdentifier`

**Context.** The editor derives identifiers from text a host or a story
document chooses: the CSS class of an icon from its icon name, the replace
entry id from the icon category and the icon name, the id of an activity's
arrowhead marker from its color, and the name of a conflict the text merge
reports from the keys down to a field or from an element id. diagram-js keys menu entries and finds
markers by these identifiers, and the icon stylesheet keeps one rule per
class. Each derivation folded the text to make it fit where it goes:
lowercase, every special character to `_`. A fold makes different texts
meet, and where two meet, one element or entry shows the other's artwork or
color, or disappears. Icon names are case-sensitive data
([ICO-1](icons.md#ico-1)), and both icon names and colors come from story
documents.

**Decision.**

- An identifier derived from text is spelled by `derivedIdentifier(prefix,
parts)` in `shared/domain/derivedIdentifier.ts`. In each part a letter or
  digit stands for itself and every other character for `_`, its code point
  in hexadecimal and `_`; `-` joins the prefix and the parts. `_` begins
  every escape and nothing else, and no spelled part holds `-`, so for a
  fixed prefix and number of parts two different texts never give one
  identifier, and the result holds only characters a CSS class, an HTML or
  SVG id and a `marker#<id>` selector accept.
- A name the core hands a host for a field of a story document is the JSON
  Pointer ([RFC 6901](https://www.rfc-editor.org/rfc/rfc6901)) to it,
  spelled by `jsonPointer(segments)` in the same module: `/` before each
  segment, and in a segment `~` as `~0` and `/` as `~1`, so two different
  lists of keys never give one pointer. A name that stands in the same list
  beside such pointers, such as an element id, is spelled by
  `nameBesideJsonPointers(name)`: as itself, or behind a `~` when it is
  empty or begins with `/` or `~`, so it never meets a pointer or another
  such name. A host reads a name that begins with `/` as a pointer.
- Each kind of identifier has one domain function that names its prefix and
  its parts, and a type branded with its kind: `iconCssClass` gives an
  `IconCssClass`, `replaceEntryId` a `ReplaceEntryId`, `markerId` a
  `MarkerId`, `elementConflictName` and `fieldConflictName` a
  `MergeConflictName`. The places that take one, such as `IconStyle.cssClassName` and
  `ReplaceOption.actionName`, take its type, so a plain string does not fit.
- The ids inside an icon's artwork are derived per drawing when the
  artwork is drawn inline. The canvas draws it into the page, so its ids
  share one document with every other drawing, every other client and
  diagram-js's own definitions, and a reference resolves to the first
  element with its id. `ArtworkIdScope` in
  `modeler/domain/identifiers/artworkIdScope.ts` decides the value of each
  attribute of one drawing: an `id` becomes an `ArtworkId`, spelled from the
  prefix `egon-artwork`, the renderer, the element and the given id, and
  `href`, `xlink:href`, every `url(#…)` in an attribute or a `style` and
  the ARIA id lists follow it. A reference to an id the artwork does not
  define then resolves to nothing. The renderer applies the decision to
  the sanitized drawing before it joins the page, so the scoping writes
  only ids and local references the sanitizing policy accepts
  ([ICO-2](icons.md#ico-2)). The artwork the icon catalog keeps, `export`
  writes and the icon stylesheet publishes stays as it was given, and a
  palette, context pad or replace menu entry shows it as an image of its
  own, a data URL, whose ids no other document sees. Rule AI lists every
  file that prepares artwork to be drawn inline and holds it to an
  `ArtworkIdScope`.
- Each kind has a prefix of its own where identifiers share a namespace. Only
  icon classes begin with `egon-icon-`; every built-in glyph
  ([REL-1](release-and-distribution.md#rel-1)) has a class that begins with
  `icon-domain-story-`.
- A key that only ever sits in an attribute value and already holds the text
  verbatim behind a fixed prefix, such as the palette's
  `domainStory-actor<name>` and the context pad's `append.actor<name>`, is
  injective as it is and stays so.
- A fold of text, a change of case, a replacement of what a pattern or a
  literal matches with a fixed string, a split joined again (such as
  whitespace to hyphens), or texts joined by a separator that a text may
  hold itself (`${path}.${key}`, `path + "." + key`, `keys.join(".")`; a
  separator is anything without a letter or digit, whitespace included),
  derives no identifier. Where production code folds text, it compares or cleans text whose case or characters do not
  matter there, and rule AD lists each such file with its reason.

**Rejected alternatives.**

- **A readable fold, with collisions accepted:** the collisions are the
  defect; a crafted icon set or story document can choose them.
- **A hash of the text:** injective only with high probability, and it
  makes a class or an id unreadable in the DOM.
- **A list of keys in the host contract instead of a pointer:** the
  collaborative-modeler contract types `conflictingIds` as strings, which
  this package cannot change; a pointer is a standard spelling of such a
  list that every host can split again.
- **`CSS.escape`:** it keeps case and characters, but it is a DOM API the
  domain cannot call, and its output is a selector fragment, not a class
  or an id: `CSS.escape("2fa")` is `\32 fa`.

**Consequences.**

- Two icons whose names differ only in case or in a special character keep
  their own artwork and replace entries, and every color gets its own
  arrowhead.
- An icon name with characters other than letters and digits gives a longer
  class, such as `egon-icon-My_2e_Icon`. The classes and ids are not part of
  the file format ([DOC-1](documents.md#doc-1)) or of the host contract, but
  an icon's class changed from `icon-domain-story-<lowercased name>` to
  `egon-icon-<name>`, and a replace entry id keeps the icon name's case.
- Every drawn artwork refers to its own definitions, whatever ids another
  icon, another element of its icon or another client on the page uses,
  and so does every artwork in the visual export. An id inside drawn
  artwork is longer, and a host that looked one up by the id the artwork
  was given no longer finds it; it was never part of the host contract.
- The text merge's conflict names changed for hosts: a field is named
  `/domainStory/title` instead of `domainStory.title`, and an element whose
  id begins with `/` or `~` gets a `~` before it ([DOC-7](documents.md#doc-7)).
- A separator join that writes text for a person, such as the path in an
  import error, or a syntax, such as an SVG path or a CSS color, is listed
  with its reason in rule AD.
- The fold scan is syntactic, as [ARC-2](#arc-2) accepts: a fold through a
  helper that takes the method by name slips past it, and so does a join by
  a separator held in a constant or appended by a statement of its own. It
  reads an `html` template as markup, not as a join. The brand catches the
  derivations that reach a typed place, and the browser spec of icon names
  that derive alike catches the rest for icons.

## <a id="arc-13"></a>ARC-13 — The core owns the `bendpoints` service and finds a connection's handles by id

- Status: accepted
- History: 2026-12-22 decided, because diagram-js's `Bendpoints` looked up
  the handles of a connection with a query over the handles of all
  connections on every marker change, so selecting every element of a
  long domain story, and clearing that selection, took time quadratic in
  its connections; 2026-12-27 a read-only story shows no handles, because
  there is nothing to pull
- Enforced by: architecture rule AH ([ARC-2](#arc-2)), which also holds
  diagram-js's license notice in the package; the growth spec
  `selectionGrowth.browser.spec.ts` ([ARC-11](#arc-11)); the behaviour
  spec `BendpointHandles.browser.spec.ts`

**Context.** diagram-js's `SelectionVisuals` marks each selected element
through `canvas.addMarker(element, "selected")`. Its `Bendpoints` answers
every marker change on a connection by drawing that connection's handles
and finding their container with
`domQuery('.djs-bendpoints[data-element-id="…"]')` over the overlays
layer. That query walks the containers of every connection marked so far,
so one selection of k connections costs O(k²), and so does clearing it.
Selecting all, pasting many elements and a lasso over many elements all
select this way. The handles stay drawn until their connection is
removed. The selection is diagram-js's code, so rule AG
([ARC-11](#arc-11)) cannot reach it. diagram-js is MIT-licensed, which
GPL-3.0-or-later code may include ([FND-2](foundations.md#fnd-2)).

**Decision.**

- `modeler/infrastructure/bendpoints` loads diagram-js's bendpoints module
  and registers `BendpointHandles` as its `bendpoints` service in its
  place. `plugin.ts` loads that module where it loaded diagram-js's, so
  the listeners keep their order. Only that module imports diagram-js's
  bendpoints module or its `Bendpoints` (rule AH); `BendpointMove`,
  `ConnectionSegmentMove`, `BendpointMovePreview`, `BendpointSnapping` and
  `BendpointUtil` stay diagram-js's.
- `BendpointHandles` keeps diagram-js's interface (`addHandles`,
  `updateHandles`, `getBendpointsContainer`, `getSegmentDragger`) and its
  behaviour: a handle per waypoint, a floating bendpoint, segment draggers
  on aligned segments, the start of a bendpoint or segment move on a
  press, and the pointer events it forwards to `InteractionEvents`.
- It holds each connection's container in a map by element id, which
  `element.updateId` re-keys and `connection.remove` empties.
- It draws none on a read-only story ([EDT-11](editor-features.md#edt-11)).
  Otherwise it draws a connection's handles only where the user can reach them: on
  hover, on a pointer move over the connection, and when the connection
  becomes the first element of the selection. Until then it keeps the
  connection's markers, and the container starts with them. diagram-js
  hides the handles of a multi-selection anyway.
- `element.marker.update` and `element.updateId` complete
  ([ARC-10](#arc-10)), because the service keeps state from them.
  `element.hover`, `element.out` and `element.mousemove` stay stoppable:
  a stopped one only leaves handles undrawn, as with diagram-js's own
  service.

**Rejected alternatives.**

- **An upstream change to diagram-js alone:** the fix belongs there too,
  but the core cannot wait for a release, and an owned service can be
  dropped once one ships.
- **Selecting through classes on the graphics, as the replay does
  ([ARC-11](#arc-11)):** it would have to rebuild diagram-js's hover,
  outline, context pad and bendpoint behaviour around the selection, and
  `canvas.hasMarker(element, "selected")`, which diagram-js and hosts
  read, would no longer report it.
- **A patch of diagram-js's file in `node_modules`:** it would not reach a
  host that installs the package, and it breaks silently on an update.

**Consequences.**

- Selecting every element and clearing that selection take near-linear
  time, and a selection of many connections draws no handles.
- The core carries about 380 lines ported from diagram-js. An update of
  diagram-js that changes `Bendpoints` does not reach the core by itself:
  whoever bumps diagram-js compares the two, and the behaviour spec holds
  what the core relies on.
- A host that reads the `.djs-bendpoints` of a connection that was only
  marked, never hovered, moved over or selected alone, finds none.
- The package ships diagram-js's license notice for the ported code
  ([REL-1](release-and-distribution.md#rel-1)).
