---
paths:
    - "src/**/*.browser.spec.ts"
---

# Browser specs: real diagram-js through the shared harness

- Boot through `createTestDiagram()` for public-API specs or
  `createTestModeler()` for command-level specs, both in
  `src/__tests__/helpers/`. Boot `EgonClient.create()` directly only when the
  spec must see exactly what a host gets. Never hand-roll `new Diagram(...)`
  (ADR TST-2).
- Create one harness per `it` and call its `cleanup()` in `afterEach`
  (ADR TST-2).
- Wait on observable state, never on diagram-js timers or a fixed sleep. With
  `createTestDiagram()`, prove "no host event" with `events.none()` or
  `events.flush()`, and reach hidden services with `services.get()` instead of
  a probe module. Pass a module only to replace a port, set an internal
  config value, inject a failure or record every editor session (ADR TST-2).
- Keep the header comment that says why the spec is in this tier
  (ADR TST-2, ADR ENG-5).
- Specs that never touch the canvas, and every domain spec, stay in the unit
  tier (ADR TST-2).
- For a behaviour change, write the spec first and watch it fail for the
  intended reason, one behaviour per red-green cycle (ADR TST-5).
- Assert outcomes through the subject's public interface. Assert on a call
  only where the call itself is the contract, for example event order
  (ADR TST-5).
- Expected values come from a literal, a worked example or the notation, never
  from recomputing them the way the code does (ADR TST-5).
- Run it with `yarn test:browser`; `yarn test` skips this tier (ADR TST-1).
