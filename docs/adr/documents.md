# Story documents

The EGN file format and how documents are imported, exported and merged,
including visual exports.

## <a id="doc-1"></a>DOC-1 — Read every historical EGN shape; write only v4.0.0

- Status: accepted
- History: 2026-07-22 decided (ADR 0007); 2026-12-01 compatibility with
  egon.io stated as a promise and the element-level rules of a written file
  added, because the document that carried them was deleted
  ([FND-3](foundations.md#fnd-3)); 2026-12-04 export sorts `businessObjects`
  by the code-point order of their ids instead of `localeCompare()`, because
  new ids contain random letters ([DOC-6](#doc-6)) and the locale-aware order
  differed between runtimes; 2026-12-04 the public type names the known
  fields of the v4 shape, and unknown fields pass through it
  ([DOC-4](#doc-4)); 2026-12-10 a record read without a `number` field keeps
  it missing ([DOC-2](#doc-2)); 2026-12-11 the parser moved into the domain
  as `egnParser`, named after the format as the glossary names it, because
  it imports only domain files and the per-file mutation gate then holds it
  ([TST-4](testing.md#tst-4)); 2026-12-21 a connection is never a member,
  and a `parent` its record was read with is written back as it stands,
  because the export already kept it, egon.io reads and writes it the same
  way, and the text merge had read it as a reference that the import never
  resolves ([DOC-7](#doc-7))
- Enforced by: `FormatCompatibilityMatrix.browser.spec.ts`,
  `egnParser.spec.ts` and `elementReferences.spec.ts` (domain),
  `RenderFreeRoundTrip.browser.spec.ts`,
  `DomainStoryExportService.spec.ts`, `TextMerge.browser.spec.ts`

**Context.** Upstream Egon.io changed its export format several times:

- The oldest files are a bare element array.
- v1.x wrote `{ domain, dst }` with both values as JSON strings.
- Up to 3.0.0, files wrote objects and smuggled story metadata in as
  `{info}`/`{version}` trailer entries.
- v4.0.0 writes `{ iconSet, domainStory }` with `title`, `description`,
  `scope`, and `version` as first-class fields.

The library's job is to open anything the Egon.io ecosystem has produced.
That needs a deliberate compatibility policy, not piecemeal fixes.

**Decision.**

- File compatibility is a promise to users: egon-core reads every supported
  egon.io file version, which means every shape listed above, and writes
  files that egon.io can open. The promise holds however far the source
  diverges from egon.io's ([FND-3](foundations.md#fnd-3)).
- Import normalizes every known shape through one EGN parser, `parseEgn` in
  `story/domain/egnParser.ts`, ported from upstream. A payload it does not
  recognize throws instead of producing an empty story.
- Export always writes the v4.0.0 envelope: `businessObjects` sorted by the
  code-point order of their ids for stable diffs, metadata on `domainStory`,
  and no legacy trailer. The order does not depend on the runtime's locale.
- The public `DomainStoryDocument` type matches the known fields of the v4
  file shape, so hosts round-trip files with plain `JSON.parse` and
  `JSON.stringify`. Unknown fields pass through without being named in the
  type ([DOC-4](#doc-4)).
- Story-level metadata lives in a session-scoped
  `DomainStoryPropertiesService`, because the element registry cannot hold
  story fields.

A written file follows these element-level rules:

- **Group membership is `parent`.** A member carries the id of its group in
  `parent`. An element at the root has no `parent`. `children` is never
  written, because diagram-js owns that inverse collection.
- **A connection is never a member.** A `parent` its record was read with is
  written back as it stands, like an unknown field ([DOC-4](#doc-4)), and
  names nothing the core resolves, so it may name a group that is gone. It
  keeps the canonical position of a known field ([DOC-5](#doc-5)).
- **"No number" is `null`.** The editor writes `"number": null` for an
  activity that does not start at an actor. It never writes `0`. A record
  read without a `number` field keeps it missing ([DOC-2](#doc-2)).
- **Annotations carry `width` and `height` and no `number`.**
- **`pickedColor` is optional.** It holds the user's choice. When the key is
  absent, the renderer uses its default, and export never adds one.
- **No bpmn-js leftovers.** `$type`, `$descriptor` and `di` are never
  written.

**Rejected alternatives.**

- **Write back the format that was read:** this keeps every legacy format
  alive on the write path. Current Egon.io also converts files on save.
- **A public document model decoupled from the file format:** this adds a
  mapping layer with no benefit to consumers. Revisit it before 1.0 if the API
  must outlive the file format.
- **Sort with `localeCompare()`:** the order then follows the runtime's
  locale. Two hosts in different locales would reorder the same story on
  every save, for example Lithuanian sorts `y` between `i` and `j`.

**Consequences.**

- Opening and saving an old file migrates it to v4.0.0. Old files are
  upgraded, not preserved. This is accepted.
- Hosts of `EgonClient` saw a different element order once, wherever
  `localeCompare()` and code-point order disagree, for example around an
  upper-case letter in an id.
- The public API is coupled to the file shape, so a v5 format would be a
  breaking API change. This is accepted before 1.0.
- The fixtures in `src/__tests__/fixtures/` (v1.0.0–1.5.0, 2.2.0 and 4.0.0)
  are the executable compatibility contract. Supporting a new version means
  adding a fixture and a parser branch.
- `FormatCompatibilityMatrix.browser.spec.ts` imports each fixture into a
  real canvas and requires the exported elements to equal the file's, apart
  from the keys import removes. No test runs egon.io's own importer on a file
  written here. "Egon.io can open it" is checked as "it has the shape egon.io
  writes".
- Legacy files carry no title, so they import with an empty one. Deriving a
  title from the file name is a host concern.
- New editor guarantees are expressed inside v4 rather than with fields that
  existing v4 readers would not understand. Icon order ([ICO-3](icons.md#ico-3))
  and retained assets ([ICO-4](icons.md#ico-4)) work this way.

## <a id="doc-2"></a>DOC-2 — Imports are validated, repaired, reported and atomic

- Status: accepted
- History: 2026-07-22 parse before clearing (ADR 0007); 2026-07-28 repairs
  reported through `import.repaired` (ADR 0017); 2026-09-08 staged in an
  isolated session (ADR 0024); 2026-12-01 the repairs for annotation height,
  group membership and bpmn-js leftovers listed here, because the document
  that described them was deleted ([FND-3](foundations.md#fnd-3)), and the
  list completed with the legacy work-object types and icon names;
  2026-12-04 the parser validates the fields it knows and keeps every other
  field at every level, instead of rebuilding the envelope, `domainStory`,
  `scope`, `iconSet` and waypoints from the fields it knows, and waypoints
  reach diagram-js with their unknown fields ([DOC-4](#doc-4)); 2026-12-07
  a rehearsed import is applied in place to the live session instead of
  promoting the candidate ([ARC-8](architecture.md#arc-8)); 2026-12-09
  import takes the sequence number off every activity that does not start at
  an actor, because earlier versions saved one on a reversed activity between
  two work objects and a later reconnect onto an actor turned it into a
  duplicate, and a sequence number is a whole number from 1 to 9999: import
  replaces one outside that range on an activity that starts at an actor like
  a missing one, and the activity popup clamps a typed number into it,
  because a huge number froze the editor on the next renumbering; neither
  repair is reported; 2026-12-10 an activity that does not start at an actor
  and has no `number` field keeps it missing, as the code already did,
  instead of getting `null`, and undo restores the field as it was, because
  undo had added `"number": null` to a story the user had not changed;
  2026-12-10 a story drawn again after a failed import gets back only its
  version, because the core keeps no dirty flag any more
  ([API-6](public-api.md#api-6));
  2026-12-10 a `null` title, description, scope or scope value is read as
  not stated instead of rejecting the file, and a scope value the core does
  not know is kept ([DOC-4](#doc-4)), so that a value a newer egon.io writes
  cannot make a file fail to import; neither is reported, because neither loses
  data. An element id that names a property every JavaScript object has,
  such as `toString` or `__proto__`, is rejected with an error that names
  it, because diagram-js failed on it with an error that named no cause;
  a `__proto__` field of an element in a legacy `dst` array stays a field,
  because the copy had made it the prototype of the record, and the parser
  then read missing fields such as the id from it; 2026-12-11 the bound of
  9999 stays, but no longer because of the core: the array indexed by
  sequence number that kept the parallel-activities allowance is gone, and
  the cascade's cost follows the count of activities, so the bound now
  stands for the files egon.io opens and for keeping a typed number from
  pushing the cascade far past the story; 2026-12-11 the parser, the
  validation, the repairs and the resolving of group membership run in one
  fixed order in `prepareStoryDocument` in `story/domain`, before anything
  is drawn, and the import service only draws its result, because the order
  had been the order of statements in a service and the text merge and a
  test double restated it; the parser lives in `story/domain` too
  ([DOC-1](#doc-1)); 2026-12-21 a `parent` that "forms a cycle" means that
  the element itself lies on the cycle, so a group that lies in a group on a
  cycle, or in a group whose own `parent` does not resolve, stays a member,
  as egon.io's own import keeps it. Group nesting had sent every group still
  waiting after its last round to the root, so such a group lost its
  membership on the next save, while an actor in the same group kept it. One
  domain module, `story/domain/elementReferences.ts`, now states when a
  `parent` resolves, and group nesting asks it; a group whose `parent` does
  not resolve is drawn among the groups at the root in document order,
  instead of after them; 2026-12-21 the prune of connections asks
  `elementReferences.ts` too, with the same result, so that the module is
  the one statement of when an end resolves, and architecture rule Y keeps
  it that way; 2026-12-21 `elementReferences.ts` resolves the references of
  a story document in time linear in the number of its elements, because it
  had walked the groups around an element anew for every question, and a
  file whose groups nest 20,000 deep then blocked the import for 23 s and
  the text merge for 86 s; 2026-12-21 an import rejects a story document
  with a value nested more than 1,000 levels deep ([DOC-4](#doc-4)),
  before the parser runs, and the parser checks a level written as JSON
  text when it decodes it, because the import's own clone of the story it
  draws threw RangeError from 2,000 levels in Node and from between 4,000
  and 8,000 in Chromium; 2026-12-21 an import rejects a story document whose
  groups nest more than 1,000 deep ([EDT-9](editor-features.md#edt-9)),
  because the core had drawn such a story, could not remove its groups,
  which overflows diagram-js from about 2,000 levels, and exported it
  again; 2026-12-26 an import rejects an element position past the largest
  32-bit float, because drawing threw a DOM error that named no element;
  2026-12-27 a blank text stays rejected, decided when
  `newStoryDocumentText` gave hosts the text of an empty story
  ([DOC-5](#doc-5)); 2026-12-27 every rejection of a story document is a
  `StoryDocumentRefusal` with a reason code and the path as data, JSON text
  that does not parse included, and `checkStoryDocumentText` returns it
  without a canvas, because a host that explains why a file does not open
  had to mirror the validation; the messages are unchanged
- Enforced by: rule S in `src/architecture.spec.ts` (only
  `storyDocumentPreparation.ts` imports `egnParser`, `importRepair` and
  `groupNesting`), rule Y (in `story/domain`, only `elementReferences.ts`
  decides whether a `parent` resolves, and the nesting, the prune and the
  text merge import it), `storyDocumentPreparation.spec.ts`,
  `storyDocumentCheck.spec.ts`, `importRepair.spec.ts`,
  `elementReferences.spec.ts`, `groupNesting.spec.ts` and `egnParser.spec.ts` (domain),
  `DomainStoryImportService.browser.spec.ts`,
  `ImportAcceptance.browser.spec.ts`,
  `RenderFreeRoundTrip.browser.spec.ts`,
  `StoryDocumentRefusal.browser.spec.ts`

**Context.** Imported files are untrusted and sometimes damaged. Activity
edges can point at missing elements, which would hand diagram-js connections
with `undefined` ends. Icon SVG can contain scripts. Rejecting a damaged file
loses usable work. Repairing it silently makes the loss permanent on the next
save.

**Decision.**

- Normalize, validate, and repair the data before touching the active editor.
  Pass diagram-js explicit, validated attributes, not a spread of the imported
  record. A waypoint is the exception: diagram-js gets the validated waypoint
  record itself, unknown fields included, because diagram-js moves a point in
  place and the fields then move with it ([DOC-4](#doc-4)).
- Validate the fields the parser reads and copy every other field as it
  stands, at every level of the story document ([DOC-4](#doc-4)). The copy is
  deep, so a host that changes the document after `import()` changes nothing
  in the editor. An unknown field is never validated and never makes an import
  fail.
- Repair and continue instead of rejecting. The pure repair rules live in
  `story/domain/importRepair.ts`. One domain function,
  `prepareStoryDocument` in `story/domain/storyDocumentPreparation.ts`,
  takes the story document as read and the icon names it may resolve to,
  parses it, validates it, runs the repairs in one fixed order and resolves
  group membership. It returns the prepared story document, and
  `DomainStoryImportService` only draws it. The text merge checks a story
  document through the same function (`assertImportable`) and keeps the
  text unrepaired ([DOC-7](#doc-7)). Import does the following:
    - drop every connection whose source or target is not a shape in the
      file (`pruneUnreferencedConnections`)
    - sanitize icon content ([ICO-2](icons.md#ico-2))
    - give every activity that starts at an actor and has no valid sequence
      number the lowest free one, once. A valid sequence number is a whole
      number from 1 to 9999 (`isSequenceNumber`); a missing, zero, negative,
      fractional or larger number is replaced. Set the sequence number of
      every other activity to `null` ([DOC-1](#doc-1)), whatever it was,
      unless the record has no `number` field: that field stays missing, so
      the story is exported as it was read, and undo puts it back missing
      too. The parser still rejects a `number` that is not a finite number
    - in a file of version 0.5 or older, or without a version, rename the
      work-object types `workObject` to `workObjectDocument` and
      `workObjectBubble` to `workObjectConversation`
    - use the hyphenated icon name for a space-separated reference when the
      exact name is not an available icon and the hyphenated one is
      ([ICO-1](icons.md#ico-1))
    - read an annotation's height from `number`, where older files stored it,
      unless the file also has a `height`, and drop that `number`
    - restore group membership from `parent`, adding a group before its
      members; a `parent` that is missing, is not a group, or forms a cycle
      puts the element at the root and drops the stale id. A `parent` forms
      a cycle when the element itself lies on it: a member of a group on a
      cycle, or of a group whose own `parent` does not resolve, stays a
      member, and an empty `parent` is the root. `resolveElementReferences`
      in `story/domain/elementReferences.ts` states these rules once and
      resolves a story document in time linear in the number of its
      elements, however deep its groups nest
    - strip `$type`, `$descriptor`, `di` and `children`
    - read a `null` title or description as an empty one, a `null` scope as
      no scope, and a `null` scope value as no value
      (`repairStoryMetadata`). The parser accepts these and hands them on
      as the file states them, because the text merge validates through the
      same parser and never repairs ([DOC-7](#doc-7))
- Reject a story document with an object or a list nested more than
  `MAX_JSON_DEPTH` (1,000) levels deep ([DOC-4](#doc-4)), with the error
  `<name>: a value nested more than 1000 levels deep`. The message names the
  first such value in document order down to the element record field that
  holds it, such as `domainStory.businessObjects[3].notes`; the path leads
  all the way to the value. The preparation
  checks the story document as read, before the parser copies anything;
  the parser checks a level written as JSON text when it decodes it. Last,
  the preparation checks the repaired element records at the level an EGN 4
  export writes them at, with an error such as
  `element "a".notes: a value nested more than 1000 levels deep once written as EGN 4`.
- Reject a story document whose groups nest more than
  `GROUP_NESTING_LIMIT` (1,000) levels deep
  ([EDT-9](editor-features.md#edt-9)), with an error such as
  `element "g1000".parent: the group lies in "g999" at nesting depth 1001, deeper than 1000`.
  It names the first such group in draw order and the group it lies in.
  Depth counts the groups as the
  import resolves membership: a group whose `parent` does not resolve, or
  that lies on a cycle, lies on the background at depth 1.
- Reject an `x` or `y` of an element that is no connection past
  ±3.4028234663852886e38, the largest 32-bit float, with an error that names
  the field, as a number that is not finite is rejected. SVG takes a position
  as such floats, and the browser throws past them. The bound is the number
  itself, not what `Math.fround` makes finite, because Chromium also throws
  for the numbers that round down to it. Drawing hands a size and a waypoint
  to SVG as text, which does not throw, so they need only be finite
  (`story/domain/elementPosition.ts`). Fitting the view still throws a DOM
  error for a story whose waypoints lie further apart than such floats
  reach. That depends on the extent of the whole story, not on one field, so
  no check of a field covers it.
- Reject an element id that names a property every JavaScript object has,
  inherited from `Object.prototype` (`toString`, `constructor`,
  `__proto__`, `hasOwnProperty`, …), with an error that names the id, as
  ids starting with `__implicitroot` are rejected.
- Reject with a `StoryDocumentRefusal`, an `Error` that the domain
  validation itself throws, so the check without a canvas and the import can
  never disagree. `importText()` and `EgonClient.import()` pass it on as it
  is, `checkStoryDocumentText` in `story/domain/storyDocumentCheck.ts`
  returns it, and a text merge puts its message into the
  `MergeConflictError` ([DOC-7](#doc-7)). It carries, besides its message:
    - `reason`, one of the codes [API-1](public-api.md#api-1) lists;
    - `path`, the names and indexes from the story document down to the
      refused value, as the story document has them. In an older format
      they differ from the message, which calls every field by its EGN 4
      name: a description that `dst[7].info` holds is
      `domainStory.description` there. The step `{ jsonText: true }` stands
      where a level is written as JSON text, so a host that maps a path to a
      line decodes that text and goes on in it. The last step may name a
      field that is missing.
- Stop at the first refusal, so there is one. An import repair is none, and
  an import can still fail for another reason than the story document, such
  as a second import that runs, with an error that is no refusal.
- Reject a blank text, one that is empty or only white space, as text that
  is not JSON: in the collaborative client's `importText`, and in the text
  merge as a `MergeConflictError` without ids ([DOC-7](#doc-7)).
  `EgonClient.import()` rejects a blank string too. A host that wants a
  blank file to open as an empty story maps it to `newStoryDocumentText()`
  itself ([DOC-5](#doc-5)); `docs/Client.md` shows it.
- Report lossy repairs through the public `import.repaired` event, with
  `{ removedConnectionIds }`. The payload holds ids, not internal objects, and
  arrives before `import()` returns ([API-2](public-api.md#api-2)). The
  internal `dst.import.repaired` bus event remains its source.
- Build the imported story in a candidate session first
  ([ARC-6](architecture.md#arc-6)), and apply it in place to the live
  session only when every step succeeds ([ARC-8](architecture.md#arc-8)).
  A document the candidate rejects leaves the live session untouched. A
  successful import keeps the canvas element and the viewport, and starts
  with empty undo/redo history without a `story.changed`. An import that
  fails after the live canvas was cleared draws the previous story again,
  with its version but without its undo history, and is rejected. A second import started while one is running is rejected.
  `import()` stays synchronous, and an import requested while a command
  runs is not rejected: it replaces the editor session as before.

**Rejected alternatives.**

- **Collect every refusal instead of the first:** a host that lists problems
  would show them all at once, but the validation would have to go on after
  a value it cannot read, and the import needs only the first.
- **A separate validator for the check:** it would have to restate the
  parser and the repairs before the geometry check, and drift.
- **A path that uses the EGN 4 names of the message:** it would not lead to
  the value in an older file, which is what a host needs it for.
- **Read a blank text as an empty story:** a file is blank for a moment
  whenever a writer truncates it before it writes, and a shared text while
  a peer replaces it. An import that takes the blank text then replaces the
  story on the canvas with an empty one, and a merge that takes it as the
  outside text removes every element the draft did not change, both without
  an error. Only the host knows that a file was just created. The empty
  story would also need an icon set: the starter icons, which the main
  entry must not reach ([ICO-5](icons.md#ico-5)), would replace the icon
  set the host chose.
- **Drop the repair signal as dead wiring:** this deletes the only evidence
  that an import lost data.
- **Document `additionalModules` plus the internal event as the way to observe
  repairs:** this makes internal names a contract with no compiler support.
- **Return the repair from `import()`:** this changes the signature, a breaking
  change, for data that is empty in the common case.
- **Keep a saved sequence number on an unnumbered activity:** a reconnect onto
  an actor keeps an existing sequence number so that it never changes the
  sequence number of a numbered activity, and would turn the hidden number
  into a second numbered activity with that sequence number.
- **Reject a file with an invalid sequence number:** the activity popup the
  core inherited never validated the number, so existing files can hold one,
  and reading them is promised ([FND-3](foundations.md#fnd-3)).
- **Repair sequence numbers in the parser:** the text merge validates through
  the same parser and never repairs ([DOC-7](#doc-7)). The same holds for
  `null` metadata.
- **Reject a `null` title, description, scope or scope value:** a `null`
  states nothing the empty value does not, and the rejection made the whole
  story fail to import.
- **Drop a scope value the core does not know, and report it:** the core
  never reads the scope, so dropping the value would lose data for no gain,
  and a story from a newer egon.io would warn on every import.
- **Accept an element id like `toString` under another id:** an import
  keeps the ids a file states ([DOC-6](#doc-6)), and a renamed id would no
  longer match what other tools hold for the element. diagram-js keeps its
  elements in a plain object and cannot hold the id itself.
- **No upper bound, only positive safe integers:** the core no longer keeps
  anything indexed by sequence number, and its cascade's cost follows the
  count of activities, not the size of the largest sequence number. But
  egon.io, whose numbering the core inherited, keeps the parallel-activities
  allowance in an array indexed by sequence number, and it must open every
  file the core writes ([FND-3](foundations.md#fnd-3)), so a number in the
  billions would still cost it time and memory. A story with more than 9999
  sentences is not a realistic domain story either.

**Consequences.**

- A host that subscribes to `import.repaired` can warn the user before they
  save over the original. A host that does not subscribe is no worse off than
  before.
- `ImportRepairData` is part of the compatibility surface. Adding fields (for
  example dropped shapes or reason codes) is safe. Renaming
  `removedConnectionIds` is a breaking change.
- Sanitization repairs are silent by design ([ICO-2](icons.md#ico-2)). Of
  the structural repairs, only dropped connections are reported. A `null`
  title, description, scope or scope value is not reported either: the user
  sees the same story as with the empty value, and the next export writes
  `""` for a title or description and leaves out a `null` scope or scope
  value. A scope whose values were all `null` stays as an empty scope, so
  its unknown fields are kept. A group member that falls back to the root
  is not reported, and neither is a sequence number that import replaces or
  takes off. A replaced sequence number leaves
  the activity in place, showing its new number. Because the lowest free
  numbers fill the gaps, a replaced number usually keeps the activity's place
  in the sequence (1, 2.5, 3 becomes 1, 2, 3), but not always (a negative
  number among 1 and 2 becomes 3). A sequence number taken off an unnumbered
  activity was never drawn or replayed, so the user loses nothing they could
  see, and keeping it would only let a later reconnect onto an actor bring it
  back as a duplicate.
- The activity popup clamps a typed number into the same range: it rounds a
  fraction and moves a number below 1 to 1 and one above 9999 to 9999. An
  empty field, which the popup reads as 0, still asks for the next free
  number. Renumbering raises the largest number by at most one, and only
  when the numbers from the edited one up to it leave no gap, so a story
  numbered up to 9999 can get 10000, through renumbering or a new activity.
  The next import moves it to the lowest free number, which stays 10000 only
  when 1 to 9999 are all taken.
- A file with an element id like `toString` still fails to import, but the host
  can tell the user which id to change. Because no such id reaches the
  editor, no element id can change the prototype of an object it is used as
  a key of; the fields of a story document are copied by definition, never
  by assignment ([DOC-4](#doc-4)), so a `__proto__` field stays a field.
- Import keeps the geometry a file states. It does not correct drift that an
  older editor wrote into the file, such as an activity start point that
  earlier renders moved.
- Import does not apply the notation's connection rules
  ([ARC-3](architecture.md#arc-3)). An edge that an older or hand-edited file
  contains and the rules forbid, such as an activity that starts or ends at
  an annotation, is kept, because dropping it would lose the user's data. The
  editor refuses to reconnect such an activity, so its two ends cannot be
  dragged. It can still be selected and deleted. No fixture contains such an
  edge, so no spec covers the import side.

## <a id="doc-3"></a>DOC-3 — Exports are read-only projections; visual exports render a captured session

- Status: accepted
- History: 2026-07-22 v4 export (ADR 0007); 2026-07-23 no automatic
  alignment (ADR 0011); 2026-09-08 live icon assets retained (ADR 0025);
  2026-09-11 SVG export (ADR 0030) and PNG export (ADR 0031); 2026-12-02
  lossless SVG encoding: the markup is made well-formed and free of
  delimiter-like text, because labels with `$` sequences, XML-illegal
  characters or `%3CDST%3E` corrupted the embedded story or the file;
  2026-12-04 the captured session is laid out off screen in the document, and
  an export whose drawing measures as an empty box while the story has
  elements rejects, because an export from a hidden or detached container
  returned an image of only the padding; 2026-12-07 an import that fails
  after it cleared the live canvas cancels a pending export only when its
  last fallback replaces the editor session ([ARC-8](architecture.md#arc-8));
  2026-12-10 the context no longer names a dirty mark of the core, because
  the core keeps none ([API-6](public-api.md#api-6)); 2026-12-12 the export
  takes position, size, group, ends and waypoints from the canvas alone,
  because no command copies them into the element record any more
  ([ARC-4](architecture.md#arc-4))

**Context.** Hosts save on `story.changed`. An export that writes to the
model or aligns it would fire that event again and therefore cause a loop. A visual export
must not depend on the current zoom, selection, replay, or color preview, and
must work with negative coordinates.

**Decision.**

- `export()` builds a new v4 document from the live session. It takes where
  each element lies, its size, its group and a connection's ends and
  waypoints from the canvas into a copy of the element record, and never
  writes them back. It includes the
  icon assets used by live elements, even after they left the selection
  ([ICO-4](icons.md#ico-4)). It creates no history, CSS, or events.
- `exportSVG()` captures the current EGN document, rebuilds it in an isolated
  hidden session ([ARC-6](architecture.md#arc-6)), and clones that session's
  rendered root layer and definitions. Bounds come from the rendered content,
  not the viewport. The session is laid out off screen in the host
  container's document, so the container's own layout does not matter. A
  story with elements whose drawing still measures as an empty box rejects
  the export with an error. Editor and replay markers are removed. An optional title,
  description, background, and padding are added to the detached SVG.
- By default the SVG embeds the document in WPS egon.io's hidden-text
  `%3CDST%3E…%3C/DST%3E` envelope. JSON characters that XML or WPS's legacy
  decoder could misread, and the noncharacters U+FFFE and U+FFFF, are written
  as JSON unicode escapes. The embedded document keeps every label byte for
  byte. In the rendered markup, characters outside XML 1.0 `Char` become
  U+FFFD and every `%` becomes `&#37;`, so the file stays parseable and no
  delimiter can appear before the envelope.
- `exportPNG()` first captures the same clean SVG, without the embedded
  document, in one synchronous step. It then rasterizes it through
  `HTMLImageElement` and a canvas at a positive, finite scale, on a white
  background by default, and returns bytes. A pending export is cancelled by
  the host's `AbortSignal`, by a successful import, or by `destroy()`. A
  cancelled export rejects with `AbortError` and releases every temporary
  resource. A failed import does not cancel it, unless it failed after it
  cleared the live canvas and its last fallback replaced the editor session
  ([ARC-8](architecture.md#arc-8)).

**Rejected alternatives.**

- **Align automatically inside `export()`:** the move fires `story.changed`
  and would retrigger the host's save loop.
- **Clone the live SVG:** temporary preview and replay state would leak into
  the output.
- **Rasterize the live DOM after awaiting image decoding:** the output could
  mix two document revisions.
- **Return a `Blob`:** returning bytes lets webviews and file APIs choose their
  own container.

**Consequences.**

- Visual exports do not depend on the viewport or temporary UI, and negative
  coordinates remain valid.
- Each visual export briefly builds a second session, with the same memory
  trade-off as staged imports ([ARC-6](architecture.md#arc-6)).
- A host may export while its container is hidden, as in a background tab, or
  before it is in the document, and gets the same image as when it is shown.
  An empty image is never returned for a story with elements: the export
  rejects instead, so a host can tell a failed export from an empty story.
  `ContainerLayout.browser.spec.ts` pins both.
- Animated SVG and SVG import stay outside the core API. Downloads and
  progress UI belong to the host.

## <a id="doc-4"></a>DOC-4 — Story documents keep unknown fields at every level

- Status: accepted
- History: 2026-12-02 decided; 2026-12-04 accepted: the parser and the export
  keep unknown fields at every level, and the rules for icon-set edits, paste,
  icon changes, field order and re-laid-out waypoints were added;
  [DOC-1](#doc-1) and [DOC-2](#doc-2) edited in place; 2026-12-04 the
  field order applies to `EgonClient.export()`, and the collaborative
  client's text writes the canonical order of [DOC-5](#doc-5), because
  DOC-5 was accepted; 2026-12-10 a scope value the core does not know is
  kept as it stands instead of rejecting the file, because the core only
  carries the scope and a newer egon.io may add a value, which would have
  made every file that uses it fail to import here; 2026-12-11 the parser
  spec moved into the domain as `egnParser.spec.ts`, because the parser
  moved there ([DOC-1](#doc-1)); 2026-12-11 each field of the public `Scope`
  type admits any string besides the enum members, because the type should
  state what an import can hand back; 2026-12-12 a saved waypoint is the
  point as the canvas holds it, so an imported point keeps its field order
  while diagram-js moves it in place, not only until the first edit, because
  the export now projects position, size, group, ends and waypoints from the
  canvas into a copy of the live record instead of reading what each command
  had copied into it ([DOC-3](#doc-3)); 2026-12-12 the record of an element
  the editor created gets its position, size, group, ends and waypoints
  after its other fields, and a group its size as `width`, `height`, because
  no command writes them into the live record any more
  ([ARC-4](architecture.md#arc-4)); 2026-12-21 unknown fields are kept up
  to `MAX_JSON_DEPTH`, 1,000 levels of nesting, and an import rejects a
  story document nested deeper, because no engine kept them at every depth:
  the import clones the story it draws with `structuredClone`, which throws
  RangeError from 2,000 levels in Node and between 4,000 and 8,000 in
  Chromium, `JSON.stringify` throws from 20,000 levels in Node, and the
  core's own copy, comparison and canonical writer recursed once per level:
  the writer overflowed from 2,000 levels, the copy from 4,000 in Chromium
  and 20,000 in Node; they now walk with loops
  ([ARC-11](architecture.md#arc-11)); 2026-12-26 the bound also counts the
  levels an element record has once an export writes it as EGN 4, because
  the legacy formats hold a record one or two levels higher: such a story
  document at the bound imported, and the core then rejected its own export
  of it
- Enforced by: `unknownFields.spec.ts`, `jsonValue.spec.ts`,
  `storyDocument.spec.ts`, `storyDocumentPreparation.spec.ts`,
  `savedElementRecord.spec.ts`, `importRepair.spec.ts`, `egnParser.spec.ts`
  and `scope.spec.ts` (domain), `UnknownFieldsRoundTrip.browser.spec.ts`,
  `ImportAcceptance.browser.spec.ts`,
  `DiagramJsElementRecords.browser.spec.ts`,
  `CanonicalStoryDocumentText.browser.spec.ts`, and law L6 of the conformance
  kit in `CollaborativeConformance.browser.spec.ts`

**Context.** The parser kept unknown fields on elements, apart from the keys
that import repair strips, but rebuilt the envelope, `domainStory`, `scope`,
`iconSet` and waypoints from the fields it knew. A field that a newer egon.io
or another tool writes was therefore lost when the story document passed
through this core. Law L6 of the
collaborative-modeler contract requires a total export
([API-4](public-api.md#api-4)). egon.io reads only the fields it knows and
ignores the rest.

**Decision.**

- An import keeps unknown fields on the envelope, on `domainStory`, on
  `scope`, on `iconSet`, on elements and on waypoints. An export writes them
  back unchanged. The collaborative client's text keeps their JSON values
  but sorts the keys of the objects inside them ([DOC-5](#doc-5)).
- Known fields are still validated as [DOC-2](#doc-2) describes. An unknown
  field never makes an import fail by its value, and a known field with an
  invalid value still does.
- Nesting is bounded at `MAX_JSON_DEPTH` in `story/domain/jsonValue.ts`:
  1,000 levels, the story document being level 1 and an object or a list
  inside one of level n lying at level n + 1; strings and numbers add no
  level. An import, and with it the text merge ([DOC-7](#doc-7)), rejects
  a story document with an object or a list deeper than that, unknown
  fields included ([DOC-2](#doc-2)). The bound holds for the story document
  as read and as an EGN 4 export writes it. The two differ only for the
  element records: level 4 in EGN 4, level 3 in a legacy `dst` array, as an
  array or as JSON text, and level 2 in a bare element array. A value the
  import drops counts only as read. So every story document the core holds
  is within the bound, and every one it exports imports again. Within the
  bound, unknown fields are kept at every depth.
- The values of `granularity`, `pointInTime` and `domainPurity` are the one
  exception: the core carries the scope from import to export and never
  reads it, so a string that no `Scope` member names is kept as it stands,
  like an unknown field, and an export writes it back. A scope value that is
  not a string, or `null`, is not such a value: the import rejects the one
  and reads the other as not stated ([DOC-2](#doc-2)).
- The keys that [DOC-2](#doc-2) strips (`$type`, `$descriptor`, `di`,
  `children`) are not unknown fields: an import drops them and an export never
  writes them ([DOC-1](#doc-1)). Neither does it write the bookkeeping fields
  diagram-js adds at runtime.
- An unknown field is any field the parser does not read at its level in any
  EGN version. The legacy envelope keys `domain`, `dst` and `config` are
  known, so a v4 export never writes them back. An unknown field never
  replaces a field the export writes.
- On the envelope, on `domainStory`, on `scope` and on `iconSet`,
  `EgonClient.export()` writes the known fields first and the unknown ones
  after them. An element record keeps the field order it was imported with,
  and a field the editor adds later comes last. The export takes position,
  size, group, ends and waypoints from the canvas: they keep their place in
  a record that has them, and the record of an element the editor created
  gets them after all its other fields. A saved waypoint is the
  point as the canvas holds it, `original` and unknown fields included, in
  its own field order: an imported point keeps that order while diagram-js
  moves it in place. A point that a layout lays out anew carries no unknown
  fields: only `x`, `y` and, where diagram-js docks it at an element,
  `original`. The text of the collaborative client does not keep any
  imported order: it writes every level in the canonical order of
  [DOC-5](#doc-5), the known fields in a fixed order and the unknown ones
  sorted after them.
- A level that an older format lacks has nothing to keep: a bare element
  array has no envelope and no icon set, and a legacy `dst` array has no
  `domainStory` object and no `scope`. Where an older format has the level,
  such as the `{ domain, dst }` envelope or its icon set, written as an object
  or as JSON text, its unknown fields are kept.

**Rejected alternatives.**

- **Drop the unknown `iconSet` fields on `loadIcons()`:** `loadIcons()`
  replaces the icons, not the story document. It already keeps the icon-set
  name when it is given none, because hosts reload icons right after an
  import, and the same hosts would lose these fields.
- **Paste the unknown fields with the element:** the core cannot know what a
  field means. A field that refers to the original, such as an external id,
  would then name two elements.

**Consequences.**

- Story documents from newer or other tools pass through without loss.
- The unknown fields of the envelope, `domainStory`, `scope` and `iconSet`
  belong to the story document, not to the icon set the editor shows. No edit
  changes them: `loadIcons()`, `addIcon()`, `removeIcon()` and
  `setIconOrder()` keep them, and only the next import replaces them.
- An element keeps its unknown fields through every edit of it. Changing the
  icon of an actor or a work object replaces it with a new element under a
  new id, but the user sees the same element, so the replacement takes the
  unknown fields of the element it replaces. An undo restores the original
  with its own fields. A pasted copy gets a new id and none of the unknown
  fields of its original, because the original stays; the copy carries only
  what the editor knows, such as its label and color.
- A waypoint keeps its unknown fields and its field order while diagram-js
  moves it, because diagram-js moves a point in place, and when the direction
  of its activity is reversed, because that reuses the points. A layout that replaces the
  route of a connection replaces its points, and the new points carry none.
  An undo restores the old points and their fields.
- The parser and the export need a pass-through for each level, and specs
  that prove it per level.
- The public `DomainStoryDocument` type does not list unknown fields, so an
  exported document can carry keys its type does not name. Its `scope` can
  carry a value that the `Scope` enums do not name, and the `Scope` type
  states it: each field admits any string besides the enum members, and
  editors still offer the enum values. A host that switches over the enums
  needs a default case. Widening the type was breaking for a host that
  assigned a scope field to an enum-typed variable or relied on an
  exhaustive switch (minor bump under 0.x, [API-1](public-api.md#api-1)).
- An unknown field cannot be edited here, and nothing checks that it stays
  consistent with the rest of the document.
- A story document whose unknown fields nest deeper than 1,000 levels no
  longer imports. Before, Chromium imported one up to between 4,000 and
  8,000 levels and threw RangeError beyond, and Node threw from 2,000. No
  egon.io file nests so deep, and the host gets an error that names the
  element record or field that holds the value.

## <a id="doc-5"></a>DOC-5 — The contract's document text has canonical bytes

- Status: accepted
- History: 2026-12-02 decided; 2026-12-04 the code-point sort of export moved
  into [DOC-1](#doc-1) ahead of this decision, because new ids contain
  random letters ([DOC-6](#doc-6)) and the locale-aware order differed
  between runtimes; this decision no longer changes DOC-1; 2026-12-04
  accepted: one domain function writes the text, the fixed orders of the
  element and waypoint fields are named, and the keys inside an unknown
  field's value are sorted too; [DOC-4](#doc-4) edited in place;
  2026-12-21 the writer collects the parts of the text with a loop over an
  explicit stack and joins them once, instead of recursing once per level
  of a value, which overflowed from 2,000 levels
  ([ARC-11](architecture.md#arc-11)); the bytes are unchanged, checked
  against digests of every fixture's text recorded from the recursive
  writer and against every canonical text of the conformance kit;
  2026-12-27 `newStoryDocumentText` writes the text of a new story
  document, its title as given, because hosts restated the canonical bytes
  to create a file that does not show as changed
- Enforced by: `storyDocumentText.spec.ts`, `codePointOrder.spec.ts` and
  `newStoryDocumentText.spec.ts` (domain),
  `CanonicalStoryDocumentText.browser.spec.ts`,
  `NewStoryDocument.browser.spec.ts`, and law L2 of the conformance kit in `CollaborativeConformance.browser.spec.ts`

**Context.** The collaborative-modeler contract's law L2 requires that an
exported text imports and exports again to the same bytes. For peers and
fixtures that run in different runtimes, that holds only if the bytes do not
depend on the runtime.
`EgonClient.export()` returns an object, and the host chooses the bytes.
Its elements are sorted by the code-point order of their ids
([DOC-1](#doc-1)). egon.io
writes `JSON.stringify(document, null, 2)` without a trailing newline and
reads surrounding whitespace without complaint.

**Decision.** The text of the contract's export is:

- JSON with a 2-space indent and one trailing newline;
- elements sorted by the code-point order of their ids;
- the envelope keys in a fixed order (`iconSet`, `domainStory`), and the
  `domainStory` keys in a fixed order (`businessObjects`, `title`,
  `description`, `version`, `scope`);
- on each element, the known keys in a fixed order, then unknown keys
  ([DOC-4](#doc-4)) sorted by code-point order. The fixed order is `id`,
  `type`, `name`, `text`, `number`, `multipleNumberAllowed`, `source`,
  `target`, `waypoints`, `x`, `y`, `width`, `height`, `pickedColor`,
  `parent`: what the element is, its words, its place in the sequence, its
  route, its placement, its color and its group;
- at every other level (envelope, `domainStory`, `scope`, `iconSet`,
  waypoints), the known keys in a fixed order, then unknown keys in
  code-point order. `scope` writes `granularity`, `pointInTime`,
  `domainPurity`; `iconSet` writes `name`, `actors`, `workObjects`; a
  waypoint writes `x`, `y`, `original`, and `original` writes `x`, `y`. The
  actor and work-object dictionaries of the icon set keep their palette
  order ([ICO-3](icons.md#ico-3));
- inside the value of an unknown field, the keys of every object sorted by
  code-point order at every depth. Lists keep their order.

The text therefore depends only on the JSON value of the story document,
not on the key order of the text it was imported from. One pure domain
function, `formatStoryDocumentText`, writes it from the story document. It
walks the value with a loop over an explicit stack, so the depth of a value
never decides the depth of the call stack
([ARC-11](architecture.md#arc-11)). The fixed orders are the order in which
`unknownFields.ts` lists the known fields of each level, so a field cannot be
known to the import and missing from the text's order. Field names are sorted
by this decision's own code-point order, not by the element-id order of
[DOC-1](#doc-1), so a change of the id order does not change the field order
of the text.

**A new story document.** `newStoryDocumentText(title, iconSet)`, on the
`egon-core/document` entry ([API-1](public-api.md#api-1)), returns the
canonical text of a story document whose domain story has no elements, that
title, an empty description, no scope and version 4.0.0. It goes through
the same functions as an export, and importing it and exporting again
returns it byte for byte, so a host that creates a file does not see it as
changed ([API-6](public-api.md#api-6)):

- The title is written as given, also one with line breaks or white space at
  its ends. The canonical text depends only on the JSON value of the story
  document, an import keeps every title, and `exportText()` writes it back,
  so a title changed here would be the only one the core ever rewrites. A
  host whose chrome shows a title on one line folds it before the call.
- Without an icon set it carries the starter icons
  ([ICO-5](icons.md#ico-5)). A given icon set is written as an export would
  write it: a missing name is empty, a missing category has no icons, and
  an icon set without any icon loses its name
  ([ICO-6](icons.md#ico-6)). Its artwork is written as given, because the
  sanitizer needs a page ([ICO-2](icons.md#ico-2)), so the bytes come back
  only for artwork spelled as an export writes it.

`EgonClient.export()` keeps returning an object, and the host keeps choosing
its bytes. Its elements are already sorted by the same code-point order
([DOC-1](#doc-1)), so both facades put the elements of a story in the same
order. Its fields keep the order [DOC-4](#doc-4) describes.

**Rejected alternatives.**

- **Write the title of a new story document as one line:** what fits a
  host's chrome is the host's to decide, and an import would still keep any
  title a file states, so the rule would hold for new files only.
- **Keep `localeCompare()`:** the bytes would depend on the runtime's locale.
- **Change the order only in the contract's text:** the two facades would
  order the same story differently, and the object's order would still
  depend on the locale once ids contain letters ([DOC-6](#doc-6)).
- **No trailing newline, like egon.io:** text tools and line merges expect
  one, and egon.io reads it.
- **Keep the key order inside an unknown field's value:** L2 needs only that
  import → export is a fixpoint, and the imported order is one. But two
  texts of the same story document would then stay different, and
  JavaScript lists integer-like keys first on every parse, so the imported
  order is not kept anyway.
- **Write the text with `JSON.stringify` over objects built in the fixed
  order:** objects list integer-like keys first, so an unknown field named
  `"10"` would come before `iconSet`.
- **egon.io's field order for elements (`type`, `name`, `id`, …):** egon.io
  wrote different orders across its versions, and the text sorts elements by
  id, so the id comes first.

**Consequences.**

- Two peers, or a peer and the next session, produce the same bytes for the
  same story, so a text merge and a version-control diff see only real
  changes.
- A story document from egon.io, imported and exported here, gets new bytes
  once: a 2-space indent, the fixed field order, a trailing newline, and a
  different element order wherever egon.io's locale-aware order differs
  from code-point order. Later exports are stable.
- A host that writes `EgonClient.export()` with `JSON.stringify` gets the
  same JSON value as `exportText()` for the same story, but other bytes in
  most stories: wherever an element record's field order differs from the
  fixed order, which holds for every element created in the editor and for
  imported records in another order; wherever an unknown field's value holds
  an object whose keys are not in code-point order; and in the trailing
  newline. Both are valid EGN v4.0.0.
- An unknown field whose value holds an object comes back with its keys
  sorted. Its JSON value is unchanged.
- The canonical fixtures of the conformance kit are written by the same
  function, so a change of the text's rules shows up as a reviewed diff of
  those files.

## <a id="doc-6"></a>DOC-6 — New element ids are random and wide; existing ids stay

- Status: accepted
- History: 2026-12-02 decided; 2026-12-04 accepted: every path that creates
  an element (palette, context pad, connect, paste, replace) now draws its id
  from one domain rule, with the random source passed in; export now sorts by
  code point ([DOC-1](#doc-1)), because random letters made the
  locale-aware order differ between runtimes; 2026-12-07 the ids taken are
  those of the domain story drawn since the canvas was last cleared, so an
  import applied in place ([ARC-8](architecture.md#arc-8)) draws as a fresh
  client does, the way the swap's new editor session always has
- Enforced by: `story/domain/elementId.ts` and its spec;
  `NewElementIds.browser.spec.ts` covers each creation path, an imported
  egon.io story and a draw that hits an imported id;
  `DomainStoryIdFactory.spec.ts` and `ClearedEditorSession.browser.spec.ts`
  cover a cleared canvas

**Context.** egon.io's new element ids are a prefix (`shape_` for shapes,
`connection_` for connections) plus four random digits, and egon-core used
the same rule. Two peers that create an element at the same time collide
about once in 10,000 pairs. The
collaborative-modeler contract recommends ids that do not collide across
peers and names random ids as one way. egon.io does not check the id format
on import. Its replay builds unquoted CSS selectors from ids, so an id must be
a valid CSS identifier. Two of its code paths match ids by substring, so a
new id must not start with an existing short id.

**Decision.**

- A new id is the prefix plus one random lowercase letter plus eleven random
  lowercase base36 characters, for example `shape_k3x9q0a7m2bz`.
- Ids already in a story document are kept as they are. There is no
  migration.
- The format is a domain rule that takes its random source as an argument.
  Infrastructure supplies `crypto.getRandomValues`, without modulo bias, and
  draws again if the id is already taken in the domain story drawn since the
  canvas was last cleared: registered on import or creation, or handed out
  since, even for an element deleted since. A clear also empties the undo
  history, the only way the editor brings a deleted element back, so the
  replaced story's ids are free again.

**Rejected alternatives.**

- **Keep four digits:** collisions between peers are likely enough to merge
  two elements into one id.
- **A bare UUID:** it can start with a digit, which breaks egon.io's
  unquoted CSS selectors.

**Consequences.**

- Concurrent creation by two peers practically never collides.
- Old and new ids are mixed in one story document. Because the suffix starts
  with a letter, no new id starts with an id egon.io generated (a prefix plus
  digits). Ids that other tools wrote are not protected this way.
- Ids are longer in the file and harder to read aloud.
- Ids now contain letters where locales collate differently, so any order of
  elements by id compares code points, never `localeCompare()`
  ([DOC-1](#doc-1)).

## <a id="doc-7"></a>DOC-7 — The text merge keeps both sides' changes to different elements and never repairs

- Status: accepted
- History: 2026-12-07 decided and accepted: the conflicts specific to the
  notation (granularity, connections whose end the other side removed,
  sequence numbers) were decided by the user; the rest of the policy was
  chosen to be conservative; 2026-12-07 exported on the
  `egon-core/collaborative` entry, because the facade it belongs to is
  published ([API-4](public-api.md#api-4)); 2026-12-10 a scope stated as
  `null` stays `null`, because the import accepts such a text now
  ([DOC-2](#doc-2)) and the merge had written it as an empty scope, against
  M1; 2026-12-11 the reader checks acceptance through `assertImportable`,
  the domain module that prepares a story document for the import, instead
  of restating part of its order: it had skipped the repairs before the
  geometry check, so it accepted an annotation whose legacy height the
  import rejects; 2026-12-21 a reference of a merged element must resolve
  as on a side that holds the element as merged, instead of every
  `source`, `target` and `parent` having to name a present element, and a
  connection's `parent` is no reference ([DOC-1](#doc-1)): the merge had
  conflicted on a text the client's own export wrote, whose activity names
  a missing group in `parent`, against M1, and on a reference every side
  left unresolved, and it had accepted an end that only the merge
  resolved, whose connection the import then kept and rejected for its
  geometry. The merge asks `story/domain/elementReferences.ts`, as the
  import does ([DOC-2](#doc-2)), instead of restating its rules;
  2026-12-21 architecture rule Y keeps it asking that module;
  2026-12-21 a side nested more than 1,000 levels deep is a
  `MergeConflictError` without ids, because the import rejects it
  ([DOC-4](#doc-4)); values compare with a loop instead of recursing once
  per level; 2026-12-21 a merged group that lies more than 1,000 deep is a
  conflict ([EDT-9](editor-features.md#edt-9)), because the import rejects
  such a text, and two sides that each nest within the limit can together
  pass it; 2026-12-22 a field is named by its JSON Pointer and an element
  id that begins with `/` or `~` behind a `~`
  ([ARC-12](architecture.md#arc-12)), because the merge joined keys with
  `.`, so an unknown field whose key holds a dot, or an element id spelled
  like a path, shared one name with another conflict and the host got one
  entry for two conflicts or put a conflict on the wrong field; 2026-12-27
  exported on the `egon-core/document` entry too, which loads without the
  editor ([API-1](public-api.md#api-1)), and the reader of the three texts,
  `storyDocumentTextReader.ts`, moved from the story service to the domain,
  because the service barrel brought diagram-js along
- Enforced by: rule Y in `src/architecture.spec.ts`
  ([ARC-2](architecture.md#arc-2)), `storyDocumentMerge.spec.ts` and
  `elementReferences.spec.ts` (domain),
  `storyDocumentPreparation.spec.ts`, `mergeConflictName.spec.ts`,
  `derivedIdentifier.spec.ts` (domain), rule AD,
  `storyDocumentTextReader.spec.ts`, `mergeDomainStoryText.spec.ts` with the
  contract's merge cases (M1–M5) over the reviewed texts in
  `collaborative/__tests__/fixtures/merge/`, and `TextMerge.browser.spec.ts`

**Context.** The collaborative-modeler contract offers a three-way text merge
(`ModelTextMerge`): a host whose file changes under the user's unsaved edits
passes the text both sides started from, the outside text and the draft. Its
laws: an unchanged side keeps the other side's text byte for byte (M1),
changes to different elements are all kept in a text the modeler imports
(M2), two different changes to one element or a change against its removal
throw a `MergeConflictError` (M3), a text that does not parse throws one too
(M4), and the result is deterministic (M5). Which conflicts are specific to
a notation the contract leaves to it. A story document references elements
by id from other elements: a connection by its `source` and `target`, every
other element by its `parent`. A connection's `parent` is no reference
([DOC-1](#doc-1)). An import repairs a reference that does not resolve by
dropping the connection or moving the member to the background
([DOC-2](#doc-2)).

**Decision.**

- **Every merged story document imports in a fresh client without an import
  repair that loses data, other than one a side's own text already needs
  for an element that side holds as merged.** A rule that would produce
  another is a conflict. A text a client exports needs no such repair, so
  a merge of such texts needs none at all.
- **Elements by id, each element as one value.** Two different changes to
  one element, in any fields, are a conflict, for example a move on one side
  and a new label on the other; so is a change on one side against its
  removal on the other. A conflict names the element id. Unknown fields of
  an element ([DOC-4](#doc-4)) are fields of that value. Both sides making
  the same change agree; values compare as JSON, without the order of keys.
- **A connection whose end the other side removed is a conflict.** An
  activity or annotation link that one side adds or changes while the other
  side removes its source or target names the connection and the removed
  element. The same holds for every reference: each reference of a merged
  element resolves in the merged document as on a side that holds that
  element exactly as merged, or the merge names the element and the id it
  references. So a member that one side adds to, or changes in, a group
  that the other side removed names the member and the group, while a
  member that the removing side's own text still places in the removed
  group keeps that side's place (M1), as egon.io writes it. An end that
  only the merge resolves conflicts too, because the import would keep a
  connection neither side's import kept. A reference to an element that
  conflicts itself is named by that element. Whether a reference resolves
  is asked of `resolveElementReferences` in
  `story/domain/elementReferences.ts`, which states the import's rules
  ([DOC-2](#doc-2)).
- **Group membership is a field of the member**, so the rule for elements
  applies. Removing a group moves its members ([EDT-6](editor-features.md#edt-6)),
  so a removal of a group conflicts with every change the other side made
  to one of its members, and a member that side left alone keeps the
  removing side's place. Two groups that each side put into the other form
  a cycle the import would break; the merge names both. A cycle that the
  two sides close through a group neither changed names that group too, so
  there an element neither side changed conflicts.
- **Groups nest at most 1,000 deep** ([EDT-9](editor-features.md#edt-9)).
  Each side nests within the limit, but the two can pass it together, for
  example when one side adds groups inside a chain and the other wraps the
  chain in a group. The merge then names every merged group that lies
  deeper than the limit, as the import resolves membership
  ([DOC-2](#doc-2)). That can name a group neither side changed, as a
  cycle the two sides close does, because the groups the sides changed may
  all lie within the limit.
- **Sequence numbers are never renumbered.** When both sides add numbered
  activities that end up with the same sequence number, the merge keeps both
  exactly as each side wrote them. Sequence numbers the editor changed on
  existing activities are changes to those activities.
- **Metadata value by value:** `title`, `description` and `version` each as
  one value, the `scope` value by value (`granularity`, `pointInTime`,
  `domainPurity`). Whether the scope is there, stated as `null` or absent
  is one value of its own, so a `null` scope stays `null`. A scope that one
  side removed or set to `null` and the other gave a new value conflicts
  under `/domainStory/scope`, and so does a scope that one side removed and
  the other set to `null`.
- **The icon set:** its `name` as one value; icons by icon name, each
  artwork one value, per icon category, so an icon offered for actors and
  for work objects merges twice. An icon that one side removed while the
  other side draws a merged element with it is a conflict naming the icon
  and every such element, because the element would lose its artwork. A
  side that lacks the icon and holds the element exactly as merged already
  drew it without the artwork ([ICO-7](icons.md#ico-7)), so that element is
  no conflict; an unchanged side therefore keeps such a text byte for byte
  (M1), and a change to the element on the other side is a conflict. An
  element whose icon no side's icon set held is left as it is.
- **An icon set without icons has no name:** the export writes none
  ([ICO-6](icons.md#ico-6)), so a merged icon set whose palettes are both
  empty but whose `name` is not empty conflicts under `/iconSet/name`, for
  example a new name on one side against the removal of every icon on the
  other.
- **The palette order** ([ICO-3](icons.md#ico-3)) of each dictionary is the
  order of the side that reordered the icons it shares with the base, or the
  draft's when neither or both did alike. The other side's new icons go
  after the icon that precedes them on that side, or first. An icon appended
  outside therefore goes after the icon it followed there, not to the end of
  the draft's new order. Two different reorderings conflict under the
  dictionary's path, for example `/iconSet/actors`.
- **Unknown fields on every level** (envelope, `domainStory`, `scope`,
  `iconSet`) merge by key, each as one value.
- **What a conflict names:** an element by its id, every other value by the
  JSON Pointer to its field (`/domainStory/title`,
  `/domainStory/scope/granularity`, `/iconSet/name`,
  `/iconSet/actors/Person`, `/origin` for an unknown envelope field), each
  once, in code-point order. A key and an icon name may hold any
  character, so the pointer writes `~` as `~0` and `/` as `~1` and keeps
  dots: the unknown envelope field `domainStory.title` is
  `/domainStory.title`, apart from the title. An element id that is empty
  or begins with `/` or `~` gets a `~` before it, so no element is named
  like a field. Two different conflicts never share a name
  ([ARC-12](architecture.md#arc-12)). The domain names a conflict through
  `story/domain/mergeConflictName.ts`, whose `MergeConflictName` only the
  spellings in `shared/domain/derivedIdentifier.ts` make. The merge
  reports every conflict it finds, not only the first.
- **Reading.** The merge reads each text as the collaborative client's import
  accepts it, connections the import drops apart, and only in the EGN 4.0.0
  shape its export writes. A text that is not JSON, that the import rejects,
  one nested more than 1,000 levels deep ([DOC-4](#doc-4)) included, or
  that has another shape is a `MergeConflictError` without ids; its
  message says why. Whether the import rejects a text is asked of
  `assertImportable` in `story/domain/storyDocumentPreparation.ts`, which
  throws where preparing the story document for the import throws; the
  merge itself never repairs. The merged document is written by the
  canonical writer ([DOC-5](#doc-5)).
- **Layers.** The policy is a pure domain function, `mergeStoryDocuments` in
  `story/domain/storyDocumentMerge.ts`, from three parsed story documents to
  the merged document or the conflicting ids. The adapter
  `mergeDomainStoryText` in `modeler/infrastructure/collaborative/` reads the
  texts, calls it, writes the canonical text and throws the contract's
  error ([API-4](public-api.md#api-4)).

**Rejected alternatives.**

- **Field paths with keys joined by `.`:** readable, but a key may hold a
  dot, so an unknown field and a nested field, or an element id and a
  field, shared one name.
- **Merge an element field by field:** a move and a new label would both be
  kept, but a field of one element often depends on another (a move rewrites
  the waypoints of its activities), and the contract's laws name the element
  as the unit of a conflict.
- **Drop the connection, or move the member, whose end the other side
  removed:** that is the import's repair, and it loses what the user drew
  without asking.
- **Renumber activities that share a sequence number:** the merge would
  change activities that neither side touched, and sequence numbers can be
  shared on purpose ([parallel activities](../../GLOSSARY.md)).
- **Order a palette by the contract's `mergeItemsById` helper:** the
  helper lives in a package the domain may not import
  ([ARC-1](architecture.md#arc-1)). It also lets the outside's order lead
  whenever the outside's list differs from the base at all, so an icon
  appended outside would drop the draft's reordering, and it settles two
  different reorderings for the outside without a conflict. The rule here
  places new icons as the helper does, but compares only the order of the
  icons a side shares with the base.
- **Put new icons last:** this ignores where the side placed them.
- **Let a reference stay unresolved only where a side holding the element
  already left it so:** this misses an end that only the merge resolves.
  The import then keeps that connection and checks the geometry its side
  never drew, so it can reject the merged text.
- **Import the merged text and conflict when that throws:** a parse error
  names no element, and a conflict without ids means a text that does not
  parse (M4).
- **Merge legacy-shaped texts by converting them first:** a merge would then
  rewrite a text that neither side changed in that way, and the contract
  passes only the client's own export.

**Consequences.**

- A host gets a merged text whenever the two sides touched different
  elements, metadata values or icons, and a `MergeConflictError` naming what
  to resolve otherwise.
- A merged text never makes the import drop a connection that the import
  of a side holding it as merged kept, or keep one it dropped. Every text a
  client exports resolves each of its references, so the import that
  follows a merge of such texts returns no warning, and its export returns
  the merged bytes.
- Geometry is not reconciled: a connection one side added to an element the
  other side moved keeps the docking points its side drew, as an import
  keeps the geometry a file states ([DOC-2](#doc-2)).
- A merge can leave two activities with the same sequence number that
  neither side meant as parallel activities; the user sees them and can
  renumber.
- The `egon-core/document` entry exports the merge for hosts without a
  canvas, and the `egon-core/collaborative` entry the same function together
  with the facade ([API-4](public-api.md#api-4)), and `docs/Client.md` describes it
  for hosts.
