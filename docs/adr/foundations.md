# Foundations

What egon-core is, which license it uses, how it relates to upstream egon.io,
and where its language is defined.

## <a id="fnd-1"></a>FND-1 — Extract a standalone, host-independent modeling core

- Status: accepted
- History: 2026-07-20 decided (ADR 0002); 2026-07-22 public surface narrowed
  to `EgonClient` (ADR 0010, see [API-1](public-api.md#api-1))

**Context.** [egon.io](https://github.com/WPS/egon.io) is a complete Domain
Storytelling editor: an Angular application with its diagram-js modeling code
woven in. We want to embed Domain Storytelling modeling in our own products
(a VS Code webview today, the WPS web app as the end goal). That is not
practical while the modeling core exists only inside someone else's editor.

**Decision.** Extract the modeling core into this standalone library. The core
owns the canvas, the story model, and the notation's domain logic. Everything
that belongs to an editor application stays out: Angular UI, persistence,
dialogs, notifications, file downloads, and playback scheduling. Hosts embed
the core through `EgonClient` (API-1) and supply those concerns themselves.

**Consequences.**

- Domain Storytelling modeling is embeddable in any ESM-capable browser app.
- The core must stay framework- and host-agnostic. It has no Angular and makes
  no assumptions about where documents are stored or how users are prompted.
  The layout rules ([ARC-1](architecture.md#arc-1),
  [ARC-2](architecture.md#arc-2))
  exist to keep it that way.
- Where a feature needs UI, the core exposes a host-neutral primitive (replay,
  label renames, visual export) or a replaceable default (the color picker,
  [EDT-2](editor-features.md#edt-2)).

## <a id="fnd-2"></a>FND-2 — License under GPL-3.0-or-later

- Status: accepted
- History: 2026-07-20 decided (ADR 0003)

**Context.** egon-core is a derivative work of egon.io, which is licensed under
GPL-3.0. A derivative needs a GPL-compatible license, and we cannot relicense
code we did not write.

**Decision.** The package is licensed `GPL-3.0-or-later` (`LICENSE`,
`package.json`).

**Consequences.**

- This is legally sound with respect to the upstream project.
- Copyleft applies to hosts: applications that embed egon-core and are
  distributed must be GPL-compatible. This limits adoption in proprietary
  products. It is a known and accepted trade-off, not an oversight.
- Code merged or ported into egon-core, and dependencies it ships, must be
  GPL-3.0-compatible. Bundled third-party code ships its license notice
  ([REL-1](release-and-distribution.md#rel-1)).

## <a id="fnd-3"></a>FND-3 — Own the code and its names; stay compatible with egon.io through files and the public API

- Status: accepted
- History: 2026-07-20 decided as part of the extraction (ADR 0002); naming and
  porting conventions added with ADRs 0008, 0011, 0012 and 0015; 2026-12-01
  sync rounds, the upstream-to-local path mapping in `SYNC.md`, the rule to
  match upstream names and the preference for upstream's approach and
  dependency versions dropped, because upstream had changed no mapped path
  since the last baseline, 30 fixes existed only here, and a naming rule tied
  to upstream contradicts one domain language; 2026-12-11 the parser spec
  that enforces file compatibility is `egnParser.spec.ts`, because the
  parser moved into the domain ([DOC-1](documents.md#doc-1))
- Enforced by: `FormatCompatibilityMatrix.browser.spec.ts`,
  `egnParser.spec.ts` and `RenderFreeRoundTrip.browser.spec.ts` for
  file compatibility ([DOC-1](documents.md#doc-1)). Nothing enforces the rest.

**Context.** The extraction is a fork, not a dependency. The restructuring
([ARC-1](architecture.md#arc-1)) ruled out a mechanical merge, so upstream
fixes were ported by hand in sync rounds against a recorded baseline, and
arbitrary names were kept equal to upstream's so that the diffs stayed
readable. Measured on 2026-12-01:

- Since the baseline of 2026-07-23, upstream `main` has 5 commits. None of
  them touches a path that was mapped to this repository.
- The only completed sync round is the initial one after the extraction.
- 30 fixes exist here and not upstream.

Two further forces: the rich domain model ([ARC-7](architecture.md#arc-7))
moves logic out of the files that still have upstream's shape, so a
line-for-line comparison loses its value, and a rule that ties names to
upstream contradicts naming the code in one shared domain language.

Users depend on their files, which must open in both editors. Hosts depend on
the public API. Neither depends on matching source.

**Decision.**

- **We own the code and every name in it.** Identifiers follow the project's
  own domain language, also in files that came from upstream. The root
  `GLOSSARY.md` records that language ([FND-4](#fnd-4)). Existing identifiers
  are renamed when a domain-object refactor ([ARC-7](architecture.md#arc-7))
  touches them, not in a separate sweep.
- **Notation terms follow the vocabulary published by the authors of Domain
  Storytelling**, not upstream's identifiers.
- **There are no sync rounds.** There is no synced-through baseline, no
  upstream-to-local path mapping, and no round process. `SYNC.md` is deleted,
  and git history is its archive (`git show ec9061e:SYNC.md`).
- **File compatibility is a hard promise.** egon-core reads every supported
  egon.io file version and writes files that egon.io can open
  ([DOC-1](documents.md#doc-1)). The promise is about user data, not about
  source code.
- **Hosts integrate through the public API and the file format.** Using the
  core in the WPS web app remains the goal ([FND-1](#fnd-1)). Upstream
  adoption is welcome, but it is not a design constraint: a host, egon.io
  included, embeds the core through `EgonClient`
  ([API-1](public-api.md#api-1)) and exchanges files. It does not need
  matching source.
- **Code can still be ported from upstream, case by case.** It must be
  GPL-compatible ([FND-2](#fnd-2)). Module-level state in ported code becomes
  an injected per-instance service, never a module global
  ([ARC-5](architecture.md#arc-5)).

**Rejected alternatives.**

- **Keep the sync rounds:** every module move had to update the mapping and
  every rename had to respect upstream's names, while upstream changed no
  mapped path. The fixes ran the other way.
- **Keep `SYNC.md` as a frozen record:** a file that nobody updates goes
  stale with the first rename, and it reads as an instruction to resume the
  rounds. Git history keeps the same text unchanged, and the file-format
  facts it carried now live in [DOC-1](documents.md#doc-1) and
  [DOC-2](documents.md#doc-2).
- **Keep upstream names only in the formerly mapped files:** this leaves two
  naming rules in one code base, split along a mapping that no longer exists.
  ARC-7 moves logic out of exactly those files, so nobody could tell which
  rule applies to the moved code.
- **Rename every identifier in one sweep:** the domain-object refactors
  ([ARC-7](architecture.md#arc-7)) replace or move the code that carries the
  old names, so a sweep would rename code that is about to be rewritten, in a
  diff too large for a small PR ([ENG-4](engineering-practices.md#eng-4)).

**Consequences.**

- Renames and module moves carry no sync cost.
- An upstream fix no longer arrives by process. Somebody has to notice it and
  port it as an ordinary bug fix, so a bug that both code bases share can stay
  here longer.
- The record of the 30 local fixes lives in git history and in the specs that
  lock them. No document lists them, so offering them upstream means
  collecting them from history.
- File compatibility is guarded by specs, not by shared source, and no test
  runs egon.io's own importer on a file written here
  ([DOC-1](documents.md#doc-1)). A new upstream file version is noticed only
  when someone adds its fixture.
- Identifiers taken from upstream stay until a refactor touches them, so for
  a while the code and the domain language disagree.
- The source grows apart from egon.io's. Adopting the core upstream therefore
  means embedding the package, not merging source.

## <a id="fnd-4"></a>FND-4 — One glossary is the project's language; code and prose follow it

- Status: accepted
- History: 2026-12-01 decided; 2026-12-21 the element type enum is renamed
  `ElementType`, with the members `ANNOTATION_LINK`, `WORK_OBJECT` and
  `ANNOTATION`; rule AA locks the spellings a rename retires, because review
  alone let renamed spellings come back through copied code; 2026-12-21 the
  public identifiers that waited for a breaking release follow the glossary
  ([API-1](public-api.md#api-1)), and rule AA retires their old spellings;
  2026-12-27 the user-visible strings, the documentation and the remaining
  comments and spec titles follow the glossary, and the `dst.` event prefix
  stays, because extension modules listen for these names
- Enforced by: rule AA in `src/architecture.spec.ts` (retired names stay
  retired) holds every spelling a rename retired out of `src` (specs
  included), `demo`, `scripts`, `README.md` and `docs/Client.md`, and names
  its replacement. It skips `docs/adr`, whose history quotes old names,
  `CHANGELOG.md`, `GLOSSARY.md` and story document fixtures, whose type
  strings the file format keeps ([DOC-1](documents.md#doc-1)). Any other
  avoided word is caught in review. Rule K scans `GLOSSARY.md` only for issue
  and PR references ([ENG-5](engineering-practices.md#eng-5)).

**Context.** Before the glossary, the project had no written vocabulary. The
code had several words for one concept and one word for several concepts.
Found in `src` on 2026-12-01:

- Work object is written at least five ways: `workObject`, `workobject`,
  `WORKOBJECT` (the enum member, since renamed `WORK_OBJECT`), "work-object"
  and "work object".
- `type` holds three things: the full type string of an element, which for an
  actor or a work object ends in the icon name (`domainStory:actorPerson`);
  the prefix of that string (`ElementType.ACTOR`); and, in `actorType` and
  `workObjectType`, the icon name alone.
- Two predicates are named `isConnection`. The one from diagram-js tests for
  waypoints, so it is true for every line. The one in
  `story/domain/elementPredicates.ts` is true only for the dashed line of an
  annotation and false for an activity.
- "Step" means one activity that starts at an actor ("story step" in the
  former `activityNumbering.ts`) and also one stop of a replay (`ReplayStep`), which
  shows every activity that shares a number.
- One store of icon artwork is `catalog` in the public `IconConfiguration`,
  `customIcons` in the service that holds it, and "pool" in that service's
  comments.

Two further forces: domain objects that own invariants
([ARC-7](architecture.md#arc-7)) are named after concepts, so each concept
needs exactly one name, and since [FND-3](#fnd-3) every name is ours to
choose.

**Decision.** `GLOSSARY.md` at the repository root defines the project's
terms. Code, tests, documentation, issues and pull requests use its terms. A
word that an entry lists under _Avoid_ is not used for that entry's concept.
It stays free for any other meaning, such as "shape" for a diagram-js shape or
"open" and "save" for what a host does, and as part of another term. The terms
live in the glossary, not in this decision. `AGENTS.md` imports the file, so
every agent session loads it.

These rules govern the glossary:

- **Scope.** It has three clusters: the notation, the story level, and the
  editor and its integration. An entry is a word that a domain expert or a
  host integrator would say. diagram-js's own words (shape, business object,
  element registry) get no entry.
- **Notation terms follow the vocabulary published by the authors of Domain
  Storytelling** ([FND-3](#fnd-3)).
- **The public API's word names everything else.** For a concept the notation
  does not name, the word of the public API ([API-1](public-api.md#api-1)) is
  the term, unless that word is ambiguous. Where a notation term differs from
  a frozen public identifier, the glossary uses the notation term, and the
  identifier is renamed at the next planned breaking release.
- **Concepts, not classes.** An entry names a concept, and it stays when a
  class is named after that concept. A name that only a class carries,
  planned or existing, gets no entry.
- **Code follows the glossary.** An identifier that disagrees with it is
  renamed when a domain-object refactor touches it, not in a sweep
  ([FND-3](#fnd-3)). The glossary lists no identifiers and has no "code
  alias" line.
- **One file.** There is one root `GLOSSARY.md` and no `GLOSSARY-MAP.md`,
  because the repository is one bounded context
  ([ARC-1](architecture.md#arc-1)).
- **Spelling in prose.** Write "work object" (two words, no hyphen), "domain
  story" (lowercase) and "color".

**Rejected alternatives.**

- **Keep the code's current words as the glossary:** this would record the
  ambiguity, not remove it. "Step" and `type` would each be an entry with
  several meanings.
- **List code identifiers as aliases in the glossary:** the glossary would
  become a map of today's code and go stale with every rename. The one reason
  for aliases was keeping names equal to upstream's, and FND-3 removed it.
- **One glossary per feature folder:** the features are modules of one
  bounded context ([ARC-1](architecture.md#arc-1)). Separate glossaries would
  let one word mean different things in two folders.
- **Put the glossary under `docs/`:** the skill that maintains it and the
  import in `AGENTS.md` expect it at the root. A root file is also what a new
  contributor finds first.

**Consequences.**

- Each concept has one name, and a contributor, a reviewer or an agent looks
  it up in one file.
- For a while the code and the glossary disagree. An identifier changes only
  when a refactor reaches it, and until then a reader has to translate. Of
  the examples in the context, "pool" is still in some specs, and `Dictionary`
  and the names built on it still stand for icon maps and the icon catalog;
  they wait for the refactor of the icon set's service.
- The three user-visible strings that departed from the glossary read "Change
  icon", "Remove group, keep members" and "Parallel activities:". The two
  entry titles are also the keys diagram-js's `translate` service gets, so a
  host module that replaces that service renames its keys with them.
- **The `dst.` prefix stays** on the event names of the core
  ([ARC-10](architecture.md#arc-10)), although the glossary calls the format
  EGN. The prefix is a namespace that keeps these names apart from
  diagram-js's and names no format. `docs/Client.md` documents
  `dst.session.live` and the whole `dst.*` family for extension modules. They
  listen by string, so after a rename their listener would silently never run
  again, and firing both names would keep the old one public
  ([API-1](public-api.md#api-1)). The gain would be a spelling. The file key
  `dst` and the `<DST>` marker of an SVG export stay with the file format
  ([DOC-1](documents.md#doc-1), [DOC-3](documents.md#doc-3)).
- A public identifier that differs from the glossary waits for a breaking
  release ([API-1](public-api.md#api-1)). The release after 0.5.0 renamed
  the ones known then: `ReplayState.sequenceNumber`, `label` and
  `originalLabel` on `LabelEntry` and `LabelRename`, the `starterIcons`
  export of `egon-core/icons` ([ICO-5](icons.md#ico-5)) and the
  `EgonClientConfig.initialIconSet` option. Starter icons was a deliberate
  exception: the term departed from the public API's word although the
  notation does not name the concept, and the public API now follows it.
- The keys of the EGN file are never renamed to match the glossary. File
  compatibility is a hard promise ([FND-3](#fnd-3)), and the public
  `DomainStoryDocument` type has exactly the shape of the file
  ([DOC-1](documents.md#doc-1)). `businessObjects` therefore stays, although
  the glossary says element record, and there the code and the glossary
  disagree for good.
- `README.md`, `docs/Client.md` and this log follow the glossary. A `History`
  entry, a quoted old name, the list of the former ADR titles and a dated
  review keep the words of their time, and so do the build scripts and CI,
  where "consumer" names the project that installs the packed package.
- The glossary is loaded into every agent session, so each entry costs
  context on every task ([ENG-6](engineering-practices.md#eng-6)). The scope
  rule limits that cost.
- A spelling that a rename retired fails rule AA wherever it comes back. Any
  other avoided word in a new identifier or a new paragraph is caught in
  review or not at all. Rule AA's list only grows, and only by spellings a
  rename has already removed, so it never stands in for the rename itself.
