# Shared test fixtures

Shared fixtures for domain-story import compatibility and cross-tier rendering
regressions. On-disk story fixtures are loaded via
`src/__tests__/helpers/importFixture.ts`, which imports them as JSON modules,
or as raw text for the files egon.io wrote, so they work in node, jsdom, and
browser mode alike.

## Upstream fixtures

Real Egon.io export files, kept verbatim so the specs assert against exactly what
Egon.io writes.

- **Source:** [`wps/egon.io`](https://github.com/wps/egon.io) at commit `6b5dd60`,
  `src/app/tools/import/services/test-files/`.
- **License:** GPL-3.0 — identical to this repository, so redistribution here is
  compatible.

| File                                 | Shape                          | `domain`/`dst` payload                  |
| ------------------------------------ | ------------------------------ | --------------------------------------- |
| `dst_export_version_1_0_0` … `1_5_0` | legacy `{ domain, dst }`       | JSON **strings** (the crash this fixes) |
| `dst_export_version_2_2_0`           | legacy `{ domain, dst }`       | JSON objects                            |
| `egn_export_version_4_0_0`           | new `{ iconSet, domainStory }` | —                                       |

## Fixtures drawn in egon.io

Story documents drawn and exported in the egon.io app itself, each for
something the upstream fixtures lack. Every byte is what egon.io's export
buttons downloaded; nothing was edited afterwards. Like the upstream
fixtures they are GPL-3.0 output of a GPL-3.0 program.
`FormatCompatibilityMatrix.browser.spec.ts` imports each one and expects it
back from the export as egon.io wrote it, apart from the repairs ADR DOC-1
names. Icon artwork comes back drawing the same elements with the same
attribute values; the sanitizer may reorder attributes, collapse whitespace
and re-encode SVG artwork (ADR ICO-2), so SVG artwork is not compared byte
for byte. The uploaded PNG is.

| File                                           | What it covers                                                                                                                                                                                |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `egonio_annotations_and_nested_groups.egn`     | Two annotations and their annotation links, one from a work object and one from a group; the group "Accounting" inside the group "Head office"; a scope with only granularity (`kite-level`) and point in time. |
| `egonio_parallel_activities_without_scope.egn` | Parallel activities: two numbered activities share sequence number 1, one with `multipleNumberAllowed: true`; an unnumbered activity; no `scope` field and egon.io's placeholder title.       |
| `egonio_uploaded_icons.egn`                    | An uploaded SVG icon (`robot-custom`, an actor) and an uploaded PNG icon (`stamp-custom`, a work object), both as base64 data URLs; the empty scope `{}` egon.io writes once the title is edited. |
| `egonio_uploaded_icons.egn.svg`                | egon.io's SVG export of the same story, with the story document embedded between its `<DST>` markers.                                                                                        |

**Provenance.**

- **egon.io commit:** `b85a6affa685d4f5b511c6ca389d223320449cfa` of
  `WPS/egon.io` (main, 2026-12-04), which the app reports as version
  `4.0.0-dev` and writes into `domainStory.version`.
- **Build:** not built here. egon.io's CI deploys every push to main as a
  development build to the `app-latest-build` folder of the public
  `WPS/egon.io-website` repository. The files come from its commit
  `0b3fa006e715a3c4c5977c8dd3095889d444d3db` (2026-12-04, three minutes
  after the egon.io commit). All 130 application sources embedded in that
  build's `main.js.map` are byte-identical to the egon.io commit.
- **How:** on 2026-12-10 that folder was served from localhost and driven
  in headless Chromium through Playwright 1.65.1, with a fresh browser
  profile per story. Every step went through egon.io's own interface:
  palette and context pad to place elements, connect them and append
  annotations, the resize handle for the outer group, double-click label
  editors, the activity popup for activity labels and the shared sequence
  number with its "multiple" box, the properties panel for title,
  description and scope, Settings → Upload icon to add and assign the two
  icons, and Export → EGN or SVG to download.
- **Hand-made inputs:** the uploaded `robot.svg` (a 24×24 SVG) and
  `stamp.png` (a 24×24 greyscale PNG) were made for this repository;
  their data URLs in the files are egon.io's encoding of them.

**A v4 file without scope.** egon.io leaves `scope` out of the file until the
user opens the properties panel and changes something there: the scope is
`undefined` until then, and `JSON.stringify` drops it. Every story saved
without touching the panel is such a file, which is how
`egonio_parallel_activities_without_scope.egn` was made. Before that, egon.io
commits `8a94dc20` to `d2e812e2` (2026-06-02 to 2026-06-04) wrote the
`{ iconSet, domainStory }` shape with no scope at all, but only on a feature
branch that was never deployed or released; `fec25e88` added the scope
before it reached main.

## Self-authored fixtures

Hand-authored canonical stories used by the harness helpers and the browser
smoke test. Self-authored for this repository and therefore GPL-3.0-compatible.
They reuse the Egon.io **default** icon set (the same actor and work object SVGs the
upstream fixtures carry) so every referenced type resolves to a real icon when
the story is imported onto a live canvas.

| File                        | Shape                          | Content                                                            |
| --------------------------- | ------------------------------ | ------------------------------------------------------------------ |
| `egn_cinema_story.egn.json` | new `{ iconSet, domainStory }` | The Domain Storytelling "cinema" example (4 shapes, 3 activities). |
| `unicodeIcons.ts`           | reusable SVG fixture           | Unicode metadata/text, safe attributes, and deterministic geometry. |
| `editorIcons.ts`            | reusable SVG fixtures          | Hand-written Inkscape, Illustrator, draw.io, Sketch and Batik style icons, and hostile DOCTYPEs. |
| `sanitizerBypassCorpus.ts`  | reusable SVG fixtures          | Script and external-reference payloads the icon sanitizer must defuse, with plain artwork beside each attack. |
