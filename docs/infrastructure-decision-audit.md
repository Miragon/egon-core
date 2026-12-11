# Infrastructure decision audit

- Date: 2026-09-13; refreshed 2026-12-11 against the code on `main`
- Scope: nine named infrastructure areas
- Outcome: the pure geometry helper, the deferred notation-policy slices, what
  a paste keeps, what a recolor changes and every sequence number change now
  live in domain. The group rules of the updater and the choice between the
  activity popup and the label editor are the domain policy still decided in
  infrastructure; remaining adapter branches are classified below.

This audit classifies a conditional by what its branch _does_. Domain policy
decides what the notation means or permits. Pure geometry computes from values
without framework state. Framework translation adapts diagram-js/DOM lifecycle
and wire shapes. Presentation/type dispatch chooses rendering or UI behavior.
A conditional is not an architecture violation merely because it remains in
infrastructure. A row classified as domain policy names where the decision
belongs (ADR ARC-7) and how far its move has come.

Locations use function or event-handler names rather than line numbers so the
record survives mechanical edits.

## Context-pad provider

File: `src/modeler/infrastructure/context-pad/DomainStoryContextPadProvider.ts`

The color branches it once held moved to the color-picker coordinator,
audited below.

| Location / condition                                                                           | Classification             | Rationale                                                                                                                                 | Disposition                                                                                              |
| ---------------------------------------------------------------------------------------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `computeReplaceMenuPosition`: no open pad                                                      | Framework translation      | A live DOM lookup may have no framework pad to measure.                                                                                   | Keep; DOM positioning belongs in infrastructure.                                                         |
| `computeColorPickerAnchor`: initiating control versus pointer coordinates                      | Presentation               | Anchors the picker at the color control when the event names one, and at the pointer otherwise.                                           | Keep.                                                                                                    |
| constructor `diagram.clear`: no branch                                                         | Framework lifecycle        | Closes an open popup menu when an import applied in place clears the canvas (ADR ARC-8), so it offers no entries for a removed element.   | Keep.                                                                                                    |
| constructor `create.end`: primary modifier and open-pad checks                                 | Framework translation      | Interprets diagram-js gesture and context-pad lifecycle state.                                                                            | Keep.                                                                                                    |
| constructor `create.end`: replace entry exists                                                 | Framework translation      | Guards an optional provider entry before invoking its framework action.                                                                   | Keep.                                                                                                    |
| `getContextPadEntries`: work object / actor / group / activity / annotation / connection chain | Presentation/type dispatch | Selects context-pad controls for the concrete visual element; it does not itself decide whether a modeling command is legal.              | Keep; command legality remains in rules. Review separately if menu availability becomes business policy. |
| `getContextPadEntries`: a group's removal entry does not ask the rules                         | Presentation/type dispatch | No rule of the core judges `elements.delete`, so the verdict would be the same; the entry differs from `addDelete` only in key and title. | Keep; let it ask the rules too once a rule judges removal.                                               |
| `addColorChange`: color picking switched off                                                   | Framework translation      | Omits the entry when the host passed `colorPicker: false` (ADR EDT-2).                                                                    | Keep.                                                                                                    |
| `addDelete`: delete denied                                                                     | Framework translation      | Turns the rules service's answer into omission of a context-pad entry.                                                                    | Keep.                                                                                                    |
| delete click: array versus single                                                              | Framework translation      | Adapts diagram-js' multi-target callback into one removal; `GroupMemberKeeping` keeps the members of removed groups.                      | Keep; which members stay is decided in `story/domain/groupRemoval.ts` (ADR EDT-6).                       |
| `isDeleteAllowed`: array verdict versus scalar verdict, including whole-selection check        | Framework translation      | Interprets diagram-js' polymorphic `Rules.allowed` result.                                                                                | Keep.                                                                                                    |
| actor/work-object replace actions: measured pad position versus cursor fallback                | Presentation               | Chooses popup coordinates from available DOM geometry.                                                                                    | Keep.                                                                                                    |
| `changeDirection`: no branch left                                                              | Framework translation      | Runs `activity.directionChange` with the activity alone; its handler asks `ActivitySequence` after the swap.                              | Keep; the sequence number policy is in `story/domain/activitySequence.ts`.                               |
| `appendAction`: title is string versus translation descriptor                                  | Presentation/type dispatch | Adapts two UI call shapes into a localized title.                                                                                         | Keep.                                                                                                    |

## Color-picker coordinator

Files: `src/modeler/infrastructure/color-picker/ColorPickerCoordinator.ts`
and the `ColorPickerPreviewState.ts` it writes.

The coordinator owns the one color-picker request of an editor session
(ADR EDT-2). What a recolor changes is decided in `story/domain/color.ts`:
`decideRecoloring` leaves out every element that already shows the picked
color, `colorToStore` keeps an element stored in alpha hex in alpha hex, and
`colorIncludesIncomingConnection` takes the annotation links into an
annotation's recolor.

| Location / condition                                                                 | Classification        | Rationale                                                                                                                     | Disposition                                                                    |
| ------------------------------------------------------------------------------------ | --------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| constructor: selection, context-pad, command-stack, removal and destroy events       | Framework lifecycle   | Invalidates the active request whenever an element or the selection it recorded may have changed.                             | Keep.                                                                          |
| `request`: destroyed, no target, or targets that are no longer exactly the selection | Framework translation | Refuses a request for elements diagram-js no longer holds as selected.                                                        | Keep.                                                                          |
| `request`: one element versus several                                                | Presentation          | Seeds the picker with the element's color only when one color is meaningful.                                                  | Keep.                                                                          |
| `request`: alpha-hex conversion and black fallback                                   | Presentation          | Converts the stored color into the picker's representation and seeds black when no color was chosen.                          | Keep; the black literal restates `DEFAULT_COLOR` from `story/domain/color.ts`. |
| `accept` (preview and confirm): foreign request id, destroyed, or stale snapshot     | Framework lifecycle   | Rejects late or foreign results and cancels a request whose elements changed.                                                 | Keep.                                                                          |
| `preview`: annotation                                                                | Framework translation | Applies `colorIncludesIncomingConnection` and `colorToStore` to the preview state, which the renderer only reads (ADR ARC-4). | Keep; both decisions are domain.                                               |
| `confirm`: request retired before the command runs                                   | Framework lifecycle   | The command-stack events of the recolor would otherwise cancel the request they complete.                                     | Keep.                                                                          |
| `recolor`: no recoloring decided                                                     | Framework translation | Runs one `elements.colorChange` for the recolorings `decideRecoloring` returns and none when it returns none (ADR EDT-5).     | Keep; which elements change is domain.                                         |
| `cancel` / `finishCancellation`: request no longer active                            | Framework lifecycle   | Ignores a cancel for a request that already ended.                                                                            | Keep.                                                                          |
| `repaint`: repaint throws                                                            | Framework translation | Reports an error of a repaint after the change instead of throwing it into the caller.                                        | Keep.                                                                          |
| `notifyClosed`: destroyed                                                            | Framework lifecycle   | Tells the host nothing once diagram-js destroyed the session.                                                                 | Keep.                                                                          |

## Replacement menu and delegated option builder

Files:
`src/modeler/infrastructure/replace/DomainStoryReplaceMenuProvider.ts`,
`src/modeler/infrastructure/replace/DomainStoryReplaceOption.ts` and
`src/modeler/infrastructure/replace/DomainStoryReplace.ts`.

| Location / condition                                                       | Classification             | Rationale                                                                                                                                                        | Disposition                                                                                     |
| -------------------------------------------------------------------------- | -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `getEntries`: actor versus work object                                     | Presentation/type dispatch | Chooses the icon category and menu builder for the displayed element type.                                                                                       | Keep as adapter dispatch.                                                                       |
| `createMenuEntry`: supplied action versus default replace action           | Framework translation      | Adapts an optional popup callback to diagram-js' menu-entry contract.                                                                                            | Keep.                                                                                           |
| `actorReplaceOptions`: eligible candidate                                  | Framework translation      | Builds actor menu metadata only when `isReplacementEligible` accepts an icon of the icon set.                                                                    | Keep; exact-match eligibility is in `story/domain/replacementPolicy.ts`.                        |
| `workObjectReplaceOptions`: eligible candidate                             | Framework translation      | Builds work-object menu metadata only when the same domain decision accepts the icon.                                                                            | Keep; the order of the icon set and presentation metadata remain adapter work.                  |
| `setCenterOfElement`: new size versus the replaced element's size          | Pure geometry/presentation | Centers the new element where the replaced one stood.                                                                                                            | Keep.                                                                                           |
| `setCenterOfElement`: what the new element keeps                           | Framework translation      | Builds the new element record from `fieldsAChangeOfTypeKeeps` and `replacementElementRecord`.                                                                    | Keep; label, color and unknown fields are decided in `story/domain` (ADR DOC-4).                |
| `replaceElement`: writes the ends of attached activities after the replace | Framework translation      | Writes `source` and `target` onto element records after `replaceShape` returned, outside the command; the updater already records them on the nested reconnects. | Candidate for removal once a browser spec shows the reconnects cover undo and redo (ADR ARC-4). |

## Label-editing provider

File:
`src/modeler/infrastructure/labeling/DomainStoryLabelEditingProvider.ts`.

| Location / condition                                                   | Classification             | Rationale                                                                                                                                                      | Disposition                                                                                                                                                   |
| ---------------------------------------------------------------------- | -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `element.dblclick`: activity                                           | Presentation/type dispatch | Opens the label editor for every element and completes it again at once for an activity, whose double-click the popup service answers with the activity popup. | Keep the routing; which interaction an element opens is restated at six sites, and `canEditLabel` answers true for an activity. A candidate for one decision. |
| follow-up canvas events / command-stack changes: direct editing active | Framework translation      | Completes or cancels only an active diagram-js editing session.                                                                                                | Keep.                                                                                                                                                         |
| `create.end`: command cannot execute                                   | Framework translation      | Honors the framework create verdict.                                                                                                                           | Keep.                                                                                                                                                         |
| `create.end`: paste hint                                               | Framework translation      | Avoids treating diagram-js paste as an ordinary create gesture; a pasted element already has its label.                                                        | Keep.                                                                                                                                                         |
| `create.end`: created element is not an activity                       | Presentation/type dispatch | Opens the label editor only for the elements it serves.                                                                                                        | Keep; one of the six sites that choose the interaction.                                                                                                       |
| `activate`: label editing is ineligible                                | Framework translation      | Stops activation when `canEditLabel` rejects the canvas element (the background) or its element record.                                                        | Keep; background and label capability policy is in `story/domain/labelPolicy.ts`.                                                                             |
| `activate`: label lookup returned `undefined`                          | Framework translation      | Stops when the label-field adapter reports no supported field.                                                                                                 | Keep; the underlying field choice is audited in `utils.ts`.                                                                                                   |
| `activate`: annotation                                                 | Presentation/type dispatch | Enables the resize affordance for the only resizable editing box.                                                                                              | Keep.                                                                                                                                                         |
| `getEditingBBox`: external label versus element fallback               | Presentation/type dispatch | Chooses the visual target whose canvas bounds anchor the editor.                                                                                               | Keep.                                                                                                                                                         |
| `getEditingBBox`: missing default font size                            | Presentation               | Supplies a defensive renderer-style fallback.                                                                                                                  | Keep.                                                                                                                                                         |
| `getEditingBBox`: group width exceeds minimum                          | Pure geometry/presentation | Clamps an edit box to a UI minimum.                                                                                                                            | Keep; this is view geometry, not notation policy.                                                                                                             |
| `getEditingBBox`: group / actor-or-work-object / annotation branches   | Presentation/type dispatch | Computes CSS and bounds for distinct rendered label layouts.                                                                                                   | Keep.                                                                                                                                                         |
| `update`: annotation                                                   | Pure geometry/presentation | Converts resized absolute edit-box bounds back to element-relative bounds.                                                                                     | Keep in the framework adapter.                                                                                                                                |
| `suspend`: no edited element, or its editor no longer active           | Framework lifecycle        | Hands back only a label editor diagram-js still has open, with its typed text and selection (ADR EDT-7).                                                       | Keep.                                                                                                                                                         |
| `resume`: element gone, or an activity                                 | Framework translation      | Cannot reopen an editor for an element removed meanwhile; an activity is never edited in the label editor.                                                     | Keep; the activity branch is one of the six sites that choose the interaction.                                                                                |
| `resume`: activation refused                                           | Framework translation      | Honors diagram-js when it opens no editor.                                                                                                                     | Keep.                                                                                                                                                         |

## Labeling utilities

File: `src/modeler/infrastructure/labeling/utils.ts`.

| Location / condition                                                                            | Classification                     | Rationale                                                                                                                     | Disposition                                                                                                                                                   |
| ----------------------------------------------------------------------------------------------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| former `selectPartOfActivity`: horizontal angle, strict length threshold, and last-match update | Pure geometry                      | Selects a connection segment solely from coordinates and angles.                                                              | Moved with label positioning to `src/modeler/domain/labeling/position.ts`; typed with a local `Coordinate` alias selecting the waypoint's `x` and `y` fields. |
| `getLabel` / `setLabel`: `businessObject` versus element                                        | Framework translation              | Unwraps diagram-js' canvas element before reading or writing its element record.                                              | Keep.                                                                                                                                                         |
| `getLabel`: no supported field versus an empty label                                            | Framework translation              | Returns `undefined` when `semanticLabelField` names no field, which stops the editor, and an empty string for an empty label. | Keep; field selection is in `story/domain/labelPolicy.ts`.                                                                                                    |
| `setLabel`: supported field                                                                     | Framework translation              | Applies the field decision to the element record.                                                                             | Keep.                                                                                                                                                         |
| `approximateArialSize11TextWidthInPixel`: empty versus non-empty text                           | Pure geometry/presentation         | Implements a renderer-specific font-width approximation.                                                                      | Keep in infrastructure because it is tied to Arial 11 presentation.                                                                                           |
| `createAutocompleteForEdit`: teardown left on the recycled editing box                          | Framework lifecycle                | Removes the handlers of the previous edit, which test the element they captured, before anything else runs.                   | Keep.                                                                                                                                                         |
| `createAutocompleteForEdit`: initial ineligible-element guard                                   | Framework translation              | Stops after teardown when `canAutocompleteLabel` rejects the element record.                                                  | Keep; work-object-only eligibility is in `story/domain/labelPolicy.ts`.                                                                                       |
| autocomplete input/keydown: repeated eligibility guards                                         | Framework lifecycle                | Reasserts the domain decision because diagram-js recycles the editing DOM node.                                               | Keep; repeated stale-handler protection belongs to the adapter.                                                                                               |
| autocomplete input: no work-object labels to suggest                                            | Framework translation              | Avoids building a DOM list without suggestions from the label dictionary.                                                     | Keep.                                                                                                                                                         |
| autocomplete input: `innerText` versus `textContent`                                            | Framework translation              | Reads the typed text as rendered where the DOM offers it.                                                                     | Keep.                                                                                                                                                         |
| autocomplete filtering: empty prefix, or a matching label not yet listed                        | Presentation                       | Defines suggestion-list filtering and duplicate suppression.                                                                  | Keep unless product semantics for matching are introduced.                                                                                                    |
| keydown: ArrowDown / ArrowUp / unshifted Enter; focused item exists                             | Presentation/framework translation | Maps DOM keyboard events to focus movement, and fills the editor before diagram-js commits it.                                | Keep.                                                                                                                                                         |
| `clearOldAutocompleteList`: list exists and click target is outside editor/list                 | Framework lifecycle                | Owns transient DOM cleanup.                                                                                                   | Keep.                                                                                                                                                         |
| `updateFocusOnAutocompleteList`: no items; focus above/below bounds                             | Presentation                       | Guards and wraps the highlighted DOM item.                                                                                    | Keep.                                                                                                                                                         |
| document click: list was removed                                                                | Framework lifecycle                | Removes the now-stale input listener only when cleanup occurred.                                                              | Keep.                                                                                                                                                         |

## Label-editing preview

File:
`src/modeler/infrastructure/labeling/DomainStoryLabelEditingPreview.ts`.

| Location / condition                                                               | Classification             | Rationale                                                              | Disposition                                           |
| ---------------------------------------------------------------------------------- | -------------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------- |
| activation target: external label versus element                                   | Presentation/type dispatch | Chooses the SVG node represented by the edit session.                  | Keep.                                                 |
| activation: annotation                                                             | Presentation/type dispatch | Builds the temporary SVG bracket only for annotation editing.          | Keep.                                                 |
| activation marker: annotation/label target versus actor/work object/activity/group | Presentation/type dispatch | Hides either the whole temporary target or only its rendered label.    | Keep.                                                 |
| resize: annotation; missing absolute height fallback                               | Presentation/SVG handling  | Recomputes preview path geometry and prevents a bad scale denominator. | Keep; SVG preview handling belongs in infrastructure. |
| complete/cancel: active provider exists                                            | Framework lifecycle        | Removes markers only when diagram-js supplies an active provider.      | Keep.                                                 |
| complete/cancel: preview SVG exists                                                | Framework lifecycle        | Removes an optional temporary node and clears instance state.          | Keep.                                                 |

## Updater

File: `src/modeler/infrastructure/updater/DomainStoryUpdater.ts`, a
diagram-js `CommandInterceptor`.

It holds the largest piece of domain policy left in infrastructure: the
group a group lands in, cycle protection and adoption, judged on live
diagram-js `parent` chains. Of these rules only the point-in-rectangle test
`isTopLeftInsideGroup` (`story/domain/groupMembership.ts`) is domain. The
nesting of a story document that `prepareStoryDocument` prepares is already
decided by `nestInGroups` (`story/domain/groupNesting.ts`), and the members a
group removal keeps by `story/domain/groupRemoval.ts` (ADR EDT-6).

| Location / condition                                                                                     | Classification        | Rationale                                                                                                                                                                                  | Disposition                                                                                                                                   |
| -------------------------------------------------------------------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `normalizeCreateParent` / `normalizeMoveParent` / `normalizedGroupParent`: a group dropped on an element | Domain policy         | Decides the group a group lands in: the nearest group or the background above the drop target.                                                                                             | Move to `GroupTree` (planned, ADR ARC-7). The updater keeps rewriting the parent in `preExecute`, so diagram-js still provides the inverse.   |
| `normalizeElementsMoveParent`: the target of a bulk move lies inside a moved group                       | Domain policy         | Keeps that group's current parent as the only cycle-free reading of the drop.                                                                                                              | Move to `GroupTree`.                                                                                                                          |
| `safeGroupParent` / `isSelfOrDescendant`: a group never lands in itself or a group inside it             | Domain policy         | Cycle protection, walked up live `parent` chains with a guard against loops.                                                                                                               | Move to `GroupTree`; a snapshot of the domain story replaces the walk.                                                                        |
| `adoptEligibleSiblings`: candidate is the group, an ancestor, a connection, or not top-left inside       | Domain policy         | Decides which elements a group adopts after it was created, moved or resized.                                                                                                              | Move to `GroupTree`; the adoption itself stays a `modeling.moveShape` with the `groupAdoption` hint.                                          |
| `adoptEligibleSiblings`: the group lies neither in the background nor in a group                         | Framework translation | Guards against a `parent` that is no container; the parent rules above keep a group out of any other element.                                                                              | Keep; it goes once `GroupTree` decides on a snapshot.                                                                                         |
| `queueGroupsEntered`: a group whose outline the space tool moved an element into                         | Domain policy         | The space tool gives no element a new parent, so a group it leaves in place would not take in the element.                                                                                 | Move to `GroupTree` with adoption.                                                                                                            |
| `shape.resize`: the resized element is a group                                                           | Type dispatch         | Only a group's resize can change what it adopts.                                                                                                                                           | Keep as the trigger.                                                                                                                          |
| creation and move counters, `adoptPendingGroupsWhenReady`: an outer command still runs                   | Framework translation | Defers adoption until the outermost `elements.create`, `elements.move` or `spaceTool` has run, so no element is judged at a position it is about to leave.                                 | Keep; the counters and the queue are state of the didi-instantiated service (ADR ARC-5).                                                      |
| `isInternalMove`: `groupAdoption` or `groupTeardown` hint                                                | Framework translation | Keeps adoption from reacting to its own moves and to the moves `GroupMemberKeeping` makes for a removed group's members.                                                                   | Keep until one domain object decides adoption and removal over one snapshot; the hints then go.                                               |
| `updateElement`: no `shape`; a group; lies in a group or not                                             | Framework translation | Mirrors position, a group's size and the group the element lies in onto its element record, executed and reverted; clearing `parent` keeps the export from naming a stale group.           | Keep for now; a projection at export could replace the mirror per command (candidate in `docs/architecture-review-2026-12-10.md`; ADR DOC-3). |
| `updateConnection`: ends present; `source` or `target` missing versus present                            | Framework translation | Mirrors waypoints and ends onto the element record of the connection after six connection commands, executed and reverted; each waypoint keeps its unknown fields (ADR DOC-4).             | Keep with `updateElement`. Both arms of the missing-versus-present branch write the same value, so the branch decides nothing.                |
| `cropConnection`: already cropped, or a paste                                                            | Framework translation | Crops a created or laid-out connection to the outlines of its ends once per command; a paste (`createElementsBehavior: false`) keeps its copied route. Reverting a layout clears the mark. | Keep; cropping must run before the mirror.                                                                                                    |

## Interceptor for sequence numbers

Files: `src/modeler/infrastructure/popup/DomainStoryActivityNumbering.ts`
and the `SequenceNumberWriter.ts` beside it.

Neither decides a sequence number. `ActivitySequence`
(`story/domain/activitySequence.ts`) owns the rule that an activity is
numbered when it starts at an actor, and how sequence numbers are assigned
(ADR ARC-7, ADR EDT-8); architecture rule M keeps that rule in
`isNumberedActivity`. `ElementRegistryService.sequencedActivities` builds the
snapshot it decides on, once per command. The writer applies the changes for
this interceptor and for both activity update handlers.

| Location / condition                                                 | Classification        | Rationale                                                                                                                                       | Disposition                                                                   |
| -------------------------------------------------------------------- | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| interceptor: `connection.create` and `connection.reconnect`          | Framework translation | Names the diagram-js commands that change the source of an activity: a reconnect also covers a change of type, a create also covers paste.      | Keep; `activity.directionChange` asks the sequence in its own handler.        |
| interceptor: `executed`, not `preExecute`                            | Framework translation | The snapshot must show the new source, and redo re-fires `executed` but never `preExecute`.                                                     | Keep.                                                                         |
| `SequenceNumberWriter.apply`: changes already on the command context | Framework translation | Decides on the first execute only and applies the same changes on redo, because the state after an undo equals the state the first execute saw. | Keep; everything it needs to revert lives on the command context (ADR ARC-5). |
| `apply`: change for the subject versus another activity              | Framework translation | Takes the subject from the command and every other activity from the registry; an undone create has already left the registry.                  | Keep.                                                                         |
| `revert`: field was missing versus held a value                      | Framework translation | Deletes a field that was missing, so undo never adds `"number": null` to an element record from an older story document.                        | Keep; the domain copies the earlier value verbatim.                           |
| `announce`: element is the subject                                   | Framework translation | Redraws the activities a cascade moved; the command that changed the subject redraws it.                                                        | Keep.                                                                         |

## Update handlers

Files: the handlers in `src/modeler/infrastructure/update-handler/handler/`,
which `DomainStoryUpdateHandler.ts` registers without a branch, and
`src/modeler/infrastructure/labeling/handler/DomainStoryUpdateLabelHandler.ts`,
which the label-editing provider registers.

| Location / condition                                                                                       | Classification        | Rationale                                                                                                                                                                             | Disposition                                                                                                                   |
| ---------------------------------------------------------------------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `ActivityChangedHandler.execute`: sequence number or allowance left out                                    | Framework translation | Reads a cleared or absent sequence number as null and an absent allowance for parallel activities as false, then asks `ActivitySequence` on the activity as it was, before any write. | Keep; that a label-only edit renumbers nothing is domain (ADR EDT-8).                                                         |
| `ActivityChangedHandler.revert`: no branch                                                                 | Framework translation | Restores the label and the allowance verbatim, so undo never adds a key to an older element record; the writer reverts the sequence numbers.                                          | Keep.                                                                                                                         |
| `ActivityDirectionChangedHandler.execute`: target present                                                  | Framework translation | Swaps the ends and reverses a copy of the waypoints on the canvas element and its element record, then asks `ActivitySequence` about the new source.                                  | Keep; the sequence number policy is domain. The mirror onto the element record repeats the updater's and goes with it.        |
| `ElementColorChangeHandler.preExecute`: annotation                                                         | Framework translation | Takes the annotation links that reach an annotation into its recolor by `colorIncludesIncomingConnection`, and keeps their colors for undo.                                           | Keep; the rule is in `story/domain/color.ts`.                                                                                 |
| `BatchColorChangeHandler`: no branch                                                                       | Framework translation | Runs one `element.colorChange` per recoloring the coordinator passes, as one undo step (ADR EDT-5).                                                                                   | Keep; `decideRecoloring` decides the recolorings.                                                                             |
| `BatchRenameLabelsHandler`: no branch                                                                      | Framework translation | Runs one label update per rename `LabelDictionaryService.renameLabels` resolved, as one undo step (ADR EDT-3).                                                                        | Keep.                                                                                                                         |
| `DomainStoryUpdateLabelHandler.setText`: no text given                                                     | Framework translation | Writes the label only when one was given, and returns the label and its target so both redraw.                                                                                        | Keep.                                                                                                                         |
| `DomainStoryUpdateLabelHandler.postExecute`: annotation without text; bounds given, absent or switched off | Presentation          | Fits an annotation to its text when the editor gave no bounds; `false` or `null` skips the resize.                                                                                    | Keep; it reads `name` before `text` instead of asking `semanticLabelField`, a candidate when the label field is next touched. |

## Paste restore

The file `src/modeler/infrastructure/copy-paste/DomainStoryPasteRestore.ts`
was removed on 2026-12-09. Which fields a paste keeps (the label, the color
and an annotation's text, empty when the annotation has none) is the domain
decision `fieldsAPasteKeeps` in `src/story/domain/copiedElement.ts`.
`DomainStoryCopyPaste` takes it when copying and writes it into the pasted
element record before diagram-js runs the paste's create command, so no
paste state outlives a paste and no write happens outside the command.

## Remaining boundary

Replacement eligibility and what a change of type keeps, semantic label
fields, label-editing capability, autocomplete eligibility, what a paste
keeps, the members a group removal keeps, what a recolor changes and every
sequence number change are now pure domain decisions. The EGN parser and
`prepareStoryDocument`, with the nesting of a story document in
`nestInGroups`, live in `story/domain` under the mutation gate.

Two pieces of domain policy are still decided in infrastructure:

- the group rules of the updater: the group a group lands in, cycle
  protection and adoption, planned as `GroupTree` (ADR ARC-7);
- which interaction an element opens, the activity popup for an activity and
  the label editor for every other element, restated at six sites in the
  label-editing provider, the popup service and the editor actions.

Two candidates carry no policy question: the mirror onto the element record
that the updater and the direction change write per command, which a
projection at export could replace, and the writes `DomainStoryReplace` makes
after its command returned. Transaction, icon set lookup, UI presentation,
framework lifecycle, rendering, containment, and malformed-path handling
remain adapter concerns; unrelated correctness changes remain out of scope.
Each later extraction updates the rows it moves.
