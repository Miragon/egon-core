# Foundations

What egon-core is, which license it uses, and how it relates to upstream
egon.io.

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
- Copyleft applies to consumers: applications that embed egon-core and are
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
  to upstream contradicts one domain language
- Enforced by: `FormatCompatibilityMatrix.browser.spec.ts`,
  `ExportFileParser.spec.ts` and `RenderFreeRoundTrip.browser.spec.ts` for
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
  own domain language, also in files that came from upstream. A root
  `GLOSSARY.md` will record that language; the file is not in the repository
  yet. Existing identifiers are renamed when a domain-object refactor
  ([ARC-7](architecture.md#arc-7)) touches them, not in a separate sweep.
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
