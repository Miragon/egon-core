---
paths:
    - "src/**/service/**/*"
---

# Service layer: use cases and didi services

The import and module-scope bullets bind production files only. The
architecture rules skip `__tests__/`, so a spec imports its test runner, the
shared harness and the code it exercises (ADR ARC-2).

- Do not import `infrastructure`, statically or through a dynamic `import()`;
  reach the outside through ports in `domain/`. Only the three composition
  roots wire adapters: `modeler/service/EgonClient.ts`,
  `iconSet/service/index.ts` and `story/service/importModule.ts`
  (ADR ARC-1, architecture rule E).
- In `modeler/service/`, import no package. The only exception is didi types
  in `EgonClient.ts` (ADR ARC-1, rule D). Every other service layer imports no
  package either (ADR ARC-1, rule Q).
- Import another feature only through its `domain/**` or its `service` barrel
  (ADR ARC-1, rule F).
- Notation policy and pure geometry belong in the domain, not here
  (ADR ARC-3).
- Compose and parse element types in `story/domain`, never by hand here,
  and never compare a whole element type with a string: ask `elementTypeOf`,
  `iconNameOf` or `refersToIcon`, or an element predicate (ADR ARC-9,
  rule O).
- A service may read a feature flag to choose between two domain
  implementations. The flag never enters the domain or `EgonClientConfig`
  (ADR ENG-4).
- Keep mutable state on the didi-instantiated class, never at module scope
  (ADR ARC-5, rule H).
- Start every behaviour change with a failing spec. Wiring and type-only
  changes are exempt (ADR TST-5).
- Specs are unit tier, unless the spec makes the canvas run
  (`canvas.addShape` or `canvas.addConnection`); then it is a
  `*.browser.spec.ts` (ADR TST-2).
- Replace a port with an in-memory fake that has real semantics where one
  exists, otherwise with a test double at the port only. Assert outcomes
  through the public interface, and assert on a call only where the call
  itself is the contract (ADR TST-5).
- Follow the `tdd` skill for the procedure, unless the change is exempt
  (ADR TST-5, ADR ENG-6).
