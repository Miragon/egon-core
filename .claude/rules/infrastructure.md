---
paths:
    - "src/**/infrastructure/**/*"
---

# Infrastructure layer: diagram-js, DOM and SVG adapters

The import and module-scope bullets bind production files only. The
architecture rules skip `__tests__/`, so a spec imports its test runner, the
shared harness and the code it exercises (ADR ARC-2).

- Translate, do not decide: notation policy and pure geometry belong in the
  domain (ADR ARC-3).
- Add no import of `story/domain/elementPredicates`; its allowlist only
  shrinks. A new adapter gets a domain-facing decision API instead
  (ADR ARC-3, architecture rule J).
- Apply domain decisions in a command handler or command interceptor, so undo
  stays with the diagram-js command stack. Build the snapshots a decision
  needs per command, not per render (ADR ARC-7).
- Drawing is a read: no file under `renderer/` mutates an element, its
  business object or a service that records state. Model writes belong to
  commands, import repair or the export projection (ADR ARC-4, rule I).
- Keep mutable state on didi-instantiated classes, never at module scope
  (ADR ARC-5, rule H). Look elements up under `canvas.getContainer()`, never
  on the global document (ADR ARC-9, rule P).
- Compose and parse element types in `story/domain`, never by hand here,
  test an element with `story/domain/elementPredicates`, not `is()`, and
  never compare a whole element type with a string (ADR ARC-9, rule O).
- Register on the diagram-js event bus only through `listen()`,
  `listenOnce()` or `QuietCommandInterceptor` from
  `shared/infrastructure/eventBusListeners`; a listener's return value never
  reaches the bus. Stop or cancel an event with `event.stopPropagation()` or
  `event.preventDefault()` (ADR ARC-10, rule X).
- Events the core relies on complete (ADR ARC-10): a stop of one is
  ignored and reported. Never design a listener that needs to stop one;
  listen to a completing event, such as a cleanup, for what must run however
  a gesture ends.
- Fire through `fireBusEvent()` from `shared/infrastructure/eventBusListeners`
  or through `fireEditorEvent()`, and ask a question through `askBusEvent()`,
  never with a raw `eventBus.fire` or `createEvent`. A new event name goes into `shared/infrastructure/busEvents.ts`
  by ADR ARC-10's criterion, completing or stoppable, before it compiles.
  Create, clear and destroy a diagram only in `EditorSessionOwner`
  (ADR ARC-10, rule AB).
- Assemble the session owner, the modeler port, the icon port and the color
  picker only in `EditorEngine`. State that holds for a client in every
  editor session belongs there (ADR ARC-6).
- Listen on the page (the document, the window, their body or root
  element, a media query list, the visual viewport and the like), under
  whatever name, only through
  `listenOnPage()` from `shared/infrastructure/pageListeners`, or with the
  `signal` of an owner the session's teardown releases, never until an
  interaction's end event. Observe only through `observeSize()` or
  `observeMutations()` there, with such a signal or `untilDestroyed()`.
  Use no `setInterval` and no timer that schedules itself again
  (ADR ARC-6, rule AE).
- Give every element of an `html` template an interpolation, a fixed text
  included (`<h3>${"Edit Activity"}</h3>`): the template tag keeps an element
  without one, and through it the first client that drew it
  (ADR ARC-6, rule AJ).
- Import another feature only through its `domain/**` or its `service` barrel
  (ADR ARC-1, rule F).
- Derive a CSS class, a DOM or SVG id or a menu entry id from an icon name,
  a color or other text only through its domain function, which spells it
  with `derivedIdentifier`; never lowercase or fold the text yourself
  (ADR ARC-12, rule AD).
- Recurse only with a bound listed in `BOUNDED_RECURSION` (ADR ARC-11,
  rule Z). A pass that runs once per import, draw, export or cut is at most
  O(n log n) and gets a growth case.
- Present a state over many elements, as the replay does, by writing classes
  onto their graphics. Change diagram-js's markers (`canvas.addMarker` and its
  siblings) only for one element per user action, in a file listed in
  `ONE_ELEMENT_MARKERS` (ADR ARC-11, rule AG).
- Show an icon's artwork as an image of its own, such as the icon
  stylesheet's data URL. A file that draws it inline calls
  `prepareForRendering`, is listed in `INLINE_ARTWORK` and runs every
  attribute of each drawing through an `ArtworkIdScope`, so its ids reach
  no other drawing (ADR ARC-12, rule AI).
- Start every behaviour change with a failing spec. Wiring, type-only changes
  and presentation with no independent expected value are exempt
  (ADR TST-5).
- Behaviour that makes `canvas.addShape` or `canvas.addConnection` run gets a
  `*.browser.spec.ts` against real diagram-js. Do not mock diagram-js to keep
  such a spec in the unit tier. Code that never touches the canvas stays in
  the unit tier (ADR TST-2, ADR TST-5).
- `yarn test` skips browser specs, so run `yarn test:browser` after a change
  here (ADR TST-1).
- Follow the `tdd` skill for the procedure, unless the change is exempt
  (ADR TST-5, ADR ENG-6).
