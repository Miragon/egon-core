# Editor features

Decisions behind specific editor features: fitting the story, color picking, label
renames, replay, undo steps, group removal, the interaction the user has
open, how deep groups nest, and placing an element without a pointer.

## <a id="edt-1"></a>EDT-1 — The core never moves the story to the origin; a host can bring a module that does

- Status: accepted
- History: 2026-07-23 decided (ADR 0011); 2026-12-01 the pinned version is
  no longer tied to the one upstream ships, because upstream's dependency
  versions are no longer a rule ([FND-3](foundations.md#fnd-3)); 2026-12-04
  `fitToScreen()` fits once the canvas has a size, because on a hidden
  container the zoom threw after the story was aligned
  ([ARC-6](architecture.md#arc-6)); 2026-12-26 the core's own command
  replaces the bundled `@bpmn-io/align-to-origin`, because the library was
  unmaintained since 2021, shipped no types, and had to carry its license
  notice in the package for one move and one scroll; 2026-12-27 the core
  aligns nothing any more: `alignToOrigin()` and its command are gone, and
  `fitToScreen()` only fits the view, because no known host called either
  and a host that needs the move can register a module for it; 2026-12-27 a
  story too large for a fit leaves the view as it is, because the fit threw a
  DOM error after an import that had succeeded, or left the canvas at a scale
  it reads as zero
- Enforced by: the `fitToScreen` cases in `EgonClient.browser.spec.ts`,
  `FitOfALargeStory.browser.spec.ts`, `FreeArea.spec.ts`

**Context.** Stories can contain elements at negative coordinates, and
external tools may break when they re-export such stories. Upstream aligns
the story before fitting it to the screen, and the core did the same. That
made a fit, which the user takes for a change of the view, a change to the
story, with an undo step and a `story.changed`. The core's own exports work
with negative coordinates ([DOC-3](documents.md#doc-3)).

**Decision.**

- The core has no command and no API that moves the whole story to the
  origin. An element stays where the user or the story document put it.
- `fitToScreen()` centres the story and scales it down until the canvas shows
  it whole, but never zooms in. The domain computes that view
  (`modeler/domain/model/FreeArea.ts`), for `fitToScreen()` and for the
  collaborative client's fit after an import alike. It is only a view change:
  no element moves, no undo step is added and no `story.changed` fires. While
  the canvas has no size, because the container is hidden or not in the
  document, the fit waits until it has one ([ARC-6](architecture.md#arc-6)).
- A story more than 2,000 times as wide or as high as the canvas, or as the
  free rectangle a collaborative host's insets leave in it, has no fit, and
  the view stays as it is. It would need a scale below 0.0005. diagram-js
  reads the canvas's scale back rounded to a thousandth and takes such a
  scale for zero.
- A host that needs positive coordinates registers its own diagram-js module
  through `additionalModules` ([API-1](public-api.md#api-1)), for example
  `@bpmn-io/align-to-origin` (`docs/Client.md`, Advanced integration).

**Rejected alternatives.**

- **Keep `alignToOrigin()` with the core's own command:** a command, a domain
  rule and a view that follows the story would have to be kept right for a
  feature no known host uses.
- **Keep aligning inside `fitToScreen()`:** a view button would go on
  changing the story and marking the host's document unsaved.
- **Align automatically inside `export()`:** this would retrigger the host's
  save loop.
- **Leave the fit to diagram-js's `canvas.zoom("fit-viewport")`:** it knows no
  smallest scale, and throws when the bounds of the story are not finite.
- **Show as much of a large story as the smallest scale allows:** the middle
  of a story with one element far off is empty, so the user would lose the
  elements they see now.
- **Reject such a story document on import:** every position in it is valid,
  and its import and export work; only
  the fit does not.

**Consequences.**

- A host cannot tell from `fitToScreen()` that a story was too large. Unless
  a host's insets leave only a sliver free, such a story comes from a damaged
  or generated story document.
- Stories may keep negative coordinates in the file. A host that hands files
  to a tool that rejects them has to align them itself.
- Removing `alignToOrigin()` from `EgonClient` and `ViewportPort` is a
  breaking change, accepted below 1.0 ([API-1](public-api.md#api-1)).

## <a id="edt-2"></a>EDT-2 — Color picking is a bundled default behind a provider contract

- Status: accepted
- History: 2026-09-11 client-scoped requests and passive previews (ADR 0026);
  2026-09-13 bundled default picker and provider contract replace the public
  request protocol (ADR 0038); 2026-12-02 the bridge between coordinator and
  controller became its own internal port, absent for injected ports
  ([API-1](public-api.md#api-1)); 2026-12-04 confirming runs one parent
  color command for all targets instead of one command per target, and none
  when nothing changes ([EDT-5](#edt-5)); colors compare by value, and the
  request color converts back to the stored color; 2026-12-07 a successful
  import invalidates the request also when it keeps the editor session, and
  so does an import that fails after it cleared the live canvas
  ([ARC-8](architecture.md#arc-8)); 2026-12-10 the context and a rejected
  alternative no longer name a dirty mark of the core, because the core
  keeps none ([API-6](public-api.md#api-6)); 2026-12-27 the editor engine
  puts the controller on the bridge for both facades, because each facade
  did so itself

**Context.** Color picking first used document-level `openColorPicker`,
`defaultColor`, and `pickedColor` events with no client identity. Two modelers
on one page could both act on the same result, and a late result could
recolor a deleted or replaced element.

The next design was a host-only protocol: request and closed events plus
preview, confirm, and cancel methods. With it, a plain `EgonClient` showed a
color action that did nothing, and every host reimplemented the same picker.

Previews must not be persisted. Writing them into the model would fire
`story.changed`, add undo entries, and break [ARC-4](architecture.md#arc-4).

**Decision.**

- `EgonClientConfig.colorPicker` selects the mode:
    - omitted: the built-in, anchored picker is used
    - a `ColorPickerProvider`: it replaces the built-in picker
    - `false`: color actions are removed
- A provider synchronously returns a handle with one final
  `Promise<string | null>` and a `dispose()` method. It receives copied ids,
  the initial color, a request id, a viewport anchor, and an `AbortSignal`. It
  receives no model or diagram-js services.
- A per-client controller validates hex, RGB, and RGBA results. It handles
  aborting, disposes each handle exactly once, contains provider errors, and
  rejects late results.
- The controller reaches the coordinator through an internal
  `ColorPickerBridgePort`, which the diagram-js modeler adapter implements;
  `EditorEngine` puts the two together ([ARC-6](architecture.md#arc-6)).
  It is not part of `ModelerPort` and no public type names it. When a host
  passes its own ports to `EgonClient.create`, no controller is created:
  `colorPicker` has no effect and no provider is called.
- An internal coordinator, scoped to the editor session, records the exact
  selected elements when the color action is clicked. It accepts a result only
  while those elements and the selection are unchanged. Only one request is
  active per client. The request becomes invalid when any of these happen:
    - the selection or the context pad changes
    - a target element is replaced or deleted
    - any other command runs, including undo and redo
    - an import succeeds, whether it is applied in place or replaces the
      editor session, or fails after it cleared the live canvas
      ([ARC-8](architecture.md#arc-8))
    - a newer request starts
    - the client is destroyed
- Previews are kept in session-local state, keyed by element. The renderer
  reads this state before the persisted color and repaints through
  `element.changed`. Previews cause no model writes and no commands.
- Confirming retires the request, clears the previews, and then runs one
  undoable `elements.colorChange` parent command. Its `preExecute` runs
  `element.colorChange` for each target whose color changes, so a recolor is
  one undo step ([EDT-5](#edt-5)). The domain decides which targets change
  (`story/domain/color.ts`): a target that already shows the picked color is
  left out, and a recolor that changes no target runs no command. Colors
  compare by value, not by spelling: case, short and long hex, `rgb()` and
  `rgba()` and every way of writing the default are the same color. The
  request offers the stored color with three alpha decimals, the fewest that
  convert back to the same byte, so a picker confirmed untouched hands back
  the color the target shows. The built-in popover keeps its drafts local.
- The built-in picker bundles `react-colorful`. It renders through
  diagram-js's Preact runtime, using a React-compatible adapter on
  `diagram-js/lib/ui`, so both widgets share one Preact instance. Preact is a
  direct runtime dependency, and hosts never need React
  ([REL-1](release-and-distribution.md#rel-1)).

**Rejected alternatives.**

- **Keep the global events and add a client id:** this neither ties a result
  to one selection snapshot nor stops a reused stale id.
- **Write previews into the model and revert on cancel:** observers, export,
  a host's tracking of unsaved changes, and undo would all see temporary
  state.
- **Keep the host event protocol and add a default listener:** two pickers
  could open, or a color could be applied twice.
- **Bundle React:** this adds a second component runtime next to diagram-js's
  Preact.
- **Show a disabled color action:** an action known to do nothing is
  misleading and inaccessible.
- **A no-op bridge for injected ports:** it would load the built-in picker
  for requests that never come. Leaving the controller out shows the same to
  the host with less work.
- **Reject injected ports without a bridge unless `colorPicker` is `false`:**
  every host test double would have to name an internal concern.

**Consequences.**

- Plain clients get working recoloring with alpha support and keyboard
  access. Custom presentation needs only one final-result abstraction.
- Clients cannot consume each other's results, even when element ids are
  identical.
- Provider work is aborted and disposed whenever a request becomes invalid,
  and before the client's ports are destroyed. An import whose rehearsal
  fails keeps it alive; one that fails after it cleared the live canvas has
  closed it, and drawing the previous story again does not bring it back.
- The earlier public events and response methods were removed without a
  compatibility bridge.
- The renderer depends read-only on session-local preview state. This is an
  accepted exception to rendering only persisted colors. It is not an
  exception to ARC-4.

## <a id="edt-3"></a>EDT-3 — Rename labels in one parent command over a derived dictionary

- Status: accepted
- History: 2026-09-11 decided (ADR 0032); 2026-12-11 the rename is resolved
  in `labelDictionary/domain` over a snapshot of the labels and applied by
  element id through `LabelRenamePort` and `labels.renameBatch`, still as
  one undo step ([ARC-7](architecture.md#arc-7))

**Context.** The extracted label dictionary kept cached state built for a
dialog, and it had no working rename path. Hosts need a current snapshot and
atomic bulk renames, including swaps and chains, with undo and the existing
label layout.

**Decision.**

- `getLabelDictionary()` recomputes the activity and work object entries on
  every call and returns a detached copy. Exact label text is the
  deduplication key, and display order is case-insensitive. Work objects
  without retained artwork still appear.
- `renameLabels()` validates the category and old-to-new name mappings, then
  finds every matching live element before changing anything. The matches
  are resolved over one snapshot of the labels and name each element by its
  id. The service hands them to `LabelRenamePort`, whose adapter executes a
  `labels.renameBatch` parent command that runs the existing
  `element.updateLabel` for each element in `preExecute`. The rename is one
  undo step, and the existing layout and sequence number behavior are
  preserved.
- `labels.changed` publishes a fresh snapshot after every command or history
  change that has an effect, and after every successful import.

**Rejected alternatives.**

- **One top-level command per replacement:** one host action would need
  several undo steps.
- **Rename while scanning:** swaps and chains would rename the same element
  twice.

**Consequences.**

- Conflicts are rejected before anything changes. Mappings that change nothing
  or match nothing create no history.
- An empty replacement string intentionally clears the label.
- Hosts own dialog state, drafts, filtering, and cancellation.

## <a id="edt-4"></a>EDT-4 — Replay is headless: domain traversal, host-owned timing

- Status: accepted
- History: 2026-09-11 decided (ADR 0034); 2026-12-07 an import that fails
  after it cleared the live canvas stops the replay too, and a replay ends
  without a mark left on the story an import drew again in the same canvas
  ([ARC-8](architecture.md#arc-8)); 2026-12-09 starting a replay also
  closes the activity popup, whose next outside click otherwise committed it
  and ended the replay; 2026-12-22 the controller writes its classes onto
  the elements' graphics instead of through diagram-js's markers, because
  every marker change on a connection made starting a replay take time
  quadratic in the connections ([ARC-11](architecture.md#arc-11))

**Context.** Upstream replay mixes Angular signals, snackbars, timers, and
document-wide DOM queries with the story traversal. The core needs
predictable replay without owning playback controls or timing, and two clients
on one page must not affect each other.

**Decision.**

- The traversal is pure `story/domain` code:
    - Activities that start at an actor are grouped by sequence number, and the
      groups are sorted numerically.
    - From each activity, the traversal follows the story through work objects,
      with visited-id guards, and stops at actors.
    - Replay steps reveal elements cumulatively and include attached annotations.
    - Groups are an optional presentation set, off by default.
- Each editor session has one replay controller. It hides, reveals, and
  highlights elements and their label graphics with the classes
  `egon-replay-hidden` and `egon-replay-current`, which it writes onto the
  graphics it finds in the session's own registry, never through global DOM
  selectors and never through diagram-js's markers
  ([ARC-11](architecture.md#arc-11)). A replay step writes only the classes
  that change.
- The public controls are start, stop, next, previous, seek, and toggle
  groups. They are synchronous and return the new state. `replay.changed`
  publishes a detached copy of the state.
- Starting a replay closes the label editor, the selection and context pad,
  the color picker, and the activity popup. What the user typed into the
  label editor or the activity popup is discarded, not committed.
- Any command or history change, a successful import, or `destroy()` stops the
  replay. So does an import that fails after it cleared the live canvas,
  because the replay's steps name the elements the clear removed
  ([ARC-8](architecture.md#arc-8)). Model geometry and history are
  unchanged, and no element the import draws is left hidden or marked.

**Rejected alternatives.**

- **Port upstream's timers and controls:** timing and UI are host concerns.
- **Use global DOM selectors:** clients with overlapping element ids would
  interfere with each other.

**Consequences.**

- Gaps in the numbering are still playable, and activities with an equal
  sequence number share a replay step.
- Malformed graphs with cycles terminate safely.
- Hosts own the timers and must stop them when replay becomes inactive.

## <a id="edt-5"></a>EDT-5 — A user action is at most one undo step

- Status: accepted
- History: 2026-12-02 decided; 2026-12-04 accepted: removing a selection and
  recoloring a selection run one parent command, and the activity popup and
  direct label editing run no command when they are confirmed unchanged;
  [EDT-2](#edt-2) edited in place; 2026-12-07 worded with the glossary's
  User action and Gesture entries: a user action that changes nothing, such
  as the start of a drag, is no undo step, and the list names user actions,
  of which gestures are only the pointer drags
- Enforced by: `GroupRemoval.browser.spec.ts`,
  `MultiRecolor.browser.spec.ts`, `ActivityPopupUndoSteps.browser.spec.ts`,
  `LabelEditing.browser.spec.ts`, `AnnotationTextClearing.browser.spec.ts`

**Context.** Removing a multi-selection that contains groups through the
context pad ran one remove command per group plus one for the other
elements. One action then needed several undo steps, and an empty remove
could mark the story changed. Recoloring a multi-selection ran one color
command per element, while [EDT-3](#edt-3) rejects one host action that needs
several undo steps.

**Decision.** Every user action that changes the domain story is exactly one
undo step. A user action that changes several elements runs one parent
command, whose `preExecute` runs the work per element, as [EDT-3](#edt-3)
does for renames. A user action that changes nothing adds no undo step and
fires no `story.changed`: the domain decides whether it changes anything
before a command runs. A host action that changes the story, such as
`renameLabels()`, follows the same rule.

The user actions of the core's own UI meet this as follows:

- Removing (context pad, Delete key, cut): one `elements.delete`, whose
  `preExecute` lifts the members of removed groups out ([EDT-6](#edt-6)).
- Recoloring: one `elements.colorChange` parent command, or none when every
  target already shows the picked color ([EDT-2](#edt-2)).
- Confirming the activity popup: one `activity.changed`, or none when the
  label, the sequence number and the allowance for parallel activities stay.
- Direct label editing of an actor, a work object, a group or an annotation:
  one `element.updateLabel`, or none when the label stays and an
  annotation's edit box changes by less than one unit
  (`story/domain/labelEdit.ts`).
- Label renames through the label dictionary: one `labels.renameBatch`
  ([EDT-3](#edt-3)).
- Placing an element from the palette without a pointer: one diagram-js
  create command, as for a drop ([EDT-10](#edt-10)).
- Moving, pasting, duplicating, appending, creating, resizing, the space
  tool, changing the direction of an activity and changing an icon
  already run one diagram-js command each.

**Rejected alternatives.**

- **One command per element:** undo would reverse part of what the user did,
  and a host action could leave the story between two states.

**Consequences.**

- Undo reverses exactly what the user did, and the collaborative-modeler
  contract's user-action cases see one command per action
  ([API-4](public-api.md#api-4)).
- Every user action that changes several elements needs a parent command,
  and every user action that can change nothing needs a domain decision that
  says so.

## <a id="edt-6"></a>EDT-6 — Removing a group keeps its members

- Status: accepted
- History: 2026-12-02 decided; 2026-12-04 accepted: every removal keeps the
  members of removed groups, and cut leaves those members off the clipboard;
  2026-12-11 `GroupTree` decides which members a removal keeps, over the same
  snapshot it decides landing and taking in on, and `DomainStoryUpdater`
  applies the lifts, so one interceptor moves elements between containers
  and needs no hint flag to tell its moves from another's
  ([ARC-7](architecture.md#arc-7))
- Enforced by: `GroupRemoval.browser.spec.ts`,
  `GroupMemberKeeping.browser.spec.ts`

**Context.** For a single group, the context pad offered only "remove the
group without its members". The Delete key and cut went through diagram-js,
which removes the members too.

**Decision.** Removing a group keeps its members, whether through the context
pad, the Delete key or cut. To remove the members, the user selects them.

- A member that is not removed itself moves to the nearest ancestor of its
  group that stays: the background, or an enclosing group. A nested group
  that stays keeps its own members. The domain decides the moves
  (`GroupTree.membersKeptOnRemoval` in `story/domain/groupTree.ts`);
  `DomainStoryUpdater`, the interceptor that applies every group decision,
  applies them in the `preExecute` of every `elements.delete`, so the
  removal stays one undo step ([EDT-5](#edt-5)).
- Cut copies what it removes, minus activities and annotation links that
  lose an end, as diagram-js does for any cut. The members a cut group leaves
  behind are not copied with it; the same domain decision names them, so
  removal and clipboard cannot drift apart.

**Rejected alternatives.**

- **Remove the members with the group, and offer both in the pad:** one key
  press could delete a large part of a story by accident.

**Consequences.**

- The context pad, the keyboard and cut behave the same.
- The diagram-js default for Delete and cut, which removes contained
  elements, is overridden for groups. Any code that removes a group through
  `modeling.removeElements` keeps its members too.
- A paste after cutting a group draws the group without the members it left
  behind, so they are not drawn twice. Copy and duplicate still take a group
  with its members, because they remove nothing.

## <a id="edt-7"></a>EDT-7 — A host's view change or an import never commits what the user has open

- Status: accepted
- History: 2026-12-04 decided and accepted, for the collaborative-modeler
  contract's interaction laws ([API-4](public-api.md#api-4)); 2026-12-07 the
  import suspends the interaction once its rehearsal succeeded, before the
  session changes, and reopens it in whichever session is live afterwards,
  because [ARC-8](architecture.md#arc-8)'s apply in place clears the live
  session before it draws; 2026-12-07 a
  reveal of an element, which the contract's elements surface asks for, is a
  host's view change too, because diagram-js's own scroll to an element
  would commit the label editor; a hidden canvas only selects; 2026-12-07
  the session live after an import is the same session in the same canvas,
  except where [ARC-8](architecture.md#arc-8) replaces the canvas element;
  2026-12-10 a view the editor shows by itself once a canvas without a size
  gets one counts as a host's view change, because showing the kept view
  committed the label editor of a host that collapsed its container without
  a click; 2026-12-10 a consequence no longer speaks of dirtying the story,
  because the core keeps no dirty flag ([API-6](public-api.md#api-6));
  2026-12-27 `fitToScreen()` is always a view change, because it no longer
  aligns the story ([EDT-1](#edt-1)); 2026-12-27 the user's view change is
  told by its input and every other one is the host's, because a host whose
  extension module or chrome called the session's own `canvas` or
  `zoomScroll` committed the half-typed label and left the activity popup
  behind its activity, and could only avoid it by wrapping each of those
  methods in an internal service; 2026-12-27 a reopened activity popup takes
  the focus without scrolling, because the browser scrolled the canvas
  element to a popup outside the view
- Enforced by: `OpenInteractions.browser.spec.ts`,
  `HostViewChanges.browser.spec.ts`,
  `KeptViewInteractions.browser.spec.ts`, `InteractionInput.spec.ts`,
  the contract's L1 and L5 interaction cases in
  `CollaborativeConformance.browser.spec.ts`, `ImportTransaction.spec.ts`,
  `DiagramJsElementSnapshots.browser.spec.ts`

**Context.** The label editor completed on every `canvas.viewbox.changing`,
as diagram-js's and bpmn-js's editors do. A host that restored the viewport
after a remote re-import, or refitted the canvas when its chrome changed,
therefore wrote the half-typed label into the story and fired
`story.changed`. In a shared document that commit reaches every peer. An
import replaced the editor session ([ARC-6](architecture.md#arc-6)) and
dropped the open label editor or activity popup with what the user had
typed. The collaborative-modeler contract forbids the commit in both cases
(laws L1 and L5) and recommends that the interaction stays open with its
input.

**Decision.**

- An interaction is the label editor or the activity popup, open on one
  element with input the user has not committed.
- A view change is the user's while the browser delivers the user's own view
  input to the canvas: the wheel on the canvas, the pointer of a pan on the
  empty background or with the hand tool, or one of the view keys that
  diagram-js binds to `stepZoom`, `zoom` and `moveCanvas`. Any other key,
  such as E or an undo, is no view input, so a module that scrolls when it
  hears of the opened label editor is the host. `UserViewInput` tells
  this from the DOM event being delivered, never from who calls. Once the
  event was delivered, the input is over: a pan the user holds still is
  none.
- Every other view change is the host's, and none commits the interaction or
  closes it: `setViewport()`, `fitToScreen()`, the facade's `setViewState()`
  and its fit after an import, an editor session's reveal of an element,
  which the collaborative client's elements surface is built on, and any
  call of an extension module or of a host's chrome into the session's own
  `canvas`, `zoomScroll`, `keyboardMove` or `editorActions`. A drag on a
  host's own box over the canvas, such as a minimap, is the host's too.
  Reading the view (`canvas.viewbox()`, `canvas.zoom()` and
  `canvas.scroll()` without arguments) changes nothing.
- `DomainStoryInteractions` alone decides between the two, for both
  interactions. It runs around the one method through which diagram-js's
  canvas changes its view, `Canvas._changeViewbox`, which it overrides on
  the session's canvas object. So a call that goes through several methods
  reopens the interaction once, and a new method of diagram-js needs no
  entry in a list. The label editor no longer listens to the view.
- An interaction the user is closing is not reopened: once a label is
  committed or cancelled, or the popup confirmed or cancelled, a listener
  that changes the view in between finds nothing open. When the commit
  fails, the label editor is still open and kept as before.
- A listener that changes the view because an interaction reopens, such as
  one that keeps the edited element in the view, makes it reopen once more
  at its element. During that second reopening, a view change changes only
  the view, so a listener that moves the view each time comes to an end.
- The reveal selects the element and then shows it through the session's
  kept view, never through diagram-js's `scrollToElement`, which knows no
  canvas without a size. A hidden canvas only selects: the view it
  keeps, or the fit it waits for, stays. The view the editor shows by itself
  once such a canvas has a size again counts the same: the view it kept, a
  view the host set meanwhile, or the fit the host asked for. A resize that
  leaves the canvas a size shows no view and leaves the interaction as it
  is. The interaction is suspended around the
  change and reopened where its element now lies, as the user left it: the
  input, the field with the focus, and the caret or selection in it. The
  focus returns before the host's call does, so no key the user types next
  goes elsewhere, and it scrolls neither the canvas element nor the host's
  page. An activity popup that did not have the focus reopens
  without taking it from the host. When the field that had it is gone,
  because the activity is no longer numbered, the label field takes it.
- The user's own view change still commits the label editor, as in
  diagram-js. The editor box is placed in screen coordinates, and a user who
  scrolls away has left the edit. The activity popup has never reacted to
  the view.
- An import whose rehearsal succeeded suspends the interaction before the
  live session is cleared, and reopens it on the element with the same id
  in the session that is live afterwards, when that element still takes it,
  also when the import is rejected after that. That is the same session, in
  the same canvas, unless the import took the swap or its last fallback
  ([ARC-8](architecture.md#arc-8)). Nothing is committed into either
  story, and nothing lands on the new undo history. An import its rehearsal
  rejects leaves the interaction as it was.
- A story change the host asks for, such as `renameLabels()`, is no view
  change. Like every command, it cancels an open label editor without
  committing it.
- Reopening carries only what the user changed. Each field remembers the
  value it opened with. A field that still holds that value was never
  typed, so it shows the element's value in the new session and now counts
  as opened with it. Otherwise the user's commit would write back stale
  values and undo a peer's rename or renumbering. A sequence number is not
  carried to an activity that is no longer numbered.

**Rejected alternatives.**

- **Tell the host's view change apart with a flag the label editor reads:**
  the editor would stay where the old view put it, and every editor that
  reacts to the view would need the same check. Telling the user's input
  apart in `DomainStoryInteractions` has neither fault: the interaction is
  reopened where its element lies, and the one place serves both editors.
- **A documented `keepOpenThrough` for extension modules:** every host would
  still wrap every call itself, and the list of diagram-js methods to wrap
  would grow with diagram-js.
- **View methods on the collaborative client, such as a zoom step or a fit
  into a rectangle:** the contract has no such surface, and a host whose
  chrome serves several notations would still drive diagram-js directly.
- **Suspend at `canvas.viewbox.changing` and reopen at
  `canvas.viewbox.changed`:** a listener can stop the first, and a view
  change that fails never fires the second, so the typed input would be
  lost.
- **Mark the user's input around diagram-js's handlers:** MoveCanvas keeps
  its handler to itself, and a mark whose end is missed because a listener
  stopped the event or failed would take every later call for the user's.
- **Keep the editor open on the user's scroll too:** diagram-js's editor
  does not follow the view, so it would float over the wrong place until the
  next host change.
- **Discard the interaction on an import:** the contract recommends keeping
  it, and a remote re-import would cost the user what they were typing.
- **Carry every field as it was at the suspension:** the fields the user
  never touched would overwrite a peer's concurrent change with the values
  the interaction opened with, once the user commits.
- **Put the caret at the end on reopening:** every remote sync would send
  the next keys of a user editing mid-text, or in the sequence number
  field, to the wrong place.

**Consequences.**

- Hosts can restore, zoom or fit the view at any time without a story
  change, also with diagram-js's own services.
- An extension module that changes the view in its own listener on the
  canvas's wheel or view keys, while the event is delivered, counts as the
  user. One that waits, for example for the next frame, counts as the host.
- `UserViewInput` names the view keys, because diagram-js offers no list of
  them. A key that a diagram-js update or a host binds to the view counts as
  the host's until it is named there.
- `Canvas._changeViewbox` is private to diagram-js. An update that renames it
  or changes the view past it fails `HostViewChanges.browser.spec.ts`.
- Reopening rebuilds the editor box, so a size the user dragged an
  annotation's editor to is lost; the typed text is not.
- A field the user changed and then typed back to the value it opened with
  counts as untouched and takes a peer's change.
- The activity popup stays open on the user's own view change and does
  not follow it. This is accepted: the popup is a form the user confirms or
  cancels, and closing it would either commit its fields without that
  confirmation or drop them.
- An interaction on an element whose id an import reuses for another element
  reopens there if that element takes it. This is accepted, because ids are
  stable across re-imports of one document.

## <a id="edt-8"></a>EDT-8 — The activity popup edits an activity; only a numbering change renumbers

- Status: accepted
- History: 2026-12-09 decided and accepted, when the popup stole the focus
  from the sequence number field, a label-only edit renumbered other
  activities, a replay left the popup open, and `E` opened the label editor
  on an activity; 2026-12-12 which interaction an element opens is decided
  once, in the domain, because six sites restated the choice, the domain's
  label policy let an activity open the label editor, and a double-click on
  an activity opened a label editor and completed it again before the popup
  opened; 2026-12-27 the popup asks before it opens, because an extension
  module that locks the canvas could keep the label editor shut but had to
  replace a method of an internal service for the popup
- Enforced by: `ActivityPopupConfirm.browser.spec.ts`,
  `ActivityPopupFocus.browser.spec.ts`,
  `ActivityPopupQuestion.browser.spec.ts`, `ElementInteraction.browser.spec.ts`,
  `interactionPolicy.spec.ts`, `activityEdit.spec.ts`,
  `activitySequence.spec.ts`

**Context.** The activity popup is the only place where the user sets the
sequence number of an activity and whether parallel activities may share
it. The label editor has no box for an activity. Confirming the popup ran
the renumbering cascade whenever the activity had a sequence number, and
that cascade also closes gaps above the number, so a new label on one
activity could change the sequence numbers of others.

**Decision.**

- An activity is edited in the activity popup, opened by a double-click or
  by `E` on the selected activity. Every other element keeps the label
  editor.
- That choice is made once, by `interactionFor` in
  `story/domain/interactionPolicy.ts`: the activity popup for an activity,
  the label editor for every other element with a label, nothing on the
  background or an annotation link ([ARC-3](architecture.md#arc-3)).
  `DomainStoryInteractions` asks it on a double-click, on `E`, for a newly
  created element and when it reopens a suspended interaction
  ([EDT-7](#edt-7)). No label editor opens on an activity, not even for a
  moment before the popup.
- The popup puts the focus into the label field once, when it opens. After
  that, the focus stays where the user puts it. When it closes while it
  holds the focus, it hands the focus back to the canvas, as the label
  editor does, so the keyboard shortcuts work again at once.
- Before the popup opens, on every path and also when it reopens
  ([EDT-7](#edt-7)), the core asks `activityPopup.open.allowed` with
  `{ element }`, as diagram-js asks `directEditing.activate.allowed` before
  the label editor opens. Unless a listener refuses, it opens, except on an
  activity that a listener's import replaced meanwhile. A refused
  opening changes nothing, and a popup already open on another activity
  stays. A refused reopening leaves the popup closed and drops its input,
  as with the label editor. The two questions together are the one place
  where an extension module, or a lock of the core's own, keeps both
  interactions shut.
- Update, Enter in one of its fields, and a click outside confirm it.
  Cancel and Escape discard it, and so does a replay start
  ([EDT-4](#edt-4)). A host's view change or an import suspends it
  ([EDT-7](#edt-7)).
- Confirming it changes other activities only when the sequence number or
  the allowance for parallel activities changed
  (`story/domain/activityEdit.ts`). A label-only edit renumbers nothing,
  not even across a gap, and an unchanged confirmation runs no command
  ([EDT-5](#edt-5)).

**Rejected alternatives.**

- **Close gaps on every confirmation:** the user would see sequence numbers
  they never touched change after editing a label, and a gap the user left
  on purpose would vanish.
- **Ask in `DomainStoryInteractions`:** the popup service would still open
  for a caller that reaches it directly, and opening and reopening would
  need a check each.
- **A rule instead of a question:** `canExecute` decides about a command.
  The popup is no command, and diagram-js asks for its own editors in the
  same way.

**Consequences.**

- A gap in the numbering stays until the user sets a sequence number below
  it, or a new activity takes the free number; replay plays it as it is
  ([EDT-4](#edt-4)).
- Turning the allowance for parallel activities off on a shared sequence
  number still moves the other activities that share it to the next
  sequence number, and the activities after them along.

## <a id="edt-9"></a>EDT-9 — Groups nest at most 1,000 deep

- Status: accepted
- History: 2026-12-21 decided and accepted, because group nesting had no
  bound while diagram-js recurses once per level of it, so editing could
  build a chain of groups that the editor could no longer remove;
  2026-12-21 the import rejects a story document whose groups nest deeper
  ([DOC-2](documents.md#doc-2)) and the text merge reports such a result as
  a conflict ([DOC-7](documents.md#doc-7)), because the core had imported
  such a story, could not remove its groups and exported it again, so the
  bound now holds wherever a story enters or changes
- Enforced by: `groupDepth.spec.ts`, `groupTree.spec.ts`,
  `storyDocumentPreparation.spec.ts`, `storyDocumentMerge.spec.ts`,
  `GroupNestingLimit.browser.spec.ts`, `EgonClient.browser.spec.ts`; the
  growth cases of taking in members and of checking the nesting of an
  import in `storyPassGrowth.spec.ts` ([ARC-11](architecture.md#arc-11))

**Context.** diagram-js removes a group by recursing once per level of
nesting: `DeleteShapeHandler.preExecute` removes each member through
`Modeling.removeShape`, which runs the next `DeleteShapeHandler.preExecute`
inside the same command. Measured in Chromium on chains of groups, in ms:

| Depth | Import | Copy and paste | Remove all groups | Reimport and export |
| ----- | ------ | -------------- | ----------------- | ------------------- |
| 250   | 147    | 105            | 9                 | 87                  |
| 1,000 | 412    | 591            | 63                | 309                 |
| 1,500 | 623    | 996            | 128               | 633                 |
| 2,000 | 1,297  | 2,052          | RangeError        | 1,899               |

Laying out the graphics of nested groups takes 38, 149 and 614 ms at 1,000,
2,000 and 4,000 levels, and crashes the page at 8,000. Nothing stopped the
user from dropping, pasting or resizing a group so that the nesting grew
past the depth at which removal overflows.

**Decision.**

- Groups nest at most `GROUP_NESTING_LIMIT`, 1,000 levels deep
  (`story/domain/groupDepth.ts`): half the depth at which diagram-js's
  removal overflows, and well inside fast layout.
- The depth of a group is the number of groups it lies in, plus one: a
  group on the background lies at depth 1, and the background at depth 0.
  The height of an element is 0 when it is no group; a group's height is 1
  plus the largest height among its members. An element of height `h` may
  lie in a container at depth `d` only when `d + h` is at most the limit.
- `GroupTree` decides both cases of editing ([ARC-7](architecture.md#arc-7)):
    - A dropped, created or pasted group lands in the nearest container, at
      or above the one the drop chose, that its tallest dropped group fits
      in. A pasted group is measured with the members pasted inside it.
      Elements that are no group add no height. The background takes every
      drop.
    - A moved, resized or shifted group takes in only a candidate it fits:
      its own depth plus the candidate's height is at most the limit. Depths
      and heights follow the elements the same user action already took in.
      A depth is counted no further than one level past the limit, and a
      height is raised only up to the first group that is tall enough
      already, so taking in stays linear in the size of the story
      ([ARC-11](architecture.md#arc-11)).
- `DomainStoryUpdater` applies both decisions in the command that runs
  them, as for every group decision ([EDT-6](#edt-6)), so each user action
  stays one undo step ([EDT-5](#edt-5)).
- The bound holds wherever a story enters or changes, not only in editing.
  The import rejects a story document whose groups, as it resolves them,
  nest deeper ([DOC-2](documents.md#doc-2)); a group whose `parent` does
  not resolve, or that lies on a cycle, lies on the background. The text
  merge names every merged group that lies deeper as a conflict
  ([DOC-7](documents.md#doc-7)). So every story the core holds is within
  the bound, and every story it exports imports again.

**Rejected alternatives.**

- **Refuse the drop:** the user would get no feedback on the canvas for why
  a group does not move; landing in the nearest container that fits keeps
  the drop and the group's position.
- **Repair a story document that nests deeper on import, by moving the
  groups past the limit to the background:** that loses the membership the
  user drew without asking, and the next save makes the loss permanent
  ([DOC-2](documents.md#doc-2)). The core never writes such a story
  document, and a rejection names the group, so the user can fix the file.
- **The depth of the overflow, about 2,000:** the overflow depends on the
  engine and on what else is on the stack, and layout is already slow
  there.

**Consequences.**

- Editing never creates a nesting the editor cannot remove, and no story
  the core holds carries one: a story document with a deeper one fails to
  import, with an error that names the first such group.
- A group dropped deep inside a chain can land a few levels higher than
  the target the user pointed at.

## <a id="edt-10"></a>EDT-10 — A palette entry clicked without a pointer places its element at once

- Status: accepted
- History: 2026-12-27 decided and accepted, because such a click started
  diagram-js's create, which waits for a pointer, so a palette was no use
  without one
- Enforced by: `PointerlessPlacement.browser.spec.ts`,
  `PlacementInFreeArea.browser.spec.ts`, `FreeArea.spec.ts`,
  `FreePlace.spec.ts`, `dropTarget.spec.ts`; the growth cases in
  `freePlaceGrowth.spec.ts` and `storyPassGrowth.spec.ts`
  ([ARC-11](architecture.md#arc-11))

**Context.** A creating palette entry starts diagram-js's create on a click
and on a drag. It follows the pointer and places the element on the release.
Enter or Space on a focused entry, a screen reader and a switch device click
without a pointer: nothing was placed, and the preview waited until Escape.
A host had to replace diagram-js's `create.start` to offer a palette the
keyboard can use.

**Decision.**

- A `click` whose `detail` is 0 has no pointer. It places the element at
  once. A `dragstart` always has `detail` 0 and is a pointer's, so only the
  click is asked. Every other click, and the drag, start diagram-js's create.
- The element goes to the centre of the free area
  (`freeAreaCenter` in `modeler/domain/model/FreeArea.ts`): the centre the
  host gives, otherwise the centre of the rectangle its insets leave, read as
  the fit reads them, otherwise the centre of the view
  ([API-4](public-api.md#api-4)). A centre that is no point with two finite
  coordinates, or that the view does not show, counts as none. `EgonClient`
  has no free area, so there it is the centre of the view.
- When the centre of another element lies there, the element goes 20 diagram
  units down and right, and again until a place is free
  (`modeler/domain/model/FreePlace.ts`). A centre lies at a place when it is
  within half a step of it, across and down. An activity and an annotation
  link have no centre to be in the way.
- The step is in diagram units, as the size of an element is. So two elements
  a step apart overlap the same way at every zoom, and what is free does not
  depend on the zoom. In a view zoomed in far, the steps leave the view after
  a few elements: the view then centres on the place at the same zoom.
- What follows a drop follows here too: the element lies in the group under
  its centre, a group takes in what it covers, the element alone is selected,
  the canvas gets the focus, and the interaction a new element opens
  ([EDT-8](#edt-8)) opens and hands the focus back to the canvas when it
  closes. An open label editor is committed first, an armed tool or a held
  drag ends, and a rule of an extension module that forbids the creation
  prevents it.
- It is one command and one undo step ([EDT-5](#edt-5)). It never reaches
  diagram-js's dragging, so it is no gesture and fires no `create.*` event.

**Rejected alternatives.**

- **A step in screen px:** two elements placed while zoomed in would lie
  almost on top of each other at scale 1, and the zoom would be part of the
  story.
- **Drive diagram-js's create with made-up pointer events:** it would report
  a gesture, snap to other elements, and take its target from whatever lies
  under the real pointer.
- **Let the host place the element:** each host would have to replace the
  palette or a diagram-js service the core owns.

**Consequences.**

- A host makes the palette's entries focusable itself and turns its keys into
  clicks; the core draws them as diagram-js does.
- A diagram-js module that listens to `create.end` does not hear of such an
  element; one that listens to the command does.
- The context pad's append entries still need a pointer.

## <a id="edt-11"></a>EDT-11 — A read-only domain story allows what is named, and refuses everything else

- Status: accepted
- History: 2026-12-27 decided and accepted, because a host that lost the
  right to edit, or is reconnecting, could only cover the canvas or replace
  diagram-js services one by one, and missed paths each time
- Enforced by: `ReadOnlyPolicy.spec.ts`, `ReadOnlyLock.spec.ts`,
  `ReadOnlyPaths.browser.spec.ts` (one case per path by which the user can
  reach a command), `ReadOnlyLock.browser.spec.ts` (imports, the signal,
  what is open or held when the lock changes)

**Context.** A collaborative host sometimes has to keep the user from
changing the story for a while: the connection is lost, or the right to edit
was taken away. The user still wants to look around, select and copy. The
user reaches a change in many ways: the pointer on an element, a bendpoint, a
segment or a resize handle, the palette, the context pad and what it opens,
the keys, a paste, the undo history, the label editor and the activity popup.
Extension modules add more. diagram-js has no switch for all of them. Rules
alone do not do it: its command stack runs a command without asking one, and
so do the label editor, the color picker and the undo keys.

**Decision.**

- What a read-only story allows is one domain rule,
  `modeler/domain/model/ReadOnlyPolicy.ts`. It names the few things the user
  can still do, by the names the canvas uses:
    - editor actions: select all, the lasso tool, the hand tool, copy, zoom
      and moving the view;
    - palette entries: the lasso tool;
    - modeling rules: copying an element;
    - tools of the pointer: the lasso and the hand tool, armed or dragging;
    - keys: Cmd/Ctrl+C and Cmd/Ctrl+A, `L`, `H`, Space and Escape without a
      modifier key, and with Cmd/Ctrl `+`, `=`, `-`, `0` and the arrow keys,
      which change the view, also with Shift.
- **What is not named is refused.** An editor action, a palette entry, a key,
  a modeling rule or a tool that is added later, or by an extension module,
  is refused until someone decides that it changes nothing. The other default
  would let a new one through a lock nobody wrote it for, and nobody would
  notice.
- Nothing that only edits opens: the context pad, the label editor, the
  activity popup, the popup menu with the icons and the color picker. Resize
  handles and bendpoint handles are not drawn. The palette stays, and its
  refused entries do nothing.
- Below all of this, the command stack refuses. On a read-only story it
  answers every modeling rule that is not named with `false`, `execute()`
  throws, `canUndo()` and `canRedo()` are false, and an undo or a redo does
  nothing. Every change to an element is a command
  ([ARC-7](architecture.md#arc-7)), so a path nobody thought of ends here.
- The commands an undo would revert stay. Unlocking lets the user undo what
  they did before the lock.
- A refused key is not handled: it is neither prevented nor stopped, so it
  goes on to the page, where the host may use it. Only presses are refused.
  A release always passes, since it ends what its press began.
- A drag that starts on an element does not move it, so it pans, as it does
  on the empty background. It is no gesture.
- What is no change of the user's goes on: an import, the host's view
  changes, the selection, replay and visual export.
- When the story is locked, what would lead to a change ends:
    - a held gesture ends as Escape ends it, with the selection from before
      it, also a press below the drag threshold and an armed tool that is
      not named. A pan and an armed lasso or hand tool stay;
    - an open label editor and activity popup close without committing. What
      the user typed is dropped, and unlocking does not bring it back;
    - the popup menu, the color picker, the context pad and every handle go.
- Unlocking shows the context pad and the handles of what is selected.
- The lock holds before anyone hears of it. A change then fires
  `dst.readOnly.changed` with `{ readOnly }` on the live session, once per
  real change, after everything above has gone. A change made by a listener
  holds at once and is announced after the one that is running, so every
  module hears the same order (`ReadOnlyLock`). A listener that throws is
  reported and keeps no other from hearing it. A session that an import
  puts in place of the live one, and that was built before the lock
  changed, hears the change when it goes live, before `dst.session.live`.
- A module may set the lock in the middle of something. Then:
    - a command that is running completes with every command it consists of,
      because half a change is a broken story. What a listener runs after it
      is refused;
    - a drag that is just starting ends at its first move, because
      diagram-js goes on to read the drag after the listeners of its start.
      A pan or a tool that stays goes on;
    - a drag that is moving, as when a host locks because `interaction`
      reports the gesture, ends at once, and nothing hears the rest of that
      move: it would draw the drag again, or bend the activity for good;
    - a drop whose command has run stands, and nothing opens for it. A drop
      that has not reached its command is refused.

**Rejected alternatives.**

- **Rules alone:** the undo keys, the color picker, the label editor and
  every direct call of a command ask none.
- **The command stack alone:** nothing would change, but the user would drag
  a preview, type a label or fill in the popup for nothing.
- **Name what is refused instead of what is allowed:** every new action,
  entry and tool would have to be added to the list, an extension module's
  could not be.
- **Cover the canvas or switch off its pointer events:** the user could
  neither select nor copy, and the keys still act.
- **Let a refused command do nothing silently:** a module would go on as if
  the story had changed.
- **Finish a gesture that is held, and lock then:** a host that locks because
  the right to edit is gone could not write the drop anywhere.
- **Keep what was typed in a label editor for the unlock:** the lock may last
  for hours, and an import may have changed the label since.

**Consequences.**

- An extension module's own editor action, palette entry, key, rule or tool
  does nothing on a read-only story, also when it changes nothing, such as
  one that opens the host's help. The host runs it through its own code
  instead of diagram-js's registry, for example a button or a key listener
  outside the canvas.
- A module that runs a command by itself, for example in a constructor or on
  a timer, has to read `editorReadOnly` first, or it gets an error.
- The core shows no sign that the story is read-only. A host shows one, and
  may hide or dim the palette, on the signal.
- A new feature of the core that only looks at the story has to be named in
  the rule, and its spec fails until it is.
