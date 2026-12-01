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

ADR FND-4 sets the rules for this repository's glossary. Follow them whenever you add or change an entry.

- **One glossary.** This repository is one bounded context (ADR ARC-1). Its glossary is the `GLOSSARY.md` at the repository root. Do not create a `GLOSSARY-MAP.md`.
- **What gets an entry.** The glossary covers the notation, the story level, and the editor and its integration, in words a domain expert or a host integrator would say. diagram-js's own words (shape, business object, element registry) get no entry.
- **Notation terms come from the notation's authors.** A term for something the notation names follows the vocabulary published by the authors of Domain Storytelling.
- **The public API's word names everything else.** For a concept the notation does not name, the term is the word the public API uses, unless that word is ambiguous. Where a notation term differs from a frozen public identifier, the glossary uses the notation term, and the identifier is renamed at the next planned breaking release.
- **Concepts, not classes.** An entry names a concept, and it stays when a class is named after that concept. A name that only a class carries, planned or existing, gets no entry. The glossary lists no identifiers and has no "code alias" line.
- **Code follows the glossary.** Where an identifier disagrees with the glossary, the glossary term wins. The identifier is renamed when a domain-object refactor (ADR ARC-7) touches it, not in a separate sweep (ADR FND-3).
- **Spelling.** Write "work object" (two words, no hyphen), "domain story" (lowercase) and "color".
