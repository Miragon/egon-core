---
name: domain-modeling
description: Build and sharpen a project's domain model. Use when discussing codebase terminology, or writing or editing a GLOSSARY.md.
---

# Domain Modeling

Actively build and sharpen the project's domain model as you design. This is the *active* discipline: challenging terms, inventing edge-case scenarios, and writing the glossary and decisions down the moment they crystallise. (Merely *reading* `GLOSSARY.md` for vocabulary is not this skill: that's a one-line habit any skill can do. This skill is for when you're changing the model, not just consuming it.)

## File structure

Most repos have a single context:

```
/
├── GLOSSARY.md
├── docs/
│   └── adr/                          ← topic files, one per area
└── src/
```

If a `GLOSSARY-MAP.md` exists at the root, the repo has multiple contexts. The map points to where each one lives:

```
/
├── GLOSSARY-MAP.md
├── docs/
│   └── adr/                          ← system-wide decisions
├── src/
│   ├── ordering/
│   │   ├── GLOSSARY.md
│   │   └── docs/adr/                 ← context-specific decisions
│   └── billing/
│       ├── GLOSSARY.md
│       └── docs/adr/
```

Create files lazily: only when you have something to write. If no `GLOSSARY.md` exists, create one when the first term is resolved. If no `docs/adr/` exists, create it when the first ADR is needed.

## During the session

### Challenge against the glossary

When the user uses a term that conflicts with the existing language in `GLOSSARY.md`, call it out immediately. "Your glossary defines 'cancellation' as X, but you seem to mean Y. Which is it?"

### Sharpen fuzzy language

When the user uses vague or overloaded terms, propose a precise canonical term. "You're saying 'account': do you mean the Customer or the User? Those are different things."

### Discuss concrete scenarios

When domain relationships are being discussed, stress-test them with specific scenarios. Invent scenarios that probe edge cases and force the user to be precise about the boundaries between concepts.

### Cross-reference with code

When the user states how something works, check whether the code agrees. If you find a contradiction, surface it: "Your code cancels entire Orders, but you just said partial cancellation is possible. Which is right?"

### Update GLOSSARY.md inline

When a term is resolved, update `GLOSSARY.md` right there. Don't batch these up: capture them as they happen. Use the format in [GLOSSARY-FORMAT.md](./GLOSSARY-FORMAT.md).

`GLOSSARY.md` should be totally devoid of implementation details. Do not treat `GLOSSARY.md` as a spec, a scratch pad, or a repository for implementation decisions. It is a glossary and nothing else.

### Record decisions with the `adr` skill

When a decision crystallises and meets the bar in `docs/adr/README.md` ("Record only decisions someone might re-litigate"), record it with this repository's `adr` skill. That skill follows `docs/adr/README.md`: topic files, stable IDs such as `ARC-7`, and edits in place. Do not create numbered ADR files.

The `adr` skill and `docs/adr/README.md` decide whether a decision needs a record. Do not apply a narrower bar here.

## In this repository

- **Upstream names stay.** The published Domain Storytelling terms of the notation and the names in upstream-mapped files (see `SYNC.md`) are kept. Where the glossary prefers another word for a concept whose code name comes from upstream egon.io, record the upstream name on a `_Code alias_:` line under the term instead of listing it under `_Avoid_`. Renaming mapped code raises the cost of every sync round (ADR FND-3).
  - The line is the one exception to "devoid of implementation details" above and to the `_Avoid_` rule in [GLOSSARY-FORMAT.md](./GLOSSARY-FORMAT.md). Nothing else about the code goes into the glossary.
  - It is the last line of the entry, after `_Avoid_` when the term has both. Write each upstream identifier exactly as the mapped code spells it, in backticks, separated by commas.
  - A code alias is not a word to avoid. It is expected in upstream-mapped code and in sync diffs, so do not challenge it there. Prose and conversation use the glossary term. Naming in code follows ADR FND-3.

  ```md
  **{Term}**:
  {A one or two sentence description of the term}
  _Avoid_: {other words for the concept}
  _Code alias_: `{upstreamIdentifier}`, `{AnotherUpstreamIdentifier}`
  ```
- **One glossary.** This repository is one bounded context (ADR ARC-1). Its glossary is a single `GLOSSARY.md` at the repository root, created when the first term is resolved. Do not create a `GLOSSARY-MAP.md`.
