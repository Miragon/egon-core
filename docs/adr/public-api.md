# Public API

The contract hosts build on: what egon-core exports, how its events behave,
and how its operations treat the model.

## <a id="api-1"></a>API-1 — `EgonClient` plus types is the frozen public surface

- Status: accepted
- History: 2026-07-20 `EgonClient`, `EgonPlugin` and deprecated services
  exported (ADR 0002); 2026-07-22 frozen to `EgonClient` plus types (ADR 0010);
  2026-07-28 first widening, `import.repaired` (ADR 0017); 2026-09-15
  `egon-core/icons` entry (ADR 0039); 2026-12-02 `ModelerPort` split into
  role ports, the color-picker bridge made internal and kept off the public
  types, and exported type names frozen, because a host test double had to
  implement the internal bridge; 2026-12-04 `IconPort`'s icon-set edits
  join the edits that `story.changed` reports ([ICO-6](icons.md#ico-6));
  2026-12-07 `egon-core/collaborative` entry with its own frozen lists,
  because the collaborative-modeler facade is published
  ([API-4](#api-4)); 2026-12-21 four public names follow the glossary
  ([FND-4](foundations.md#fnd-4)) in a release that was breaking already:
  `ReplayState.sequenceNumber`, the `starterIcons` export,
  `EgonClientConfig.initialIconSet`, and `label` and `originalLabel` on
  `LabelEntry` and `LabelRename`; 2026-12-27 `alignToOrigin` left
  `EgonClient` and `ViewportPort`, because the core no longer aligns the
  story ([EDT-1](editor-features.md#edt-1)); 2026-12-27
  `egon-core/document` entry with its own frozen lists, because a host
  without a canvas needs the text merge and every other entry that has it
  loads the whole editor; 2026-12-27 that entry exports
  `newStoryDocumentText` and the type `IconSetData`, because a host that
  creates a file had to restate the canonical text of an empty story;
  2026-12-27 that entry exports `checkStoryDocumentText`, the class
  `StoryDocumentRefusal` and its types, because a host that explains why a
  file does not open had to mirror the import's validation; 2026-12-27
  `EgonClient.create` no longer takes the color-picker bridge from the
  core's own specs, because the editor engine wires the picker
  ([ARC-6](architecture.md#arc-6)) and its specs cover it
- Enforced by: architecture rule G (specifiers, runtime values, type names,
  no star re-exports, for each entry; only the collaborative and the
  document entry reach `@miragon/modeler-api`; what the document entry
  loads); the plain-Node journey of `yarn test:package`; the demo's ESLint import restrictions and the package
  journey's host-double type check ([TST-3](testing.md#tst-3))

**Context.** After the extraction the package also exported `EgonPlugin` (the
diagram-js module) and six service classes for "advanced integrations". No
host used them: the VS Code webview host imports only `EgonClient` and its
types. Keeping `EgonPlugin` public would have frozen the whole
`modeler/infrastructure` type surface, and the core still needs deep
refactors there.

`ModelerPort` then grew to 34 methods: document I/O, visual export, labels,
replay, viewport, event pairs and the internal color-picker bridge
([EDT-2](editor-features.md#edt-2)). Because it is the type of
`EgonClientPorts.modelerPort`, every host test double had to implement that
bridge.

**Decision.**

- `src/index.ts` is the main entry. It exports `EgonClient`, port and
  wire-format **types**, and the runtime values `DomainPurity`,
  `Granularity_Goal`, `Granularity_Grain`, and `PointInTime`. It exports
  nothing else: no `EgonPlugin` and no services.
- `egon-core/icons` (`src/icons.ts`) is a secondary, data-only entry that
  exports only `starterIcons` ([ICO-5](icons.md#ico-5)). The main entry must
  not reach it.
- `egon-core/collaborative` (`src/collaborative.ts`) is a secondary entry for
  the collaborative-modeler facade ([API-4](#api-4)). Its specifiers, runtime
  values (`createCollaborativeModeler`, `mergeDomainStoryText`,
  `DOMAIN_STORY_NOTATION`) and type names are frozen like the main entry's,
  with no star re-exports. Unlike the main entry, it may name the
  infrastructure module of its factory, because the facade constructs its
  engine at once.
- `egon-core/document` (`src/document.ts`) is a secondary entry for hosts
  without a canvas, such as the extension side of an editor, a server or an
  agent: data and functions over the text of a story document. Its runtime
  values are `mergeDomainStoryText`, the same function the collaborative
  entry exports, so a host that already imports it there changes nothing,
  `newStoryDocumentText` ([DOC-5](documents.md#doc-5)),
  `checkStoryDocumentText` and the class `StoryDocumentRefusal`
  ([DOC-2](documents.md#doc-2)). Its types are `IconSetData`, which
  `newStoryDocumentText` takes, the main entry's type of the same name, and
  `StoryDocumentRefusalReason`, `StoryDocumentPath` and
  `StoryDocumentPathStep`, which a refusal carries.
  It loads in plain Node without a bundler, so it reaches domain files,
  the merge's adapter and `@miragon/modeler-api` only: no diagram-js, no
  Preact, no name that only a page has, no stylesheet, and like the icons
  entry no side effect at import time. Its lists are frozen like the main
  entry's.
- The reason codes of a refusal and the shape of its path are public
  surface: renaming a code, giving it another meaning or removing it is
  breaking. A new code is not, so a host treats a code it does not know as
  a refusal it shows by its message. The codes are `invalid-json`,
  `unrecognized-format`, `nested-too-deep`, `groups-nested-too-deep`,
  `not-an-object`, `not-a-string`, `empty-string`, `not-a-boolean`,
  `not-an-array-of-strings`, `not-a-finite-number`, `not-positive`,
  `position-out-of-range`, `duplicate-element-id`, `reserved-element-id`,
  `unsupported-element-type` and `too-few-waypoints`;
  `docs/Client.md` says what each means. The message is for a person to
  read and may change.
- Only the collaborative and the document entry may reach
  `@miragon/modeler-api`; neither the main entry nor the icons entry may,
  also not through a dynamic `import()`.
- The `exports` and `files` fields in `package.json` are locked to these
  four entries plus `style.css`
  ([REL-1](release-and-distribution.md#rel-1)).
- `EgonClient.create(config, additionalModules)` is the escape hatch for
  custom diagram-js modules. It does not make internal event names or model
  objects part of the contract.
- The port types are the seam for host test doubles, passed as
  `EgonClient.create(config, additionalModules, ports)`. `ModelerPort` is the
  sum of five role interfaces plus `destroy()`: `StoryDocumentPort` (import,
  export, `story.changed`, `import.repaired`), `VisualExportPort`,
  `ViewportPort`, `LabelDictionaryPort` and `ReplayPort`. `IconPort` is the
  sixth role. All six are exported. The roles group methods by what a host
  asks for; `EgonClient.create` still takes the whole `ModelerPort`.
- Each role carries the events it raises for its own requests, except
  `story.changed`: it reports every edit to the story, whichever role makes
  it. `renameLabels` (`LabelDictionaryPort`) and the icon-set edits of
  `IconPort` ([ICO-6](icons.md#ico-6)) edit the story, so a double of those
  roles also needs `StoryDocumentPort`'s `story.changed`. `ViewportPort`
  never edits the story ([EDT-1](editor-features.md#edt-1)).
- The color-picker bridge, `ColorPickerBridgePort`, is internal: it is not
  part of `ModelerPort`, not exported, and not on `EgonClientPorts`. A client
  created with `ports` opens no color picker
  ([EDT-2](editor-features.md#edt-2)).
- The barrel imports deep type paths, so it never pulls a feature's didi module
  into the package entry. Pulling one in would defeat lazy adapter loading.
- Widening is allowed only as a deliberate act: record a decision here and
  edit the frozen lists of the entry in `architecture.spec.ts`: specifiers,
  runtime values and type names. A type added on a specifier that is already public is a
  widening too. A new `EgonClient` method does not touch the frozen lists,
  but it still needs a decision when it creates a new host-facing contract.
- `EgonClient` has no test hooks. Tests use the same contract as hosts.

**Rejected alternatives.**

- **Keep `EgonPlugin` and the deprecated services exported:** no host used
  them, and keeping them would freeze the infrastructure types. Adding an
  export back later is non-breaking. Removing one is breaking.
- **One `ModelerPort` with the bridge inside:** every host test double would
  keep implementing an internal protocol that it can never drive correctly.
- **A separate port for all events:** the `on*`/`off*` pairs would leave the
  requests they answer, and the port would split along a different line than
  the `EgonClient` methods it backs.
- **Export `ColorPickerBridgePort`:** it would freeze the internal protocol
  that EDT-2 replaced with the provider contract.
- **Make `egon-core/collaborative` load in plain Node instead of adding an
  entry:** its factory constructs the editor at once, so the entry needs
  diagram-js at its top. Loading the engine lazily would make `attachTo`
  asynchronous, which the contract does not allow.
- **Export the text merge from the main entry:** every `EgonClient` host
  would get the contract package ([API-4](#api-4)).
- **A package of its own for the document text:** the merge and the import
  share the domain layer, so two packages would have to be released and
  pinned together.
- **An optional `colorPickerBridge` on the public `EgonClientPorts`:** the
  emitted declarations would carry the bridge type, so a host could name it as
  `NonNullable<EgonClientPorts["colorPickerBridge"]>`, implement it, and turn
  the internal protocol into a contract no frozen list sees.

**Consequences.**

- The API is small, and it changes only through review of a frozen list.
- A host test double implements only the roles of `ModelerPort` and
  `IconPort`. It can be assembled from one part per role, but it is passed
  whole: no API accepts a single role.
- Rule G freezes type names, not shapes. A change to a member of an exported
  port is caught by review and by the package journey's host-double type check.
- Splitting the port was breaking for hosts that implement
  `EgonClientPorts` (minor bump under 0.x). Migration: delete the six
  color-picker methods (`onColorPickerRequested`, `onColorPickerClosed`,
  `offColorPickerRequested`, `offColorPickerClosed`, `confirmPickedColor`,
  `cancelColorPicker`) from the double. A class that keeps them still
  compiles; an object literal typed as `ModelerPort` fails the excess-property
  check until they are gone. Code that called them through a `ModelerPort` no
  longer compiles.
  A host that tested its `ColorPickerProvider` through injected ports now
  tests it with a client created without ports. Hosts that create a client
  without ports see no change.
- Below 1.0, a breaking change is accepted when a decision justifies it, and
  it ships without a compatibility shim. Examples are the document shape
  ([DOC-1](documents.md#doc-1)), the icon registry methods
  ([ICO-3](icons.md#ico-3)), and the color-picker protocol
  ([EDT-2](editor-features.md#edt-2)). Release Please bumps the minor version
  for these ([REL-2](release-and-distribution.md#rel-2)).
- Public names follow the glossary ([FND-4](foundations.md#fnd-4)). A public
  name that departs from it is renamed in the next release that is breaking
  for another reason, so that hosts migrate once, and without an alias,
  which would keep the old name public. The release after 0.5.0 renamed
  `ReplayState.activityNumber` to `sequenceNumber`, the `defaultIcons` export
  of `egon-core/icons` to `starterIcons`, `EgonClientConfig.defaultIcons` to
  `initialIconSet`, and `name` and `originalName` on `LabelEntry` and
  `LabelRename` to `label` and `originalLabel`. Migration: rename the field,
  the import and the option; the values and the file format are unchanged.

## <a id="api-2"></a>API-2 — Host events are a closed, typed set with idempotent subscriptions

- Status: accepted
- History: 2026-07-28 `import.repaired` added (ADR 0017); 2026-09-05
  subscriptions made idempotent (ADR 0018) and unknown names rejected (ADR
  0019); 2026-09-11 `labels.changed` and `replay.changed` added (ADRs 0032, 0034);
  2026-12-02 routing moved into a route table typed over `EgonEventMap`;
  2026-12-04 `story.changed` also reports icon-set edits that change the
  story document, debounced together with commands
  ([ICO-6](icons.md#ico-6))

**Context.** `EgonClient.on()` and `off()` delegate to adapters, which wrap
host callbacks before subscribing them on the diagram-js event bus. Two
problems followed:

- Registering one callback twice left two live wrappers, and only one could be
  removed. The result was duplicate deliveries, debounce timers nothing could
  reach, and callbacks that fired after `off()` or `destroy()`.
- An unknown event name did nothing, so a misspelled subscription looked
  successful.

**Decision.**

- The events are exactly `story.changed`, `viewport.changed`, `icons.changed`,
  `labels.changed`, `replay.changed`, and `import.repaired`, typed by
  `EgonEventMap`. `on()` and `off()` throw
  `TypeError("Unknown Egon event: …")` for any other name, so JavaScript hosts
  get the same protection as TypeScript hosts.
- `story.changed` reports every change of the story document: a command, an
  undo or a redo, and an icon-set edit (`loadIcons`, `addIcon`,
  `removeIcon`, `setIconOrder`) that changes the icon set the export writes
  ([ICO-6](icons.md#ico-6)). Such an edit fires `icons.changed` as well. A
  burst of commands and icon-set edits is delivered as one debounced
  `story.changed`.
- A subscription is keyed by callback identity plus event name. Duplicate
  `on()` calls are ignored before anything is allocated. A single `off()`
  removes the subscription and cancels any pending debounced delivery. The
  same callback registered for different events counts as separate
  subscriptions.
- Payloads are detached public data, such as ids and snapshots. They never
  contain internal model objects.
- `import.repaired` is not debounced. An import fires it at most once, and the
  host must receive it before `import()` returns. Otherwise the host could
  offer a save that overwrites the original file.

**Rejected alternatives.**

- **Reference-count duplicate registrations:** hosts would have to balance
  every repeated `on()` across rerenders.
- **Throw on duplicate registration:** this turns harmless repeated setup into
  a failure.
- **Replace the wrapper on each registration:** this discards a legitimate
  delivery that is already pending.
- **Return a success flag for unknown names:** this changes the `void`
  contract, and callers can ignore the flag.
- **Accept arbitrary event names:** this widens the API and leaks
  infrastructure naming.

**Consequences.**

- Repeated setup cannot multiply deliveries, and one `off()` is always enough.
- A host that relied on getting duplicate deliveries from one callback must
  register separate functions.
- The runtime allowlist is a route table typed over `EgonEventMap`, so the
  compiler keeps the two aligned. Only the table's own keys are events, so an
  inherited name such as `toString` is rejected too. Routing and rejection
  tests guard this.
- Event payloads are part of the compatibility surface. Adding a field is
  safe; renaming one is a breaking change.

## <a id="api-3"></a>API-3 — Operations are host-neutral and explicit about side effects

- Status: accepted
- History: 2026-07-23 no hidden alignment on export (ADR 0011); 2026-09-08
  export is read-only (ADR 0025); 2026-09-11 host-neutral export, label and
  replay primitives (ADRs 0030–0034); 2026-12-04 a host's view change never
  commits what the user has open ([EDT-7](editor-features.md#edt-7)); 2026-12-04 icon-set edits change the
  story document and fire `story.changed` without an undo step
  ([ICO-6](icons.md#ico-6)); 2026-12-09 an unknown icon category is
  rejected by every icon method, because `addIcon("actors", …)` added a
  work object without an error; 2026-12-10 reads and icon-set edits no
  longer speak of a dirty state of the core, because the core keeps none
  ([API-6](#api-6)); 2026-12-27 `fitToScreen()` no longer moves the story
  ([EDT-1](editor-features.md#edt-1))

**Context.** The documented save pattern is
`on("story.changed", () => export())`, so a hidden model write on a read path
would fire `story.changed` again after every save and mark the host's
document unsaved. Hosts run in webviews
where `Blob` and download APIs differ, and they own their UI. UI or scheduling
inside the core would collide with the host's.

**Decision.**

- Reads never write. `export()`, `exportSVG()`, `exportPNG()`, and every
  `get*` call leave the model and the undo history unchanged and fire no
  `story.changed`. They return detached snapshots.
- Model changes that the host asks for are explicit calls. Each runs as an
  undoable command and fires `story.changed`, for example `renameLabels()`.
  The core never makes these changes implicitly.
- A view change the host asks for (`setViewport()`, `fitToScreen()`) is no
  story change. It never commits the label editor or
  the activity popup the user has open, and leaves it open with its input
  ([EDT-7](editor-features.md#edt-7)).
- A method that takes one of a closed set of names throws a `TypeError`
  for any other value before it changes anything, so JavaScript hosts get
  the protection TypeScript hosts have: an event name ([API-2](#api-2)),
  an icon category (`addIcon`, `removeIcon`, `hasIcon`, `setIconOrder`:
  `TypeError("Unknown icon category: …")`) and a label category
  (`renameLabels`). A misspelled value never falls through to another
  category.
- Icon-set edits (`loadIcons`, `addIcon`, `removeIcon`, `setIconOrder`) are
  explicit calls too. One that changes the story document fires
  `story.changed`, but it adds no undo step: undo and redo pass it by, and
  undoing every command afterwards leaves the edit in the story document
  ([ICO-6](icons.md#ico-6)).
- The core provides host-neutral building blocks and leaves presentation,
  scheduling, and persistence to hosts:
    - exports return bytes, not `Blob`s or downloads
    - replay controls are synchronous, and the host runs the timers
    - labels and icons come as snapshots, and the host builds the dialogs

    Hosts own drafts, filtering, and cancellation before a change is committed.

- Operations are synchronous where possible (`import()`, replay, label
  renames). Work that is asynchronous by nature, such as PNG rasterization,
  accepts an optional `AbortSignal`. The facade adapts the signal to a
  framework-free cancellation port. A document replacement or `destroy()` also
  cancels the work.
- The only UI the core ships is the color picker. It is a replaceable default
  behind a provider contract ([EDT-2](editor-features.md#edt-2)).

**Consequences.**

- Hosts can save on `story.changed` without loops. A host that
  aligns the story with a module of its own
  ([EDT-1](editor-features.md#edt-1)) does so before saving or exporting,
  not in reaction to the event.
- Hosts that save on `story.changed` save icon-set edits too. A host that
  wants to take one back re-applies the earlier icon set; undo does not.
- Hosts write more glue code: timers for replay, dialogs for renames, and file
  handling for exports.

## <a id="api-4"></a>API-4 — The collaborative-modeler contract is a second facade on its own entry

- Status: accepted
- History: 2026-12-02 decided; 2026-12-04 the facade's reading of the
  contract options `fitOnImport`, `freeArea` and `undoRedoKeys` recorded,
  because the contract leaves the post-import fit with a free area to the
  renderer; 2026-12-07 the text merge function named
  `mergeDomainStoryText`, because it landed inert with its policy in
  [DOC-7](documents.md#doc-7); 2026-12-07 the facade's import queue
  recorded, because the contract recommends since 1.6 that an import from
  a listener waits until the user action has finished and that imports
  keep their call order; 2026-12-07 the facade's destroy from a listener
  recorded, because the contract recommends since 1.6 that a host may
  destroy the client from any listener while the user's input or a method
  of the contract runs; 2026-12-07 the exact pick of the `extensions`
  object, the engine it is served from, its behaviour before the client is
  attached, while an import runs and after `destroy()`, and what a host
  reads again after a content change or an import recorded, because the
  extensions were built; 2026-12-07 how the elements surface and the
  content bounds map the notation for hosts recorded (which elements are
  listed, their names and order, the box rules, the content bounds, the
  reveal in a hidden host and the selection an import reports), because
  the client exposes them; 2026-12-07 what the interaction surface reports
  recorded (which drags count, that a pan and an armed tool never do, and
  what a drop, a cancel, an import and a destroy report), because the
  client exposes it; 2026-12-07 the entry's module and its exported names
  recorded, and the condition for publishing it stated as the conformance
  level, because the entry was built; 2026-12-07 accepted, because the
  conformance kit's allowlist holds only the read-only viewer and the
  appearance surface; [API-1](#api-1), [ARC-2](architecture.md#arc-2) and
  [REL-1](release-and-distribution.md#rel-1) name three entries;
  2026-12-09 `EgonClient` after `destroy()` refers to [API-5](#api-5),
  because it now refuses every call as the facade does; 2026-12-27 a story too
  large for a fit keeps the view, because the fit made a committed import
  reject; 2026-12-27 the text merge is exported by `egon-core/document` too,
  which therefore reaches `@miragon/modeler-api`, because a host without a
  canvas merges texts and this entry needs the editor to load; 2026-12-27 an
  import tells its extension modules its start when it runs and its end after
  its fit, because only the facade knows both moments; 2026-12-27 `freeArea`
  also says where an element goes that the user places without a pointer, and
  that such a placement is no gesture, because the contract gives the option
  that meaning and the palette now does it; 2026-12-27 one rule in the
  service layer, `ImportReports`, decides what a host hears during an import,
  because the client dropped the content changes while the engine adapter
  held back the selection, and only browser specs reached the second half;
  2026-12-27 the engine both facades run on is named: `EditorEngine`,
  because each facade assembled it itself; 2026-12-27 the client has
  `setReadOnly` and `isReadOnly`, and the extensions that change the story
  document throw while it is read-only, because the contract knows only an
  `editable` that is fixed for a client's life, and a host that reconnects or
  loses the right to edit has to keep its client; 2026-12-27 the entry
  exports the contract's read-only viewer, `createCollaborativeViewer`, which
  leaves the conformance kit's allowlist, because the lock already refuses
  every change and hosts that only show a story built a viewer themselves
- Enforced by: the conformance kit in
  `CollaborativeConformance.browser.spec.ts`; architecture rule G (the
  entry's frozen lists, and only this entry and the document entry reach
  `@miragon/modeler-api`);
  the collaborative journey of `yarn test:package`
  ([TST-3](testing.md#tst-3)); `ImportReports.spec.ts` (what a host hears
  during an import); `CollaborativeClient.spec.ts` and
  `ReadOnlyLock.browser.spec.ts` (the lock); `CollaborativeViewer.browser.spec.ts`
  (what the viewer does not put in the page)

**Context.** The other Miragon modelers implement `@miragon/modeler-api`, a
contract for collaborative editing. It passes the document as text, states
seven modeler laws (L1–L7) and five laws for its text merge (M1–M5), lists recommendations it names as candidates for laws in
its next major, and ships a conformance kit. A suite host embeds every
notation through it. Today's hosts use `EgonClient`, which takes a document
object and debounces `story.changed`. The contract does not cover icons, the
label dictionary, replay or visual export.

**Decision.**

- `egon-core/collaborative` (`src/collaborative.ts`) is a secondary entry.
  It exports `createCollaborativeModeler`, `createCollaborativeViewer`, the text merge function
  `mergeDomainStoryText` (its policy is [DOC-7](documents.md#doc-7)), the
  notation id `DOMAIN_STORY_NOTATION` and the types
  `CollaborativeClientOptions`, `CollaborativeClientWithExtensions` and
  `CollaborativeExtensions`. The contract's own types stay in
  `@miragon/modeler-api`, which a host imports them from. `@miragon/modeler-api` is an exact,
  external dependency of this entry and of `egon-core/document` only, pinned
  like every dependency ([ENG-1](engineering-practices.md#eng-1)). The main
  entry must not reach it.
- `egon-core/document` ([API-1](#api-1)) exports the same
  `mergeDomainStoryText` for a host without a canvas. It needs the contract
  package for `MergeConflictError`, which is MIT-licensed, has no runtime
  dependencies and needs no page. The merge cases of the conformance kit
  run against that entry's export.
- The facade runs on the same engine as `EgonClient`: both build an
  `EditorEngine`, the one assembly of the editor
  ([ARC-6](architecture.md#arc-6)), and an import returns to the facade what
  it read. `EgonClient` loads the engine lazily, while this entry's
  `attachTo` is synchronous and imports it statically. `EgonClient` keeps its
  behaviour unless a decision changes it.
- What the contract does not cover is reached through an `extensions` object
  on the object that `createCollaborativeModeler` returns. It is typed as a pick of `EgonClient` methods for
  icons, the label dictionary, replay and visual export. It has no
  `import`, `export`, `on`, `off` or `destroy`, so a host cannot bypass the
  facade's import queue or its change delivery:
    - The pick, named `CollaborativeExtensions`, is exactly `loadIcons`,
      `addIcon`, `removeIcon`, `getIcons`, `hasIcon`,
      `getIconConfiguration`, `setIconOrder`, `getLabelDictionary`,
      `renameLabels`, `getReplayState`, `startReplay`, `stopReplay`,
      `nextReplayStep`, `previousReplayStep`, `seekReplayStep`,
      `setReplayShowGroups`, `exportSVG` and `exportPNG`. The factory's
      return type adds it to the contract's `CollaborativeModeler` as
      `CollaborativeClientWithExtensions`. At runtime it is a frozen object
      of those methods and nothing else, so no internal object is reachable
      through it either.
    - The facade serves the pick from the `EditorEngine` it already owns. It
      holds no `EgonClient`, so there is one engine and one import path.
    - An icon-set edit that changes the story document
      ([ICO-6](icons.md#ico-6)) and a rename through the label dictionary
      are content changes: `onContentChanged` runs before the call returns,
      and `exportText` already returns the change. A rename is one undo
      step. Replay and visual export never change the story document.
    - The host events `icons.changed`, `labels.changed` and
      `replay.changed` are not offered, because the pick has no `on`. A
      host reads the icon set, the label dictionary and the replay state
      again after `onContentChanged` and after each `importText` settles:
      a command or history change stops a running replay, and so does a
      successful import, which also brings the icon set of its story
      document ([EDT-4](editor-features.md#edt-4)). The facade delivers a
      command's content change once the editor has reacted to it, so a
      replay the command stops already reads as stopped in
      `onContentChanged`.
    - A successful import cancels a pending `exportPNG`, which rejects with
      `AbortError` ([DOC-3](documents.md#doc-3)). A host that imports every
      remote change retries the export, or holds remote imports back until
      the export has settled.
    - The methods are not queued: each acts at once on the story the client
      shows, also while an import waits, which then replaces that story as
      it replaces an edit of the user's. Most of them return a value, which
      a queued call could not.
    - While an import runs, from its start until `importText` settles, a
      method that changes the story document (`loadIcons`, `addIcon`,
      `removeIcon`, `setIconOrder` and `renameLabels`) throws and changes
      nothing. Host code the import calls, such as a listener it delivers
      to, could otherwise change the story beside the import, and the
      client delivers no content change during an import (L1), so the
      host would never hear of that change. Reading the icon set and the
      label dictionary, replay and visual export stay allowed, as they
      never change the story document.
    - While the story is read-only, the same five methods throw and change
      nothing. So `exportText` cannot change under the lock except through
      an import.
    - Before the client is attached and once it is destroyed, also by a
      listener while the canvas waits for its teardown, every method throws
      and changes nothing; the two visual exports reject instead, as they
      return a Promise. `EgonClient` follows the same rule after
      `destroy()` ([API-5](#api-5)). The facade's own `exportText` and
      `setViewState` throw after `destroy()`, and the extensions follow
      them.
- `setReadOnly(readOnly)` keeps the user from changing the story, or lets
  them again, and `isReadOnly()` reads it. What the user can still do is
  [EDT-11](editor-features.md#edt-11):
    - They are methods of the client, not of `extensions`: that object is a
      pick of `EgonClient`'s methods, and `EgonClient` has no lock. The
      contract knows none either; its `meta.editable` says what a client is
      for its whole life.
    - `setReadOnly` works before the client is attached, and the canvas is
      then mounted read-only. It throws once the client is destroyed, as the
      other methods do. `isReadOnly` never throws and then keeps its last
      value.
    - The lock belongs to the client, so it holds across every import,
      accepted or rejected, and in every editor session. `importText` goes
      on: what a host shares still arrives.
    - Locking ends a held gesture, which `interaction` reports as false
      before `setReadOnly` returns. It is a method of the client: a destroy
      from a listener it reaches leaves the canvas until it has returned.
    - The host is not told of the change, since it made it. Extension modules
      hear it as `dst.readOnly.changed`.
- `createCollaborativeViewer` creates the contract's read-only viewer, for a
  host that only shows a story:
    - It is the same client with `meta.editable: false`, and its story is
      read-only from the start and for good. It imports, exports, reveals and
      reports the view state, the elements and the selection like the editor.
      It allows what every read-only story allows
      ([EDT-11](editor-features.md#edt-11)), so copy, select all, zoom, pan
      and the lasso work by key.
    - `setReadOnly(false)` throws and changes nothing; `setReadOnly(true)`
      does nothing. `meta.editable` is fixed for a client's life, so an
      unlocked viewer would contradict it, and a call that did nothing would
      leave the host believing that its user can edit.
    - No palette and no context pad is in the page, rather than hidden by a
      style, so no stylesheet of a host shows them, and neither a screen
      reader nor a page search finds them. The services `palette` and
      `contextPad` stay, in elements that are never attached, because an
      extension module may register entries with them. They are put in place
      after the host's own modules.
    - It never calls `onContentChanged` and never reports a gesture, also
      not while the user draws a lasso, because the contract says so and a
      host has nothing to wait for.
    - It takes the options of `createCollaborativeModeler`, so a host can
      choose between the two with one line. `undoRedoKeys` means nothing to
      it, since those keys reach the host anyway.
    - It has the type `CollaborativeClientWithExtensions`. The extensions
      that change the story document throw, replay and visual export work.
- The client offers the contract's optional `elements` surface, with
  `bounds`, and `contentBounds()`. They map the notation for hosts as
  follows:
    - `elements` is one frozen object for the client's life, holding the
      contract's five methods and nothing else. Before the client is
      attached and once it is destroyed it knows no element, and none of
      its methods throws.
    - `list()` gives every element of the six element types once, under
      the id of its element record, so the id survives export and import.
      The canvas root is never listed, and neither is a label: the core
      draws every label inside its element.
    - An element's `name` is its label. An annotation has no label, so its
      text is its name. An element whose label or text is empty has no
      name. The contract's word `name` stays in this one mapping; the code
      says label.
    - The list follows the order the canvas holds the elements. An import
      draws the groups first, each after the group it lies in, then the
      actors, work objects and annotations and then the activities and
      annotation links, each in the order of the story document. An
      element added afterwards, also one an undo brings back, comes after
      them.
    - `bounds(id)` is in diagram coordinates and reads the live canvas: an
      actor's, a work object's, an annotation's or a group's own box, and
      the box around the waypoints of an activity or an annotation link.
      The label is no part of it. An id that is not listed, and a box that
      is not finite or has a negative size, give `undefined`.
    - `contentBounds()` is the box of what the canvas draws of the story,
      labels included, measured from the drawn layer and united with every
      element box, so an element that the drawn layer does not show, such
      as one a replay hides, still counts. A browser lays out text
      differently at each zoom, so the box is measured at the first read
      after the drawing changes and kept until it changes again: zoom and
      scroll do not move it. While the canvas has no size, as in a hidden
      host, and nothing was measured since the drawing last changed, it is
      the union of the element boxes. It is `undefined` for a story
      without elements, before the client is attached and once it is
      destroyed, and it never throws.
    - `reveal(id)` selects the element and, when the view does not show it
      with some room around it, centres it at the same zoom. It is a host's
      view change, so an open label editor or activity popup stays open
      ([EDT-7](editor-features.md#edt-7)). In a hidden host it only
      selects; the view the host set, or the fit that waits for a size,
      stays. It returns `false` for an id that is not listed. It counts as
      a method of the client: a destroy from a selection listener, or from
      a host's diagram-js module that follows the scroll, removes the
      canvas only once `reveal` has returned.
    - `selection()` gives the selected elements' ids in the order they were
      selected. `onSelection` reports every change, also the reveal of an
      element that is selected already, but not an empty selection that
      stays empty. Its deliveries are deliveries of the client's listeners,
      so an import from one waits and a destroy from one is held, as
      described below.
    - An import empties the selection
      ([ARC-8](architecture.md#arc-8)): a selection that was not empty is
      reported as `[]` once, after the import has drawn the story and
      before its Promise settles, so a listener that calls `list()` reads
      the imported elements. A text that the parser or the rehearsal
      rejects reports nothing and keeps the elements and the selection. An
      import rejected after the clear, in ARC-8's redraw or last fallback,
      shows the previous story again but, like an accepted import, reports
      the emptied selection once.
- The client offers the contract's optional `interaction` surface. The
  contract's `interaction` is what the glossary calls a gesture; the
  glossary keeps the word interaction for an open label editor or activity
  popup, which is no gesture. The property keeps the contract's name, and
  the code behind it says gesture. It reports as follows:
    - `interaction` is one frozen object for the client's life, holding the
      contract's `active` and `onChange` and nothing else. Before the client
      is attached and once it is destroyed `active()` is false, and neither
      method throws.
    - A drag on the canvas counts once its press has moved past
      diagram-js's drag threshold of 5 px: a move, a resize, a connect, a
      bendpoint or segment move, a lasso drag and a space-tool drag, also
      the drag an armed lasso, space tool or global connect starts with its
      press, and a drag that a host's diagram-js module runs on the same
      dragging service. A create from the palette, clicked or dragged,
      counts from the moment its preview follows the pointer, also while
      the preview is still over the palette. A palette entry clicked without
      a pointer places its element at once and is no gesture
      ([EDT-10](editor-features.md#edt-10)).
    - Never counted: a press that has not reached the threshold, a pan on
      the empty canvas or with the hand tool, a tool that is only armed and
      waits for its press, an open label editor or activity popup, and keys.
      An import leaves a pan and an armed tool as they are.
    - A drop reports false after its command has run and its content change
      has reached `onContentChanged`, so a host that reads the shared
      document when it hears false reads the drop. Escape reports false and
      no content change.
    - An accepted import cancels a held gesture the way Escape does, before
      it clears the canvas ([ARC-8](architecture.md#arc-8)), and reports
      false once, before its Promise settles; the release afterwards
      applies nothing. A text that the parser or the rehearsal rejects
      leaves the gesture running and reports nothing; an import rejected
      after the clear has ended it already.
    - A destroy ends a held gesture without a report, as described below.
    - Each listener hears a change once and never the same value twice in a
      row, and `active()` already returns the new value inside it. Its
      deliveries are deliveries of the client's listeners, so an import from
      one waits and a destroy from one is held.
- `ImportReports` in `modeler/service` decides what of an import a host
  hears and when. The engine adapter says what happened on the canvas and
  decides nothing about it ([ARC-3](architecture.md#arc-3)):
    - A content change is never reported while the import runs (L1).
    - The emptied selection is reported once, when the import has drawn,
      also by an import that throws after the clear.
    - The end of a gesture comes before it: the one the import cancels at
      the cancel, before the clear; the one still held on a session the
      import replaced when the import has drawn.
    - What waited is reported last, so a listener may import again or
      destroy the client.
- `createCollaborativeModeler` takes the contract's options under the
  contract's names and defaults, plus `additionalModules`:
    - `fitOnImport` (default true) fits the story into the view after every
      import. In a container without width or height, such as a hidden
      one, the fit waits until the container has a size, unless the host
      sets a view first ([ARC-6](architecture.md#arc-6)), so the committed
      import does not reject (L7). For the same reason a story too large for
      a fit keeps the view ([EDT-1](editor-features.md#edt-1)).
    - `freeArea`: given `insets`, that fit shows the story centred in the
      free rectangle the insets leave, scaled down but never zoomed in. The
      facade reads the insets and the container's size each time the fit
      runs, so a fit that waits for a size reads them once it has one. A side that is negative or not a finite number counts as no
      inset. Insets that leave no free width or height, and an `insets`
      function that throws, give the fit into the whole container; the
      error goes to the post-commit error reporter, because the import has
      committed and must not reject (L7). Given only `center`, the fit is
      the one without the option. The fit geometry is a domain rule.
    - `freeArea` also says where an element goes that the user places from
      the palette without a pointer: to the point `center` gives, or to the
      centre of the rectangle `insets` leave, read as the fit reads them
      ([EDT-10](editor-features.md#edt-10)). The facade asks the host at each
      such placement, in every editor session of that client, also one an
      import promoted. A `center` that gives `undefined`, no point with two
      finite coordinates or a point the view does not show counts as none,
      and so does a function that throws, whose error goes to the post-commit
      error reporter; the element then goes to the centre of the view, so a
      host's mistake never keeps the user from placing it. A host without
      types that gives both forms gets its `center`, and its insets when
      that counts as none.
    - `undoRedoKeys` (default true): `false` leaves the keys the canvas
      binds to undo and redo (Cmd/Ctrl+Z, Cmd/Ctrl+Shift+Z, Cmd/Ctrl+Y and
      Cmd/Ctrl+Shift+Y, also matched by physical key on other layouts) to
      the host, neither prevented nor stopped, in every editor session of
      that client. All of them go, so the history is never split between
      canvas and host. Every other key binding stays, and a label being
      edited keeps its own undo either way.
- The facade's import queue decides when an `importText` runs:
    - An import at rest runs within the call, as today.
    - An import called during a delivery of the client's listeners, which
      asking the host for its `freeArea` counts as, or while an earlier
      import waits or runs, waits. It runs in a later task,
      once the user action that the delivery belongs to has finished. Every
      diagram-js input handler is synchronous, so a later task comes after
      the whole action, including the steps it runs within the same
      dispatch. A step that an action leaves to a later task of its own,
      such as the label editor's deferred focus, may run after a waiting
      import. The glossary keeps such a step out of the user action, while
      the contract counts it in.
    - Waiting imports run one per task, in call order. The text is parsed
      when the import runs, so the Promises settle in call order, including
      a rejected one. A Promise settles after its import and the fit that
      follows, and the next import starts only after that. A rejected
      import does not stop the queue.
    - An import fires `import.render.start` when it runs, not when
      `importText` is called, and before it parses the text. It fires
      `import.done` after its fit and before its Promise settles
      ([ARC-10](architecture.md#arc-10)). An `importText` from a listener of
      either waits like any other. In a container without a size the fit
      still waits when `import.done` fires.
    - A destroy rejects every import that still waits. While an import
      runs, those rejections come after it has settled, so the call order
      holds.
    - The client has one owner for the facts that its deliveries and its
      methods read: that a delivery of its listeners or a method of the
      client is on the stack, and that it is closed. Every listener set
      delivers through that owner. The import queue closes with it in the
      same `destroy()`; the queue's own closed state only serves its rule
      that nothing is handed out afterwards.
    - `createCollaborativeModeler` supplies the task as a message task per
      client, not a timer, because browsers throttle chained timers in
      hidden tabs, and collaborative hosts still import there.
    - `EgonClient.import` and `ImportTransaction` stay synchronous
      ([ARC-6](architecture.md#arc-6)); the queue sits above them.
- A host may destroy the client from any of its listeners, also while the
  user's input runs (a drag's start, a drop, an Escape) or inside a method
  of the client that reaches the host's code:
    - `destroy()` closes at once. It clears every listener set, so no
      listener is called afterwards, also not a later one of the same
      delivery, and it rejects every waiting import.
    - It removes the canvas at once when no delivery and no method runs.
      Otherwise it removes it in a later task, in a task of its own,
      through the same next-task port as the import queue: diagram-js
      reads the drag again after the listeners of its start and goes on
      with a drop after its change listeners, so a canvas removed inside
      the listener throws from the user's input. `importText` counts as
      such a method. Asking the host for its `freeArea` counts as a
      delivery, because a fit that waited for a size and a placement without
      a pointer run outside every method and go on after the host has
      answered: an import requested there waits, and a destroyed client is
      not asked again.
    - An `importText` that called the listener which destroyed the client,
      while it drew the story, rejects, also once it has drawn, and skips
      the fit. The contract puts that rejection outside L7, because the
      client is gone. One whose `import.render.start` listener, in an
      extension module, destroyed the client rejects before it parses the
      text. One destroyed from an `import.done` listener has committed and
      resolves.
    - A destroy from the `freeArea` insets leaves the running import to
      resolve: the insets are no listener, so the contract's rejection does
      not cover them, and the import has committed before the fit reads
      them, so a rejection would break L7. The fit still runs on the canvas
      that is removed after it.
    - An error of a teardown in a later task goes to the client's teardown
      error reporter, also an error that the canvas's own cleanup catches,
      such as a failing `diagram.destroy` listener of a host's module.
      `createCollaborativeModeler` writes it to the console only and never
      raises it on the window: no host call is on the stack to throw to,
      and the contract counts an error on the window after such a destroy
      as one that escaped from the user's input. A teardown at once keeps
      the post-commit error reporter, as `EgonClient`'s does. A second
      `destroy()` does nothing.
    - A held drag ends through diagram-js's own cancel when the canvas is
      removed; the host hears nothing of it, because the listeners are
      already cleared.
- Conformance level: the laws and the recommendations. The contract's
  conformance kit runs in the browser tier as the acceptance test, and its
  merge cases (M1–M5) in the unit tier. Skip and advisory results fail the
  run, except for one allowlist of cases not yet met. Like the architecture
  rules ([ARC-2](architecture.md#arc-2)), the allowlist only shrinks.
- The facade landed as inert code. Its entry is published only once the
  conformance kit's allowlist holds nothing but the appearance surface. That
  is not part of this level, and the client does not offer it.

**Rejected alternatives.**

- **New exports on the main entry:** every `EgonClient` host would pull in
  the contract dependency and its surface.
- **Expose the whole `EgonClient`:** `client.import()` would bypass the
  facade's import queue and its synchronous change delivery.
- **Laws only:** the import path would have to be reworked when the
  recommendations become laws.
- **Include the appearance surface in this level:** it is separate work with
  its own value; it does not block conformance. The read-only viewer was left
  out for the same reason until the lock existed. With it, a viewer is that
  lock set for good and two services without an element in the page.
- **A viewer built from fewer diagram-js modules:** it would load less, but
  the editor's services depend on one another, an extension module that works
  in the editor would fail in the viewer, and a second assembly would have to
  be kept in step with the first.
- **A viewer that can be unlocked:** a host that edits now and then creates
  the editing client and locks it.
- **Offer the lock on `EgonClient` too:** no host of it asked for one, and a
  method there is frozen API ([API-1](#api-1)).
- **Defer every import, also one at rest:** an import at rest has no
  user action to wait for. Running it within the call keeps the story
  unchanged by a rejected text before the call returns, as `EgonClient`
  does.
- **Wait for the end of the running command or drag in diagram-js:** only
  private command-stack state marks the end of an undo or a redo. A held
  drag must not hold an import either, because an accepted import cancels
  it (L1).
- **Run waiting imports in a microtask:** a microtask runs right after the
  drop's own listener, before the host's listeners for the same release
  have run.

**Consequences.**

- A suite host embeds Domain Storytelling like every other notation.
- Two facades share one engine, so every engine change is checked against
  both: `EgonClient`'s specs and the kit.
- The package depends on a second Miragon package, which is MIT-licensed;
  this package stays GPL-3.0-or-later ([FND-2](foundations.md#fnd-2)).
- A contract major that turns recommendations into laws needs little new
  work.

## <a id="api-5"></a>API-5 — A destroyed client refuses every call but `destroy()`

- Status: accepted
- History: 2026-12-09 decided, because a call after `destroy()` reached the
  torn-down ports and failed with unrelated DOM errors or changed the dead
  editor session silently
- Enforced by: `EgonClient`'s lifecycle specs, one case per public method

**Context.** `destroy()` tears down the editor session and both ports, but
the client object stays in the host's hands. Before this decision a later
call reached the torn-down ports: `import()` failed with a DOM
`NotFoundError`, `setViewport()` and `startReplay()` with unrelated
`TypeError`s, and `renameLabels()`, `loadIcons()`, `addIcon()` and `on()`
acted on the dead command stack or injector without any error. Only the
visual exports rejected, with `Error("EgonClient has been destroyed")`.

**Decision.**

- After `destroy()`, every public method of `EgonClient` except `destroy()`
  throws `Error("EgonClient has been destroyed")` before it reaches a port,
  and changes nothing. That holds for reads (`export()`, `getIcons()`,
  `getViewport()`, …), edits, replay controls, and `on()` and `off()`.
- `exportSVG()` and `exportPNG()` return a Promise, so they reject with the
  same error instead of throwing.
- `destroy()` stays idempotent: a second call does nothing and never
  throws.
- The collaborative facade keeps its own rules for the time before attach
  and after destroy ([API-4](#api-4)); its engine reaches the adapters, not
  `EgonClient`.

**Rejected alternatives.**

- **Ignore calls after `destroy()`:** a getter would have to invent a
  return value, and a host bug, such as a timer that outlives its client,
  would stay invisible.
- **Leave it to the ports:** the error a host sees would depend on which
  diagram-js service the call reaches first, and some calls would succeed
  on the dead session.
- **Let `off()` pass after `destroy()`:** a host that unsubscribes in its
  own teardown after destroying the client would not need to order the two
  calls. Rejected for one rule without exceptions; `destroy()` already
  clears every subscription, so a host has no reason to call `off()`
  afterwards.

**Consequences.**

- A host that calls the client after destroying it gets one clear error,
  whatever the call.
- A host whose teardown calls `off()` after `destroy()` must call `off()`
  first or drop the call.
- A host test double behind `ports` need not handle calls after its
  `destroy()`: the client never makes them.

## <a id="api-6"></a>API-6 — The host tracks whether its story document is saved; the core keeps no dirty flag

- Status: accepted
- History: 2026-12-10 decided and accepted: the core's dirty flag was
  removed, because no host could read it and its meaning was not "saved"
- Enforced by: `IconSetEdits.browser.spec.ts`, `GroupRemoval.browser.spec.ts`
  and `ActivityDirectionPersistence.browser.spec.ts` (`story.changed` for
  icon-set edits, removals and a change of direction),
  `UndoRedoSymmetry.browser.spec.ts` (the export after undo and redo, equal
  by value)

**Context.** The core kept a dirty flag per editor session: set by every
command on the undo history, by an icon-set edit and by three context pad
actions, cleared by an import, and carried across a story drawn again after
a failed import. It was not part of `EgonClient` or the collaborative
facade, so no host could read it. Its "clean" meant "nothing changed since
the editor session began", not "matches the last save": only the host
knows when it saved. The hosts track saved state themselves: the VS Code
host through its editor document, which `story.changed` feeds; the
collaborative modeler has no local save; a web app can compare `export()`
with what it saved last.

**Decision.**

- The core keeps no saved or unsaved state. Whether a story document is
  saved is the host's to track.
- The core offers what a host needs for that: `story.changed` for every edit
  of the story document, a command, an undo, a redo or an icon-set edit
  ([API-2](#api-2), [ICO-6](icons.md#ico-6)), and an `export()` that is
  equal by value again once undo takes the story back to an earlier state,
  so a host can compare it with the story document it saved last. Equal by
  value means the same fields and values; the keys of an object may come
  back in another order, so a host compares parsed documents, not their
  serialized text. A host that only marks its document unsaved on
  `story.changed` cannot tell when undo takes the story back to the saved
  state; the comparison can.
- A save marker in the public API can come later, as an addition, when a
  host needs one. It then has to mean "matches what the host saved", which
  only the host can tell the core.

**Rejected alternatives.**

- **Expose the flag as `isDirty()` with a `dirty.changed` event, and add
  `markSaved()`:** the core would hold state that only mirrors what the host
  already knows, the flag would need a host call on every save to mean
  "saved", and an undo back to the saved state would still have to be
  compared by export, because an icon-set edit is not on the undo history.
  No host asked for it, and an addition later is not a breaking change.
- **Keep the flag inert inside the core:** code that looks like domain state
  misleads readers, and its meaning ("changed since the editor session
  began") would invite a host to read it as "unsaved".

**Consequences.**

- A host that shows unsaved changes marks its document on `story.changed`
  and clears the mark when it saves, or compares the export with its last
  save; `docs/Client.md` describes both.
- An import or a story drawn again after a failed import carries no saved
  state; the host decides what an import means for its document.
- Adding a save marker later needs a new decision here and a new method or
  event on `EgonClient` ([API-1](#api-1)).
