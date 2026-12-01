# Third-party skills

Some skills in this directory are copies of skills from other repositories.
They are vendored at a pinned commit and are not installed as a plugin
(ADR ENG-6). This file is the record of where each copy comes from and how it
differs from its source.

## mattpocock/skills

- Source: <https://github.com/mattpocock/skills>
- Commit: `fe3b143d813e0d9f0b22531e4e4c5f239745d643`
- Vendored: 2026-12-01
- License: MIT, Copyright (c) 2026 Matt Pocock. The upstream `LICENSE` is
  copied verbatim to [`LICENSE.mattpocock-skills`](LICENSE.mattpocock-skills).
- Attribution: none of the vendored directories carries a credit requirement
  of its own (no `CREDITS.md`, no credits metadata). The license copy is the
  only notice to keep.

| Skill                           | Upstream path                                      | Local edits  |
| ------------------------------- | -------------------------------------------------- | ------------ |
| `grilling`                      | `skills/productivity/grilling`                     | none         |
| `grill-with-docs`               | `skills/engineering/grill-with-docs`               | none         |
| `codebase-design`               | `skills/engineering/codebase-design`               | none         |
| `improve-codebase-architecture` | `skills/engineering/improve-codebase-architecture` | none         |
| `domain-modeling`               | `skills/engineering/domain-modeling`               | listed below |

Each skill is linked from `.claude/skills/<name>` with a relative symlink of
its own.

### Local edits to `domain-modeling`

Upstream prescribes one numbered ADR file per decision and replaces a changed
decision with a new file. This repository keeps decisions in topic files with
stable IDs and edits them in place (`docs/adr/README.md`), and records them
with its own `adr` skill. The edits remove the upstream ADR procedure and add
the rules for this repository's glossary (ADR FND-4).

1. `ADR-FORMAT.md` is deleted.
2. `SKILL.md`, frontmatter `description`: the trigger "or recording or editing
   an ADR" is removed. The sentence now reads "Use when discussing codebase
   terminology, or writing or editing a GLOSSARY.md."
3. `SKILL.md`, section "File structure": in the single-context diagram, the two
   numbered example files under `docs/adr/` are removed and the `adr/` line
   carries the note "← topic files, one per area".
4. `SKILL.md`, section "Offer ADRs sparingly": replaced by the section "Record
   decisions with the `adr` skill". The new section points to the `adr` skill
   and `docs/adr/README.md`, forbids numbered ADR files, and leaves it to them
   whether a decision needs a record. The upstream bar (offer an ADR only when
   a decision is hard to reverse, surprising without context, and the result
   of a real trade-off) is removed, because `docs/adr/README.md` records a
   decision when any one of its criteria holds. The link to `ADR-FORMAT.md` is
   gone with it.
5. `SKILL.md`, new last section "In this repository". It opens with two
   sentences: the first names ADR FND-4 as the source of the rules, and the
   second says to follow them whenever an entry is added or changed. Seven
   rules follow:
    - One glossary: a single `GLOSSARY.md` at the repository root and no
      `GLOSSARY-MAP.md`, because the repository is one bounded context
      (ADR ARC-1).
    - What gets an entry: the notation, the story level, and the editor and
      its integration, in words a domain expert or a host integrator would
      say. diagram-js's own words get no entry.
    - Notation terms follow the vocabulary published by the authors of Domain
      Storytelling.
    - For a concept the notation does not name, the public API's word is the
      term, unless that word is ambiguous. Where a notation term differs from
      a frozen public identifier, the glossary uses the notation term, and the
      identifier is renamed at the next planned breaking release.
    - An entry names a concept, not a class. The glossary lists no identifiers
      and has no "code alias" line.
    - Where an identifier disagrees with the glossary, the glossary term wins.
      The identifier is renamed when a domain-object refactor (ADR ARC-7)
      touches it, not in a separate sweep (ADR FND-3).
    - Spelling: "work object", "domain story" and "color".

`GLOSSARY-FORMAT.md` and the `agents/` directory are unedited.

### Everything else stays byte-for-byte

Apart from the edits listed above, every vendored file is identical to its
upstream file at the pinned commit. `diff -r` between an upstream skill
directory and its copy must report nothing for the four unedited skills, and
only the listed edits for `domain-modeling`.

- Do not reformat, reword, or fix a vendored file in place. The five
  directories and the license copy are listed in `.prettierignore` for that
  reason.
- A change that this repository needs is either proposed upstream or added to
  the list of local edits above, in the same PR as the change.

### Re-syncing

1. Check out the upstream repository at the new commit.
2. For each skill in the table, delete the local directory and copy the
   upstream directory in its place (`cp -R`), so files that upstream removed do
   not stay behind.
3. Re-apply the listed edits to `domain-modeling`. If upstream changed a
   passage that an edit touches, adapt the edit and update the list.
4. Check the references between skills. A skill that another one calls through
   the Skill tool must be vendored here or be one of this repository's own
   skills, and relative links to sibling files must resolve.
5. Check each copied directory for a `CREDITS.md` or credits metadata and carry
   it over. Replace the license copy if the upstream `LICENSE` changed.
6. Run `diff -r` for each skill against its upstream directory and confirm the
   result matches this file.
7. Run `yarn test src/architecture.spec.ts`. The documentation scan of
   ADR ENG-5 also reads the vendored Markdown files, so upstream text that
   cites an issue or pull request needs a listed edit.
8. Update the commit, the date, and the table in this file.
