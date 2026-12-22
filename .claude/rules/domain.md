---
paths:
    - "src/**/domain/**/*"
---

# Domain layer: framework-free model, policy and ports

The import and module-scope bullets bind production files only. The
architecture rules skip `__tests__/`, so a spec imports its test runner, the
shared harness and the code it exercises (ADR ARC-2).

- Import only relative modules and only other domain files: no diagram-js, no
  DOM, no package. Framework access goes through a port defined in `domain/`
  (ADR ARC-1, architecture rule C).
- Own invariants and return decisions, the changes a command should make.
  Never mutate an element or a business object (ADR ARC-7).
- Take domain snapshots as input, not framework-shaped objects. Use a class
  only where an invariant needs an owner (ADR ARC-7).
- Never read or accept a feature flag: an implementation has one behaviour,
  and its caller chooses between two (ADR ENG-4).
- Keep module scope to pure functions and frozen configuration (ADR ARC-5,
  rule H).
- Type nothing as `any`: use a domain type, or `unknown` with a narrowing
  guard (ADR ARC-9, rule N).
- Outside `elementTypes.ts` and `elementPredicates.ts`, ask `elementTypeOf`
  what an element type is; never compare a whole element type with a
  string, since actors and work objects carry a suffix, and an imported
  element of any element type may (ADR ARC-9, rule O).
- A pass over a story document is at most O(n log n) and never recursive;
  give it a growth case (ADR ARC-11, rule Z).
- A new kind of identifier derived from text gets one function that calls
  `derivedIdentifier` with a prefix of its own, or `jsonPointer` for a
  path into a story document, and returns its branded type; only
  `derivedIdentifier.ts` asserts that type. Never join texts with a
  separator they may hold, such as keys with `.` (ADR ARC-12, rule AD).
- In `story/domain`, ask `resolveElementReferences` from
  `elementReferences.ts` whether an element record's `parent`, `source` or
  `target` resolves; never decide it from the fields yourself
  (ADR DOC-2, DOC-7, rule Y).
- Start every behaviour change with a failing spec, and a bug fix with its
  regression test (ADR TST-5).
- Specs are unit tier and use no test doubles. Expected values come from a
  literal, a worked example or the notation, never from recomputing them the
  way the code does (ADR TST-5).
- Mutation gate per file: a new file scores 100%, an existing file stays at or
  above its floor in `mutation-baseline.json`. Simplify the code to remove an
  equivalent mutant before annotating one line with
  `// Stryker disable next-line <Mutator>: <reason>` (ADR TST-4).
- Follow the `tdd` skill for the procedure (ADR ENG-6).
