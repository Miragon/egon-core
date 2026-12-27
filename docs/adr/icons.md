# Icons

How icon names, icon content, the selected icon set, and icon artwork are
handled.

## <a id="ico-1"></a>ICO-1 — Icon names are verbatim data; what is derived from one keeps it apart

- Status: accepted
- History: 2026-07-22 decided (ADR 0008); 2026-12-21 icon names that
  contain an element type are accepted, because `addIcon` and `removeIcon`
  rejected a name such as `domainStory:actorBoss`, although the core reads
  an icon name only after the element type's prefix; 2026-12-22 the CSS
  class and the replace entry id keep the icon name's case and characters,
  spelled by `derivedIdentifier` ([ARC-12](architecture.md#arc-12)),
  because `sanitizeForCss` and the replace entry id lowercased the name, so
  `Folder` and `folder` showed one artwork in the palette and the context
  pad and kept only one entry in the replace menu, and an icon named
  `tool-group` replaced the group tool's glyph

**Context.** Custom icon names containing `.` or other CSS-special characters
broke, here and upstream. `sanitizeIconName` treated everything
after the last dot as a file extension, so the stored name changed. Exports
then lost the original name, and re-imported stories no longer matched their
canvas business objects. The leftover dot also produced invalid CSS selectors.
Sanitization was spread over three layers, and each one changed the name in a
different way. Later, the one sanitizer left at the CSS boundary folded case
and every special character to `_`, so two icons could share one class.

**Decision.** Icon names stay verbatim wherever they are stored or exchanged:
dictionary keys, export files, and the `addIcon` API. A name may hold any
text, an element type such as `domainStory:actor` included, and two names
that differ in case are two icons.

- What the editor derives from an icon name keeps two names apart
  ([ARC-12](architecture.md#arc-12)). The icon's CSS class is
  `iconCssClass(name)` in `iconSet/domain/iconCssClass.ts`: the prefix
  `egon-icon-` and the name, whose letters and digits stand for themselves
  and every other character for its code point, so `My.Icon` becomes
  `egon-icon-My_2e_Icon`. The replace entry of an icon is
  `replaceEntryId(category, name)`, for example
  `replace-with-workObject-Folder`.
- No built-in glyph's class begins with the icon prefix, so no icon name
  reaches the class of the group tool or the color picker.
- Rule generation and class lookup call the same function on the same key, so
  they always agree.
- Filename handling (upstream's `sanitizeIconName`) is a host concern and is
  not part of the core.
- The fork's `mask-image` icon CSS is kept in preference to upstream's
  `content: url(...)`.

**Rejected alternatives.**

- **Strip dots everywhere:** this still loses information. Sanitizing storage
  keys is the root cause, not the fix.
- **Escape selectors with `CSS.escape`:** the classes would be valid but
  unreadable, and they would still need a prefix of their own. The spelling
  keeps letters and digits readable.
- **Fold to a readable class and accept collisions:** two icons then show
  one artwork, the last one registered.

**Consequences.**

- Export and re-import preserve names exactly, and icons with dots in their
  names render.
- Every icon shows its own artwork in the palette and the context pad, and
  has its own replace entry, whatever its name holds.
- A class or replace entry id is longer when the name holds characters
  other than letters and digits. Neither is part of the file format or of
  the host contract.
- Import repair rewrites legacy names only in one case: it maps a historical
  space-separated reference to its hyphenated form when the exact name does
  not exist and the hyphenated icon does.

## <a id="ico-2"></a>ICO-2 — Sanitize icon content at storage and again before rendering

- Status: accepted
- History: 2026-09-08 decided (ADR 0023); 2026-12-02 accepts the output of
  SVG editors: the prolog is dropped, a DOCTYPE without an internal subset is
  accepted, and wrapped base64 is unwrapped, because icons from Inkscape,
  Illustrator and draw.io that egon.io shows were stored as empty SVGs;
  2026-12-10 presentation attributes are read as the CSS parser reads them
  and SVG `font` elements are removed, because a committed bypass corpus
  showed that Chromium decodes a CSS escape such as `\75 rl(` into an
  external `url()` and reads a bare string in `image-set()` as one, and that
  the HTML parser leaves SVG at `<font color>`; 2026-12-22 the renderer
  gives the ids of each drawing their own spelling after the last pass
  ([ARC-12](architecture.md#arc-12)), because drawn artwork referred to the
  definitions of another drawing with the same ids; 2026-12-26 the core
  replaces diagram-js's `previewSupport` service, because the policy keeps
  a marker styled as `none`, which diagram-js took for a reference and threw
  on, so an element with such artwork could not be dragged, placed, pasted
  or moved by the space tool

**Context.** Icons enter through story import, `loadIcons()`, and `addIcon()`.
They were kept verbatim and published in CSS data URLs. For actors and work
objects they were also parsed and appended to the live canvas. An SVG could
therefore bring scripts, event handlers, `foreignObject` HTML, or external
references into the host document.

The renderer also recolors and wraps markup, so sanitizing only on input would
miss transformed markup and registration paths that bypass import. A Content
Security Policy cannot be relied on, because hosts may not deploy one.

**Decision.**

- Pinned DOMPurify sits behind an internal `IconSanitizerPort`. Its adapter is
  instantiated per injector.
- Every actor and work-object dictionary is sanitized and copied before it
  replaces the registry, is registered, is kept in the artwork pool, or is
  published to CSS. `getIcons()` and export return the sanitized source.
- Only static presentation is supported: shapes, paths, groups, transforms,
  text, gradients, clipping, masks, filters, and validated local fragment
  references.
- Scripts, event attributes, `foreignObject`, animation, embedded stylesheets,
  and executable or external URLs are removed.
- Inline `style` attributes are reparsed through the browser's CSSOM and
  rebuilt from an allowlist of SVG presentation properties. URLs must be local
  fragments. Every presentation attribute is also checked as the CSS parser
  reads it, so an escaped `url()` and a bare string in `image-set()` are URLs
  too.
- SVG `font` elements are removed: browsers no longer draw SVG fonts, and a
  host that inserts the icon with `innerHTML` would read `<font color>` as
  HTML and leave SVG for the rest of the icon.
- A bypass corpus is the regression suite of this policy. Every payload is
  sanitized, stored, nested and rendered, and the output is parsed again
  both as XML and as HTML through `innerHTML`; neither parse may show an
  element, attribute or URL that can run script or load an external
  resource. The corpus runs in jsdom and in Chromium.
- Only the parsed root element is sanitized and stored. The XML declaration,
  comments, and a DOCTYPE outside it are dropped.
- A DOCTYPE is accepted only if it names `svg` and at most a public and system
  identifier, as SVG editors write it. A DOCTYPE with an internal subset, any
  entity declaration, a DOCTYPE for another root, and an `xml-stylesheet`
  instruction turn the whole icon into the empty SVG.
- SVG data URLs are decoded, sanitized, and re-encoded. Base64 PNG, JPEG, GIF,
  and WebP data URLs are kept only if they decode successfully and their byte
  signature matches the declared type.
- ASCII whitespace in a base64 payload is removed before it is validated, as
  browsers do, and the payload is stored without it.
- If nothing drawable survives, the name stays registered with an empty
  24×24 SVG. The unsafe original is never used as a fallback.
- Recoloring and data-URL wrapping use DOM attribute operations. The full
  policy runs again on the transformed SVG immediately before tiny-svg appends
  it. Nothing is written back to business objects
  ([ARC-4](architecture.md#arc-4)).
- After that pass the renderer derives the ids of the drawing and the local
  references to them ([ARC-12](architecture.md#arc-12)). It writes only
  ids of letters, digits, `_` and `-` and `#id` or `url(#id)` references,
  which the policy accepts, so the pass need not run again.
- Artwork may style an SVG marker as any CSS value the policy accepts, such
  as `none` or `inherit`. diagram-js's previews read every marker in a style
  as `url(#…)`, so `MarkerSafePreviewSupport` in
  `modeler/infrastructure/preview-support` takes the place of its
  `previewSupport` service: it sets the other values aside in custom
  properties while diagram-js copies the graphics, and puts them back on the
  copy. The drawing, the stored artwork and the visual export are not
  changed.

**Rejected alternatives.**

- **Drop markers styled as anything but a reference:** a `none` that
  overrides an inherited marker would be lost, and the drawing would change.
- **Move them to the presentation attributes when an icon is drawn:**
  diagram-js does not read those, but an attribute loses to any CSS rule of
  the host's page that sets a marker, and it replaces the marker attribute
  that a `revert-layer` in the style falls back to.
- **Wait for a diagram-js release:** the fix belongs there too, and once
  one ships the replaced service goes.
- **Rely on a Content Security Policy:** the library's safety cannot depend on
  document-wide configuration outside its control.
- **Sanitize only before rendering:** unsafe content would stay in memory, in
  CSS, and in exported files.
- **Sanitize only when storing:** recoloring, wrapping, and registry bypasses
  would sit outside the safety boundary.
- **Reject the whole story or icon set:** this loses usable artwork and
  conflicts with repair-and-continue imports
  ([DOC-2](documents.md#doc-2)).

**Consequences.**

- Import, `loadIcons()`, and `addIcon()` keep working without confirmation.
  Unsafe parts are removed silently.
- Exported markup may be normalized, reordered, or re-encoded. Sanitization is
  idempotent, so repeated save/open cycles converge.
- Active SVG features, animation, unrestricted CSS, external resources, and
  non-image data URLs are no longer supported.
- Icons from SVG editors keep their artwork, but stored icons lose the editor's
  prolog and metadata. Illustrator files whose DOCTYPE declares namespace
  entities (`ns_extend` and similar) still become the empty SVG; accepting
  them would mean parsing an internal subset.
- DOMPurify is part of the browser runtime. Upgrading it is a deliberate,
  reviewed change, because an upgrade can change which SVG content is
  accepted.

## <a id="ico-3"></a>ICO-3 — The icon selection is replaced on import and ordered explicitly

- Status: accepted
- History: 2026-07-22 import replaces the selection (ADR 0009); 2026-09-11
  configuration snapshot and explicit order (ADR 0033); 2026-12-04 a story
  document without an icon set gets the icon set the host chose last, not an
  empty one, and a `loadIcons()` call without a name keeps the host's
  earlier name as its choice ([ICO-7](#ico-7))

**Context.** `loadConfiguration` merged an imported icon set into the current
selection. The palette collected stale entries and did not match what the
file declared. Upstream chose replacement (wps/egon.io@f8fb1125, @889c0d71).
Hosts also need a reliable palette order, and a way to inspect the icon
configuration without separate draft APIs.

**Decision.**

- Importing an icon set, whether through a document import or `loadIcons()`,
  replaces the selected actor and work-object dictionaries and the set name.
  Custom artwork is still kept in the icon catalog
  ([ICO-4](#ico-4)). The old merge code is deleted, not deprecated.
- A story document without an icon set, which the formats before EGN v4 can
  be, replaces the selection with the icon set the host chose last:
  `initialIconSet`, or the icon set of the host's last `loadIcons()` call. If
  the host chose none, the selection becomes empty ([ICO-7](#ico-7)).
- When an imported actor and work object share a name, the actor wins.
- `getIconConfiguration()` returns a detached snapshot with:
    - the set name
    - the catalog of retained artwork
    - the ordered selections
    - the icon names used by live elements
- `setIconOrder(category, names)` takes an exact permutation of that category's
  selection. Duplicates, missing names, and extra names are rejected before
  anything changes. The call rebuilds the ordered dictionary, and
  `icons.changed` fires only if the order actually changed.

**Rejected alternatives.**

- **Keep merge semantics:** an imported story would never show exactly its own
  icon set.
- **Keep the unused merge methods public for compatibility:** a dead merge
  path invites the old behavior back.
- **Store an explicit order array in EGN:** this needs a format migration for
  something only an editor session needs ([DOC-1](documents.md#doc-1)).
- **Add facade methods for every configuration-screen action:** `loadIcons`,
  `addIcon`, and `removeIcon` already cover those actions in combination.

**Consequences.**

- After an import, the palette equals the imported configuration. Icons a host
  added with `addIcon` that are not in the imported set leave the selection,
  but stay in the icon catalog. Hosts re-add them after import if they want
  them.
- Icon-set edits made in one story (`addIcon`, `removeIcon`,
  `setIconOrder`) do not reach the selection of a story document without an
  icon set imported after it. The one exception is artwork: artwork that
  `addIcon` registered under a name of the icon set the host chose last
  replaces the artwork there, because artwork is shared by name
  ([ICO-4](#ico-4)), but `addIcon` adds no name to it.
- A `loadIcons()` call without a name keeps the selection's current name, so
  the shown story's next export keeps it. The icon set the host chose last
  keeps the name the host gave before, never the name of a story document's
  icon set ([ICO-7](#ico-7)).
- The order holds within a session. EGN stores icons as object keys, so names
  that look like integers are reordered when a file is saved and reopened.
- Built-in catalogs, filtering, drafts, reset, and cancellation are host
  concerns.

## <a id="ico-4"></a>ICO-4 — Artwork is a name-keyed icon catalog that outlives the selection

- Status: accepted
- History: 2026-09-08 live assets retained on export (ADR 0025); 2026-09-11
  `addIcon` replaces by name and repaints (ADR 0027); 2026-12-04 the icon
  catalog holds only artwork the host registered and artwork the current
  story document brought, so export fills missing artwork only from those
  ([ICO-7](#ico-7)); 2026-12-04 a replaced icon keeps its place in the
  order, so new artwork no longer reorders the icon set, and the story
  change of [ICO-6](#ico-6) follows `icons.changed`

**Context.** Elements look up artwork by icon name in one icon catalog shared
by actors and work objects. Neither the API nor EGN v4 has an asset identity
per category. Removing or replacing an icon in the selection must remove it
from `getIcons()` and `hasIcon()` immediately, but existing elements still
refer to it. This caused two problems:

- Exports serialized only the selection, so saved files were missing the
  artwork of live elements.
- The catalog kept the first artwork registered for a name. `addIcon()` with
  an existing name, even after a remove, kept the old artwork.

**Decision.**

- Story export writes the union of the selection and the icon names used by
  live actor and work-object elements, including elements inside groups.
  Names missing from the selection are filled from the icon catalog under
  their original category and name. `getIcons()`, `hasIcon()`, and icon
  events stay selection-only. The v4 envelope does not change.
- The icon catalog of an editor session holds the artwork the host
  registered (`initialIconSet`, `loadIcons()`, `addIcon()`) and the artwork
  that session's story document brought, never the artwork of a story
  document imported earlier ([ICO-7](#ico-7)). A name with no artwork there
  stays unfilled.
- `addIcon()` replaces by name. It validates and sanitizes the input first.
  Then it replaces the catalog entry and the requested category's selected
  entry in place: a replaced icon keeps its place in the order, and a new
  name is appended.
  If the other category also has that name selected, its artwork is refreshed
  too, in place, but the name is not added to that category.
- After storing the artwork, the session republishes the CSS and fires
  `elements.changed` for every live shape that uses the icon. This is a
  repaint, not a command ([ARC-4](architecture.md#arc-4)). `icons.changed`
  fires after the repaint, and the story change that
  [ICO-6](#ico-6) requires follows it.

**Rejected alternatives.**

- **Delete or retag elements whose icon leaves the selection:** managing the
  selection must not change the user's diagram.
- **Add a separate retained-assets section to EGN:** this needs a new format
  version and migrations, for data that v4 readers can already render.
- **Require removing an icon before replacing it:** removal changes only the
  selection and keeps the artwork by design.
- **Keep artwork per category:** this changes the renderer, the query
  semantics, and the EGN representation.
- **Repaint through an undoable command:** replacing artwork does not change
  the model, so an undo entry would be misleading.

**Consequences.**

- Saved documents contain the artwork for every live element whose artwork
  the host registered or the story document brought. Unrelated historical
  artwork, and artwork of earlier story documents, stays out of the file.
- After reopening a file, retained icons appear in the creation palette,
  because EGN v4 cannot mark them as retained-only. This is accepted.
- An actor and a work object with the same name cannot show different
  artwork.

## <a id="ico-5"></a>ICO-5 — Starter icons are an optional, data-only package entry

- Status: accepted
- History: 2026-09-15 decided (ADR 0039); 2026-12-04 a story document without
  an icon set brings the starter icons back while they are the icon set the
  host chose last ([ICO-7](#ico-7)); 2026-12-21 the export is renamed
  `starterIcons` and the option `initialIconSet`, because the glossary calls
  the set starter icons and the option takes any icon set
  ([FND-4](foundations.md#fnd-4), [API-1](public-api.md#api-1)); 2026-12-27
  the artwork is spelled as the sanitizer writes it, and
  `newStoryDocumentText` uses it, because a new story document with the
  former spelling exported other bytes ([DOC-5](documents.md#doc-5))

**Context.** The core starts with an empty palette unless a host loads icons.
The demo carried its own `Person` and `Document` SVGs, so a host that wanted
the same minimal set had to copy them. Bundling them into the main entry would
make every consumer ship that artwork, including hosts with their own catalog.

**Decision.**

- `egon-core/icons` exports one frozen value, `starterIcons`: a `Person`
  actor and a `Document` work object, under the set name `egon-default`. The
  set name stays, because exported story documents carry it. The artwork is
  spelled as the sanitizer writes it ([ICO-2](#ico-2)), so an import and an
  export leave its bytes alone.
- `newStoryDocumentText` of `egon-core/document` writes the starter icons
  unless the host gives another icon set ([DOC-5](documents.md#doc-5)).
- Hosts import it and pass it as `EgonClientConfig.initialIconSet`. The same
  option also accepts a custom `IconSetData`. If the option is omitted or
  `false`, the palette stays empty.
- Creation loads these icons once through `loadIcons`, before the creation
  promise resolves. If loading fails, the new client is destroyed and creation
  rejects.
- The option applies to initialization only. Later `loadIcons()` calls and
  imports replace the selection ([ICO-3](#ico-3)). Only a story document
  without an icon set brings the starter icons back, and only while no later
  `loadIcons()` call replaced them as the icon set the host chose last
  ([ICO-7](#ico-7)).

**Rejected alternatives.**

- **Load starter icons automatically from the main entry:** hosts with their
  own catalog would ship unused artwork, and the palette would no longer start
  empty.
- **Keep the icons only in the demo:** every host would copy the files and
  bypass the package contract.
- **Accept `initialIconSet: true` and load the icons internally:** this creates a
  hidden runtime dependency from the client to the artwork. Passing the data
  explicitly keeps tree-shaking visible and lets custom packs use the same
  path.

**Consequences.**

- Opting in costs one import. Apps that do not import the entry leave the SVGs
  out of their bundles, which the package consumer checks prove
  ([TST-3](testing.md#tst-3)). The package archive still includes them.
- `./icons` is deliberate public surface ([API-1](public-api.md#api-1)). It
  must stay free of framework, DOM, stylesheet, and registration side effects.

## <a id="ico-6"></a>ICO-6 — The icon set is part of the story document; changing it is a story change

- Status: accepted
- History: 2026-12-02 decided; 2026-12-04 accepted: an edit counts as a
  change when the icon set the export writes differs, the dirty flag stays
  set after an icon-set edit until the next import, the icons a client is
  created with are no icon-set edit, and a replaced icon keeps its place in
  the order; [API-1](public-api.md#api-1),
  [API-2](public-api.md#api-2), [API-3](public-api.md#api-3),
  [ICO-4](#ico-4) and [ARC-4](architecture.md#arc-4) were edited to match;
  2026-12-07 an import applied in place begins the editor session anew
  without a new session, and a story drawn again after an import failed in
  place keeps the flag ([ARC-8](architecture.md#arc-8)); 2026-12-10 an
  icon-set edit no longer sets a dirty flag, because the core keeps none:
  no host could read it, and hosts learn of the edit through
  `story.changed` ([API-6](public-api.md#api-6))
- Enforced by: `IconSetEdits.browser.spec.ts` (through `EgonClient`),
  `createCollaborativeModeler.browser.spec.ts` and the conformance kit's L3
  case (through the collaborative facade), the domain spec of
  `sameStoryIconSet`, the service spec of
  `IconSetImportExportService.storyChangedBy`, and the
  `DiagramJsIconAdapter` spec (the icons a client is created with are no
  icon-set edit)

**Context.** The exported story document carries the icon set together with
the used icons ([ICO-4](#ico-4)), as egon.io's files do. But `loadIcons`,
`addIcon`, `removeIcon` and `setIconOrder` fire only `icons.changed`. A host
that tracks unsaved changes through `story.changed` misses an icon-set edit,
although the export changed. The collaborative-modeler contract's law L3
requires a change event for every edit that changes the exported text
([API-4](public-api.md#api-4)).

**Decision.**

- The icon set belongs to the story document. Peers that share a story share
  its icon set.
- `loadIcons`, `addIcon`, `removeIcon` and `setIconOrder` fire
  `story.changed`, debounced like every other `story.changed`, and the
  contract facade's content change when they actually change the icon set.
  `icons.changed` still fires as before. A call that leaves the icon set
  unchanged fires neither.
- A call actually changes the icon set when the icon set that the export
  writes differs afterwards: its name, or in either category the icons,
  their artwork or their order, with the used icons filled in as
  [ICO-4](#ico-4) and [ICO-7](#ico-7) decide. The domain function
  `sameStoryIconSet` compares the two. So `loadIcons` with an equal icon
  set, `addIcon` with the artwork the icon already has, `setIconOrder` with
  the current order, `removeIcon` of an icon outside the icon set, and
  removing a used icon that the export's fill writes back in the same place
  change nothing. A name on an icon set without icons changes nothing
  either, because the export writes no name then.
- The facade's content change is synchronous and comes after
  `icons.changed`'s internal signal, once `exportText()` returns the changed
  story document.
- An icon-set edit adds no undo step. Undo and redo pass it by, because the
  icon set is state that diagram-js does not own
  ([ARC-7](architecture.md#arc-7)).
- An icon-set edit stays in the story document when undo later takes back
  every command, because the edit is not on the undo history. The core
  keeps no dirty flag; a host that tracks unsaved changes learns of the edit
  through `story.changed` ([API-6](public-api.md#api-6)).
- The icons a client is created with (`initialIconSet`) are part of setting up
  its first editor session, not an icon-set edit: no story change follows. Every later `loadIcons`, `addIcon`,
  `removeIcon` or `setIconOrder` is an icon-set edit, before the first
  import as after it.

**Rejected alternatives.**

- **Write only the used icons and keep the icon set per user:** a story
  document would lose the icon set its authors chose, and egon.io's files
  carry it.
- **Decide by the call, not by the export:** a host that re-applies the
  same icon set after every dialog, or `addIcon` with unchanged artwork,
  would report a change that no saved file shows, and the facade would fire
  a content change for an edit that leaves the document as it was, which
  law L3 ("and nothing else") rules out.
- **Run icon-set edits as undoable commands:** undo would reach into the
  host's icon management, and a replayed artwork change would need the
  sanitized artwork and the CSS republished from the command stack.

**Consequences.**

- Hosts that save on `story.changed` also save icon-set edits. That
  includes an edit before the first import: a host that subscribes, calls
  `loadIcons` and only then imports its file gets a `story.changed` whose
  export is an empty story with those icons, and saving it would overwrite
  the file. Such a host passes its icons as `initialIconSet`, or calls
  `loadIcons` before it subscribes, or imports before it subscribes.
- In a shared story, one author's icon-set edit changes every peer's palette.
- A host that wants to take back an icon-set edit re-applies the earlier
  icon set from a `getIconConfiguration()` snapshot; undo does not do it.
- `addIcon` with new artwork for an icon in the icon set keeps its place in
  the order, so the palette does not move it to the end
  ([ICO-4](#ico-4)).

## <a id="ico-7"></a>ICO-7 — Icon references resolve from registered icons and the document only

- Status: accepted
- History: 2026-12-02 decided; 2026-12-04 accepted: the icon catalog knows
  which artwork the host registered, an import carries only that over, and a
  story document without an icon set gets the icon set the host chose last;
  [ICO-3](#ico-3), [ICO-4](#ico-4), [ICO-5](#ico-5),
  [ARC-6](architecture.md#arc-6), [ARC-7](architecture.md#arc-7) and the
  glossary's Import and Icon catalog entries were edited to match;
  2026-12-07 an import hands the host's registrations to the editor session
  it begins anew, also when it is applied in place
  ([ARC-8](architecture.md#arc-8)); 2026-12-25 what the user copied
  outlives an import, and a paste that needs an icon the shown story has no
  artwork for is refused, instead of an import emptying the clipboard,
  because hosts apply their own undo and redo, a revert and a peer's edit
  as imports, and each of them lost what the user had copied
- Enforced by: `IconReferenceResolution.browser.spec.ts` (story export,
  visual export and import), `ClipboardAcrossImport.browser.spec.ts` and
  `CollaborativeKeys.browser.spec.ts` (paste), the `EditorSessionPort`
  contract, and the domain specs of `IconCatalog`, `HostIconRegistrations`
  and `copiedElement`

**Context.** egon.io writes story documents in which an element refers to an
icon that the document's icon set lacks. The export filled that artwork from
the icon catalog, which held artwork from every story document the client
had imported before. So the same story document exported differently
depending on what the client showed earlier, and one story's artwork could
end up in another story document. Separately, when the host configured the
icons a client is created with, importing an old story document that has no
icon set left the icon set empty, so no actors or work objects could be
created. egon.io falls back to its default icon set in that case. What the
user copies names the icons of the story document it was copied from. Hosts
apply their own undo and redo, a revert and a peer's edit of the same file
as imports.

**Decision.**

- An icon reference that the document's icon set does not resolve is
  resolved only from icons the host registered (`initialIconSet`, `loadIcons`,
  `addIcon`) and from the document itself, never from artwork that an earlier
  story document brought. If none of them has it, the reference stays
  unresolved, as it would in a fresh client. This holds for drawing, for the
  export's fill ([ICO-4](#ico-4)) and for the import repair that maps a
  space-separated icon name to its hyphenated form ([ICO-1](#ico-1)).
- Importing a story document that has no icon set gives the client the icon
  set the host chose last: `initialIconSet`, or the icon set of the host's last
  `loadIcons` call. An icon set that an earlier story document brought is
  never kept. Artwork the host registers later with `addIcon` under a name of
  that icon set replaces the artwork there too, because artwork is shared by
  name ([ICO-4](#ico-4)), but `addIcon` adds no name to it. The name belongs
  to the icon set: a `loadIcons` call without a name keeps the name the host
  chose before, or none, never the name of a story document's icon set.
- What the user copied belongs to the client and outlives every import, also
  one that replaces the editor session. A paste draws the copied elements
  only when the shown story has artwork for every icon they were drawn with
  when they were copied; otherwise it draws none of them. A copied element
  carries only its icon name, never its artwork, so a paste resolves the
  icon as this decision says, and an element that was drawn without artwork
  pastes as it was.

**Rejected alternatives.**

- **Empty the clipboard on every import:** this was the rule until
  2026-12-25. Each host undo, revert or peer's edit emptied the clipboard,
  so copy, undo in the host, paste pasted nothing.
- **Keep the clipboard only across an import of the same story:** the core
  cannot tell. A host's undo imports a different text of the same story,
  and story documents carry no identity to compare.
- **Bring the copied artwork along on paste:** the paste would add an icon
  to the icon set, an icon-set edit that undo passes by
  ([ICO-6](#ico-6)), so undoing the paste would leave the icon behind, and
  one story's artwork would reach another story document.
- **Paste the elements whose icons resolve and leave out the rest:** an
  activity whose actor is left out would lose its end, and the user would
  get part of what they copied without being told.
- **Keep the current icon set:** after story A with its own icon set, an old
  story B without one would carry A's icons in its export. B's export would
  then depend on what the client showed before, which is the leak this
  decision removes.
- **Leave the icon set empty, as now:** no actors or work objects could be
  created in an old story document.

**Consequences.**

- An export depends only on the story document and on what the host
  registered, which the collaborative-modeler contract's law L2 needs.
- One story's artwork no longer leaks into another story document.
- The catalog has to know which artwork the host registered and which a
  document brought, and the client has to remember the icon set the host
  chose last. The domain object `IconCatalog` keeps both apart, and an import
  hands only the host's registrations to the editor session it begins anew,
  a promoted candidate ([ARC-6](architecture.md#arc-6)) or the live session
  it is applied to in place ([ARC-8](architecture.md#arc-8)).
- `getIconConfiguration().catalog` no longer lists the artwork of story
  documents imported earlier.
- Icon-set edits made in story A (`addIcon`, `removeIcon`, `setIconOrder`)
  belong to story A ([ICO-6](#ico-6)). They do not carry over to an old story
  document imported after it.
- A paste after an import of the same story, or of a story whose icon set
  has the copied icons, draws what the user copied. A refused paste does
  nothing and tells nobody, because notifications belong to the host
  ([FND-1](foundations.md#fnd-1)). It works once the host registers artwork
  for the missing icons.
