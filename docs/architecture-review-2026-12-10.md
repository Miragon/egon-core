# Architecture review, 2026-12-10

- Date: 2026-12-10
- State: commit `fcf9c90`. File sizes (lines, in brackets) and line numbers
  refer to it.
- Method: three reviewers each read about a third of the production code in
  full, about 21,000 lines together. Every claim behind a candidate was then
  checked against the code. Nothing was built or run.
- Outcome: eleven candidates for deepening a module, five smaller ones and one
  top recommendation. No interface is proposed here; that is designed when a
  candidate is taken up.

The architecture terms (module, interface, implementation, depth, seam,
adapter, leverage, locality) are those of the `codebase-design` skill in
`.agents/skills/codebase-design/`. The domain terms are those of `GLOSSARY.md`.

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 480}}}%%
flowchart LR
    T(["trigger or result"]) ~~~ M["module"] ~~~ D["deep module"]:::deep ~~~ R["rule in the wrong place, or repeated"]:::leak
    classDef deep fill:#0969da,stroke:#0550ae,color:#ffffff
    classDef leak fill:#ffebe9,stroke:#cf222e,color:#82071e
```

## Candidates

| Nr. | Candidate                                                                    | Strength        | Dependencies     |
| --- | ---------------------------------------------------------------------------- | --------------- | ---------------- |
| 1   | [`ActivitySequence` owns the sequence numbers](#activity-sequence)           | Strong          | in-process       |
| 2   | [Preparing a story document becomes one domain module](#prepare-document)    | Strong          | in-process       |
| 3   | [The import becomes one module](#import-module)                              | Strong          | in-process       |
| 4   | [The session port speaks in whole operations](#session-operations)           | Strong          | ports & adapters |
| 5   | [`GroupTree` owns nesting, cycle protection and adoption](#group-tree)       | Strong          | in-process       |
| 6   | [The icon set moves into the `IconCatalog`](#icon-catalog)                   | Strong          | in-process       |
| 7   | [One engine under both facades](#editor-engine)                              | Worth exploring | in-process       |
| 8   | [One signal for the change of the editor session](#session-signal)           | Worth exploring | in-process       |
| 9   | [A snapshot of the story replaces `ElementRegistryService`](#story-graph)    | Worth exploring | in-process       |
| 10  | [The element record comes from one projection](#element-record)              | Worth exploring | in-process       |
| 11  | [One module decides which interaction an element opens](#interaction-choice) | Worth exploring | in-process       |
| +   | [Five smaller candidates](#smaller-candidates)                               |                 |                  |

**Strong** means the friction is certain and the direction is clear. **Worth
exploring** means the friction is real and the right form is open.
**Speculative** means an idea to keep in mind. The last column says how the
module's dependencies are tested: _in-process_ is pure computation tested
directly, _ports & adapters_ is a seam with a production adapter and a fake.

The top recommendation is [candidate 1](#top-recommendation).

## <a id="activity-sequence"></a>1. `ActivitySequence` owns the sequence numbers

**Strong** · in-process

- `src/story/domain/activityNumbering.ts` (160), `sequenceNumber.ts` (32),
  `activityEdit.ts` (46)
- `src/modeler/infrastructure/popup/DomainStoryNumberingRegistry.ts` (133),
  `DomainStoryActivityNumbering.ts` (87)
- `src/modeler/infrastructure/update-handler/handler/activityUpdateHandler.ts`
  (222)
- Callers: `DomainStoryContextPadProvider.ts:420`,
  `DomainStoryRenderer.ts:680`, `importRepair.ts:171`, `replay.ts:88`

**Before: four triggers, four deciders**

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 480}}}%%
flowchart TB
    E1(["create / reconnect"]) --> I["DomainStoryActivityNumbering<br/>interceptor"]
    E2(["reverse the direction"]) --> C["context pad"]
    E3(["activity popup confirmed"]) --> H["activityUpdateHandler"]
    E4(["import"]) --> R["importRepair"]
    C --> H
    I --> G["DomainStoryNumberingRegistry"]
    C --> G
    H --> G
    G --> A["activityNumbering"]
    C --> A
    I ==> N[("sequence number<br/>on the element record")]
    H ==> N
    G ==> N
    R ==> N
    classDef leak fill:#ffebe9,stroke:#cf222e,color:#82071e
    class I,H,A,R leak
```

Red: restates the rule that an activity is numbered when it starts at an
actor. The renderer and the replay restate it too, seven sites in all.

**After: one decider**

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 480}}}%%
flowchart TB
    E1(["create / reconnect"]) --> S
    E2(["reverse the direction"]) --> S
    E3(["activity popup confirmed"]) --> S
    E4(["import"]) --> S
    S["ActivitySequence · story/domain<br/>numbered when it starts at an actor<br/>lowest free sequence number<br/>cascade on an edit<br/>parallel activities<br/>one value for no sequence number"]:::deep
    S -->|"sequence number changes"| X["one handler applies and reverts"]
    classDef deep fill:#0969da,stroke:#0550ae,color:#ffffff
```

A snapshot of the activities goes in, sequence number changes come out. The
test surface is one domain spec without test doubles.

**Problem.** Four triggers change sequence numbers, and each decides in a
different module, with its own reversal for undo.

**Solution.** One domain object gets a snapshot of the activities per command
and returns the sequence number changes; one handler applies them.

- Locality: the sequence number rules in one place
- Interface: an event goes in, changes come out
- Tests: a domain spec without test doubles
- The mutation gate covers the rules
- The registry state that nobody reads goes away
- "No sequence number" gets one encoding instead of four

> ADR ARC-7 plans this object. The array of sequence numbers that parallel
> activities may share (`multipleNumberRegistry`) is read only to be written
> back and to be restored on undo. No decision depends on it, and three
> methods around it have no production caller.

## <a id="prepare-document"></a>2. Preparing a story document becomes one domain module

**Strong** · in-process

- `src/story/service/DomainStoryImportService.ts` (333),
  `ImportRepairService.ts` (53), `ExportFileParser.ts` (572),
  `storyDocumentTextReader.ts` (42)
- `src/story/domain/importRepair.ts` (219)
- Rebuilt by hand in
  `src/story/service/__tests__/DomainStoryImportService.spec.ts:33-126` and
  `src/__tests__/fakes/FakeEditorSessionPort.ts:541-568`

**Before: the order belongs to the caller**

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 480}}}%%
flowchart TB
    subgraph PREP["DomainStoryImportService.prepare() · service · 7 injected dependencies"]
        direction TB
        P1["parseExportFile<br/>ExportFileParser · 572 lines"]
        P2["ImportRepairService · 6 pass-throughs<br/>whitespace, BPMN fields, prune,<br/>element types before 0.5,<br/>annotation height, sequence numbers"]
        P3["validateRetainedGeometry"]
        P1 --> P2 --> P3
    end
    P2 -.-> DOM["importRepair.ts · story/domain<br/>7 functions, none orders the others"]
    TR["storyDocumentTextReader<br/>restates parse, prune, validate"]:::leak -. "copies the order" .-> PREP
    FK["FakeEditorSessionPort<br/>rebuilds reject and prune"]:::leak -. "copies the order" .-> PREP
    PREP --> MAT["materialize()<br/>resolves group nesting while drawing"]:::leak
    classDef leak fill:#ffebe9,stroke:#cf222e,color:#82071e
```

**After: folded into one module**

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 480}}}%%
flowchart TB
    I(["import"]) --> PD
    TM(["text merge"]) --> PD
    FK(["fake session port"]) --> PD
    PD["Prepare a story document · story/domain<br/>1 parse, every EGN version<br/>2 validate<br/>3 repair, in the one fixed order<br/>4 resolve group nesting"]:::deep
    PD -->|"prepared story"| DR["DomainStoryImportService<br/>only draws"]
    classDef deep fill:#0969da,stroke:#0550ae,color:#ffffff
```

The story document as read and the resolvable icon names go in, the prepared
story comes out.

**Problem.** The order of the import repairs is the order of statements in a
class with seven injected dependencies; the text reader and the fake rebuild
it.

**Solution.** One domain module takes the story document as read and the
resolvable icon names and returns the prepared story; the import service only
draws.

- Locality: the repair order in one place
- The pass-through `ImportRepairService` goes away
- Tests: a fixture goes in, a story comes out
- The unit spec loses its diagram-js stand-ins
- The parser comes under the mutation gate
- The fake calls the real module

> Follows ADR DOC-2: the repair rules stay pure functions in `story/domain`,
> and the parser still repairs nothing. One hurdle: `ExportFileParser.ts:3`
> imports a type from `iconSet/service`.

## <a id="import-module"></a>3. The import becomes one module

**Strong** · in-process

- `src/modeler/service/ImportTransaction.ts` (330), `InPlacePromotion.ts`
  (244), `PromoteCandidate.ts` (30)
- Specs: `ImportTransaction.spec.ts` (1123), `InPlacePromotion.spec.ts` (578)
- Wiring: `src/modeler/infrastructure/DiagramJsModelerAdapter.ts:106-108`

**Before: two modules, one wide seam**

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 480}}}%%
flowchart TB
    subgraph T["ImportTransaction · 330 lines"]
        T1["rehearse · hold still<br/>move the followers · release the sessions"]
    end
    subgraph S["PromotionStrategy · a seam with one production adapter"]
        IP["InPlacePromotion · 244 lines<br/>apply in place · redraw · last fallback"]
        PC["PromoteCandidate · one call"]
        IP --> PC
    end
    T1 -->|"prepared, document, heldStill"| IP
    IP -->|"retired, invalidatesWork, stopsReplay<br/>and it throws in two cases"| T1
    linkStyle 1,2 stroke:#cf222e,stroke-width:2px
```

Production wires one strategy. Each spec rebuilds the other side by hand.

**After: one interface**

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 480}}}%%
flowchart TB
    D(["story document"]) --> IM["Import · modeler/service<br/>rehearse · hold still<br/>apply in place · redraw<br/>swap as the fallback<br/>move the followers"]:::deep
    IM --> O(["what the import read:<br/>version, removed connections"])
    IM -. "seam that stays" .-> P["EditorSessionPort<br/>two adapters: diagram-js and the fake"]
    classDef deep fill:#0969da,stroke:#0550ae,color:#ffffff
```

**Problem.** An import runs through two modules whose shared interface is
almost as large as the implementation behind it; each spec rebuilds the other
side by hand.

**Solution.** One module with the interface "import this story document" that
returns what the import read; the swap stays a private fallback.

- The hypothetical seam goes away
- Locality: one import, one module
- Tests: one spec, no strategy stand-ins
- The result is a return value, not a side channel

> ADR ARC-6 names the promotion strategy as exchangeable. Since ADR ARC-8 only
> one is in force, so ARC-6 would need a History entry; its intent stays.

## <a id="session-operations"></a>4. The session port speaks in whole operations

**Strong** · ports & adapters

- `src/modeler/domain/ports/EditorSessionPort.ts` (274)
- `src/modeler/infrastructure/DiagramJsEditorSessions.ts` (174)
- `src/__tests__/fakes/FakeEditorSessionPort.ts` (568),
  `editorSessionPortContract.ts` (601)
- The recipe: `ImportTransaction.ts:159-174`, `InPlacePromotion.ts:138-142`
  and `213-219`, `VisualExportService.ts:113-119`

**Before: the caller assembles the recipe**

```mermaid
sequenceDiagram
    participant C as Caller
    participant P as EditorSessionPort
    C->>P: importer(live).prepare(document)
    C->>P: iconCatalog(live).readHostRegistrations()
    C->>P: createCandidate()
    C->>P: iconCatalog(candidate).restoreHostRegistrations(registrations)
    C->>P: importer(candidate).materialize(prepared)
    C->>P: viewport(candidate).set(view)
    Note over C,P: 4 copies of this recipe · 16 port methods · 22 failure points in the fake
```

**After: one operation, the rules behind the seam**

```mermaid
sequenceDiagram
    participant C as Caller
    participant P as EditorSessionPort
    C->>P: draw this story document into an empty session
    Note over P: host registrations first<br/>a prepared story only once<br/>clear only after holding still
```

The contract checks the order for both adapters, and the fake needs no guard
rules of its own.

**Problem.** The port offers six lifecycle methods and ten accessors per
editor session; only the caller knows the right order, and the fake guards
against misuse more strictly than the real adapter.

**Solution.** The port offers the operations its callers think in: draw a
story document, hold a session still, fetch what a redraw needs.

- The ordering rules move behind the seam
- Four copies become one call
- The fake loses most failure points
- Leverage: import, redraw, visual export

> The price: atomicity inside one operation is then shown by the contract and
> the browser specs, no longer by one unit spec per failure point. Easier after
> candidates 2 and 3. ADR ARC-6 states the once-only rule in its text and
> would need a History entry.

## <a id="group-tree"></a>5. `GroupTree` owns nesting, cycle protection and adoption

**Strong** · in-process

- `src/modeler/infrastructure/updater/DomainStoryUpdater.ts` (463)
- `src/story/domain/groupMembership.ts` (25), `groupRemoval.ts` (60)
- `src/modeler/infrastructure/modeling/storyTree.ts` (13),
  `GroupMemberKeeping.ts` (80)
- `src/modeler/infrastructure/copy-paste/CutKeepingGroupMembers.ts` (113)

**Before: the rules lie in the adapter**

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 480}}}%%
flowchart BT
    subgraph INF["infrastructure · DomainStoryUpdater.ts · 463 lines"]
        CROP["connection cropping · lines 435-456"]
        MIRROR["element record mirror · lines 119-142, 403-433"]
        RULES["group rules · lines 144-401<br/>target group, cycle protection, adoption<br/>on live diagram-js parent chains"]:::leak
        CROP ~~~ MIRROR ~~~ RULES
    end
    subgraph DOM["domain"]
        GM["groupMembership.ts · 25 lines<br/>one point-in-rectangle test"]
        GR["groupRemoval.ts · 60 lines"]
    end
    RULES -. "asks only this" .-> GM
    RULES ~~~ GR
    classDef leak fill:#ffebe9,stroke:#cf222e,color:#82071e
```

Nine browser tests cover the group rules
(`ModelingCommands.browser.spec.ts:215-510`); `updater/` has no spec of its
own.

**After: the domain decides, the adapter applies**

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 480}}}%%
flowchart BT
    subgraph INF["infrastructure · DomainStoryUpdater"]
        CROP["connection cropping"]
        MIRROR["element record mirror"]
        AP["applies the decision through modeling.moveShape"]
        CROP ~~~ MIRROR ~~~ AP
    end
    subgraph DOM["domain"]
        GT["GroupTree · story/domain<br/>a target group without a cycle<br/>which elements a group adopts<br/>which members a removal keeps"]:::deep
    end
    AP -->|"snapshot in, decision out"| GT
    classDef deep fill:#0969da,stroke:#0550ae,color:#ffffff
```

A domain spec without test doubles covers the rules; the browser tests keep
undo and the transaction.

**Problem.** Where a group may land and which elements it adopts is decided by
a diagram-js interceptor, while the domain only knows a point-in-rectangle
test.

**Solution.** One domain object answers the three questions over a snapshot,
as the removal of a group already does today; the updater applies the
decision.

- Locality: the group rules in one place
- Tests: a domain spec without test doubles
- The mutation gate covers the rules
- One snapshot for adoption and removal
- The updater shrinks to translation
- The hint flags between the two halves go away

> ADR ARC-7 names this object, ADR EDT-6 covers the removal. Today the two
> halves coordinate through the hint flags `groupAdoption` and
> `groupTeardown`.

## <a id="icon-catalog"></a>6. The icon set moves into the `IconCatalog`

**Strong** · in-process

- `src/iconSet/service/IconDictionaryService.ts` (280),
  `IconSetImportExportService.ts` (213)
- `src/iconSet/domain/IconCatalog.ts` (67), `HostIconRegistrations.ts` (163)
- `src/modeler/infrastructure/DiagramJsIconAdapter.ts` (305)

**Before: an interface as large as the implementation**

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 480}}}%%
flowchart TB
    AD["DiagramJsIconAdapter<br/>the same sequence 4 times:<br/>did the story document change? · edit ·<br/>dst.config.changed · dst.iconSet.edited"]:::leak
    AD --> DS["IconDictionaryService · 280 lines<br/>19 public methods,<br/>2 of them without a production caller"]
    AD --> IE["IconSetImportExportService · 213 lines<br/>7 public methods"]
    DS --> CAT["IconCatalog · iconSet/domain · 67 lines<br/>holds the artwork, not the icon set"]
    classDef leak fill:#ffebe9,stroke:#cf222e,color:#82071e
```

Seven exported types describe one icon set.

**After: a small interface, the rules behind it**

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 480}}}%%
flowchart TB
    AD["DiagramJsIconAdapter<br/>applies the decision, once"] --> TH["one thin didi class<br/>sanitizer and stylesheet"]
    TH --> CAT["IconCatalog · iconSet/domain<br/>owns the artwork and the icon set<br/>an edit goes in, one decision comes out:<br/>did the icon set change?<br/>did the story document change?<br/>which artwork to publish<br/>which icon names to repaint"]:::deep
    classDef deep fill:#0969da,stroke:#0550ae,color:#ffffff
```

**Problem.** The icon set lies beside the `IconCatalog` in two classes with 26
public methods, and the adapter repeats the same sequence of decision and
events for every edit.

**Solution.** The `IconCatalog` also owns the icon set, and every edit returns
one decision that a thin class and the adapter only apply.

- The interface shrinks, the implementation absorbs both
- The icon set rules come under the mutation gate
- The adapter's sequence exists once
- Tests: domain specs without test doubles
- The fake holds the real object

> ADR ARC-7 leaves the move of the icon set into the catalog explicitly open.
> ADR ICO-2 requires sanitizing before every sink, so "sanitize once" has to
> be checked.

## <a id="editor-engine"></a>7. One engine under both facades

**Worth exploring** · in-process

- `src/modeler/service/EgonClient.ts` (468)
- `src/modeler/infrastructure/DiagramJsModelerAdapter.ts` (320),
  `DiagramJsIconAdapter.ts` (305)
- `src/modeler/infrastructure/collaborative/DiagramJsCollaborativeEngine.ts`
  (356)
- `src/__tests__/helpers/createTestModeler.ts` (101)

**Before: three assemblies that reach past the interface**

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 480}}}%%
flowchart LR
    A1["EgonClient.create<br/>lines 165-209"]:::leak
    A2["DiagramJsCollaborativeEngine<br/>lines 70-93"]:::leak
    A3["createTestModeler<br/>lines 64-76 · used by 23 spec files"]:::leak
    MA["DiagramJsModelerAdapter"]
    IA["DiagramJsIconAdapter"]
    A1 -->|"getSessionOwner()"| MA
    A2 -->|"getSessionOwner() 4 times<br/>onImportRepaired for one call"| MA
    A3 -->|"getDiagram()"| MA
    A3 -->|"fixedDiagram mode"| IA
    IA ~~~ GAP[" "]
    linkStyle 0,1,2,3 stroke:#cf222e,stroke-width:2px
    classDef leak fill:#ffebe9,stroke:#cf222e,color:#82071e
    style GAP fill:none,stroke:none
```

Each of the three wires both adapters and repeats the same teardown order; the
red lines are where it reaches past the interface. The collaborative engine
subscribes to `onImportRepaired` for one call to catch the result of an
import.

**After: one assembly, thin adapters on top**

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 480}}}%%
flowchart TB
    P1["EgonClient ports"] --> EE
    P2["collaborative engine"] --> EE
    P3["test harness"] --> EE
    EE["Editor engine · modeler/infrastructure<br/>assembly and teardown<br/>session owner<br/>an import returns what it read"]:::deep
    classDef deep fill:#0969da,stroke:#0550ae,color:#ffffff
```

The test harness boots the same assembly as production. The test surface is
the engine's interface in the browser tier.

**Problem.** How `DiagramJsModelerAdapter`, `DiagramJsIconAdapter` and the
color picker belong together is written down in three places, and each reaches
past the adapter's interface to do it.

**Solution.** One infrastructure module owns assembly and teardown around the
session owner; the ports of `EgonClient`, the collaborative engine and the
test harness sit thinly on top.

- Locality: the assembly knowledge in one place
- No reaching past the interface
- The test harness boots the production assembly
- The import result is a return value

> Follows ADR API-4 ("the same engine"). The lazy import in `EgonClient` and
> architecture rule E must keep holding. The largest change in this review; it
> gets smaller after candidate 3.

## <a id="session-signal"></a>8. One signal for the change of the editor session

**Worth exploring** · in-process

- `src/modeler/infrastructure/EditorSessionOwner.ts` (326),
  `events/HostEventHub.ts` (200), `replay/SessionReplay.ts` (78)
- `src/modeler/infrastructure/DiagramJsIconAdapter.ts:47-56`,
  `DiagramJsModelerAdapter.ts:113-117`
- `src/modeler/infrastructure/collaborative/DiagramJsCollaborativeEngine.ts:101-107`

**Before: three mechanisms for one fact**

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 480}}}%%
flowchart TB
    IT["ImportTransaction"]:::leak -->|"sessionChanged"| HM["host event hub<br/>of DiagramJsModelerAdapter"]
    IT -->|"sessionChanged"| RP["replay"]
    IP["InPlacePromotion"]:::leak -->|"renew"| OW["EditorSessionOwner"]:::leak
    OW -->|"onPromotion"| HI["host event hub<br/>of DiagramJsIconAdapter"]
    OW -->|"onRenewal"| HI
    OW -->|"onPromotion"| EN["collaborative engine"]
    EN ~~~ GAP[" "]
    classDef leak fill:#ffebe9,stroke:#cf222e,color:#82071e
    style GAP fill:none,stroke:none
```

Red: three senders. The two host event hubs of one client move through
different mechanisms and at different moments.

**After: one sender, one moment**

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 480}}}%%
flowchart LR
    OW["EditorSessionOwner<br/>one signal"]:::deep ==> HM["host event hub<br/>of DiagramJsModelerAdapter"]
    OW ==> HI["host event hub<br/>of DiagramJsIconAdapter"]
    OW ==> RP["replay"]
    OW ==> EN["collaborative engine"]
    classDef deep fill:#0969da,stroke:#0550ae,color:#ffffff
```

The same signal for a promotion and for a redraw in place.

**Problem.** That the live editor session was replaced or redrawn reaches its
followers through three mechanisms, spread over seven files.

**Solution.** The session owner announces it once at a fixed moment, and the
hubs, the replay and the engine subscribe to exactly this signal.

- One mechanism instead of three
- The import module carries no follower ports
- Tests: one contract case per follower
- Locality: who follows is written at the owner

> To keep: the color picker request is cancelled while the host still listens
> to the previous session (`ImportTransaction.ts:258-268`). Follows ADR ARC-6,
> ARC-8 and API-2. `EditorSessionOwner` has no spec of its own today.

## <a id="story-graph"></a>9. A snapshot of the story replaces `ElementRegistryService`

**Worth exploring** · in-process

- `src/modeler/service/ElementRegistryService.ts` (160),
  `src/story/domain/canvasObject.ts` (42)
- `src/modeler/domain/ports/ElementRegistryPort.ts` (13)
- `src/modeler/infrastructure/elements/DiagramJsElementSnapshots.ts` (234),
  `modeling/storyTree.ts` (13)

**Before: eight getters, 14 call sites, more readers beside them**

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 480}}}%%
flowchart LR
    REG[("diagram-js<br/>element registry")] --> ERS["ElementRegistryService<br/>8 getters return CanvasObject,<br/>formed like diagram-js"]:::leak
    ERS --> L["label dictionary · 3"]
    ERS --> X["export · 2"]
    ERS --> IA["icon adapter · 2"]
    ERS --> NR["numbering registry · 2"]
    ERS --> UH["activity update handler · 2"]
    ERS --> RC["replay · 2"]
    ERS --> AP["activity popup · 1"]
    REG --> ST["storyTreeOf"]:::leak
    REG --> SN["DiagramJsElementSnapshots"]:::leak
    classDef leak fill:#ffebe9,stroke:#cf222e,color:#82071e
```

`getAllCanvasObjects` leaves the groups out, and its loop (lines 57-64) does
not change the result.

**After: one reader, plain data across the seam**

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 480}}}%%
flowchart TB
    REG[("diagram-js<br/>element registry")] --> B["build the snapshot<br/>once per command"]
    B -->|"plain data across the seam"| SG["StoryGraph · story/domain<br/>numbered activities<br/>used icons<br/>labels<br/>groups with their members"]:::deep
    classDef deep fill:#0969da,stroke:#0550ae,color:#ffffff
```

The queries are domain functions on the snapshot. Domain specs work with
literals instead of cast stubs.

**Problem.** Eight list getters hand objects formed like diagram-js to 14 call
sites in three features, and beside them further modules build their own
projection of the registry.

**Solution.** Infrastructure builds one plain snapshot of the domain story per
command, and the queries become domain functions on it.

- One reader of the registry
- Only data crosses the seam
- Tests: literals instead of cast stubs
- Leverage: the base for `ActivitySequence` and `GroupTree`

> ADR ARC-7 plans `StoryGraph` as the replacement for `CanvasObject`.

## <a id="element-record"></a>10. The element record comes from one projection

**Worth exploring** · in-process

- `src/modeler/infrastructure/updater/DomainStoryUpdater.ts` (463)
- `src/modeler/infrastructure/update-handler/handler/activityUpdateHandler.ts`
  (222)
- `src/modeler/infrastructure/replace/DomainStoryReplace.ts` (49)
- `src/story/domain/businessObject.ts` (12), `unknownFields.ts` (243)
- `src/story/service/DomainStoryExportService.ts` (88)

**Before: the same facts twice, mirrored per command**

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 480}}}%%
flowchart LR
    U1["updater: 4 shape commands,<br/>executed and reverted"] --> ER
    U2["updater: 6 connection commands"] --> ER
    U3["the direction change mirrors by itself"] --> ER
    U4["replace writes after the command returned"] --> ER
    CE["canvas element · diagram-js<br/>holds geometry and ends too"] -.- ER["element record<br/>the type declares 8 fields,<br/>15 are known"]:::leak
    classDef leak fill:#ffebe9,stroke:#cf222e,color:#82071e
```

The export collects the records, so it is right only if every write path
has kept up.

**After: one place knows the mapping**

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 480}}}%%
flowchart TB
    CE["canvas element<br/>geometry, ends, group"] --> PR
    RC["live record<br/>label, sequence number, color, unknown fields"] --> PR
    PR["projection · story/domain · at export"]:::deep --> SR(["saved element record"])
    classDef deep fill:#0969da,stroke:#0550ae,color:#ffffff
```

No mirror per command, so a new command cannot forget it. The export already
projects the size of an annotation this way.

**Problem.** The geometry and the ends of an element lie on the canvas element
and once more on its element record, and every command has to keep both equal.

**Solution.** The live record keeps only what the canvas does not hold, and
one projection builds the saved element record from both at export.

- Locality: one place knows the mapping
- No mirror per command
- New commands cannot forget anything
- Tests: a projection spec in the domain

> ADR DOC-3 and ARC-4 already allow a projection at export. The real price is
> the field order of ADR DOC-4: the projection would have to know whether a
> route was edited. One reviewer rated this candidate Speculative.

## <a id="interaction-choice"></a>11. One module decides which interaction an element opens

**Worth exploring** · in-process

- `src/modeler/infrastructure/labeling/DomainStoryLabelEditingProvider.ts`
  (354)
- `src/modeler/infrastructure/popup/DomainStoryPopupService.ts` (409)
- `src/modeler/infrastructure/editor-actions/DomainStoryEditorActions.ts` (92)
- `src/modeler/infrastructure/interaction/DomainStoryInteractions.ts` (52)
- `src/story/domain/labelPolicy.ts` (53)

**Before: six sites know the rule**

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 480}}}%%
flowchart TB
    subgraph SITES["six sites, each with its own copy of the rule"]
        direction LR
        S1["double-click · label editing provider"]:::leak
        S2["double-click · popup service"]:::leak
        S3["after create"]:::leak
        S4["on resume"]:::leak
        S5["openIfActivity"]:::leak
        S6["edit key"]:::leak
    end
    LP["labelPolicy · story/domain<br/>canEditLabel is true for an activity"]
    SITES --> LE(["label editor"])
    SITES --> AP(["activity popup"])
    LP -. "answers the opposite" .-> LE
    classDef leak fill:#ffebe9,stroke:#cf222e,color:#82071e
```

On a double-click the label editor opens for an activity and is completed
again at once.

**After: one place, one domain decision**

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 480}}}%%
flowchart LR
    T1(["double-click"]) --> DI
    T2(["edit key"]) --> DI
    T3(["after create"]) --> DI
    T4(["resume"]) --> DI
    DI["DomainStoryInteractions<br/>open · pause · resume<br/>asks the domain per element type:<br/>label editor, activity popup or nothing"]:::deep
    DI --> LE(["label editor"])
    DI --> AP(["activity popup"])
    classDef deep fill:#0969da,stroke:#0550ae,color:#ffffff
```

**Problem.** That an activity opens the activity popup and everything else the
label editor is written at six sites, while the domain answers the opposite
for an activity.

**Solution.** `DomainStoryInteractions` also owns opening the interaction for
an element and asks one domain decision per element type.

- Locality: one rule, one place
- No opening and closing again at once
- Tests: a domain spec for the decision
- Fewer listener mocks in the specs

> Follows ADR EDT-7, EDT-8 and ARC-3. Sites:
> `DomainStoryLabelEditingProvider.ts:73-79`, `125-127` and `315-318`;
> `DomainStoryPopupService.ts:55-57` and `119`;
> `DomainStoryEditorActions.ts:87-88`.

## <a id="smaller-candidates"></a>Smaller candidates

| Candidate                                                                   | Finding                                                                                                                                                                                                                                                          | Strength        |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| `HostListeners` delivers only the latest value                              | The bookkeeping for wrapped listeners exists twice (`CollaborativeElements.ts:125-139`, `CollaborativeGestureWatch.ts:75-89`), and the rule "a listener that changed the state has delivered the newer value" three times (`GestureTracker.ts:134-149` as well). | Worth exploring |
| The label dictionary is a projection in the domain                          | Removing duplicates, ordering and rename conflicts lie in `LabelDictionaryService.ts` beside the `CommandStack`; `labelDictionary/domain` holds 37 lines of types.                                                                                               | Worth exploring |
| The layout of an activity's label and sequence number badge is one geometry | Spread over `src/modeler/domain/labeling/position.ts`, `src/shared/infrastructure/numbering.ts` and constants in `DomainStoryRenderer.ts`. Low urgency: the renderer hardly changes any more.                                                                    | Worth exploring |
| `ElementType` and one list of offers from the icon set                      | The palette, the context pad and the replace options each compose the prefix and the icon name by themselves.                                                                                                                                                    | Speculative     |
| The rule "report only when the import has drawn" leaves the engine adapter  | `DiagramJsCollaborativeEngine.ts:65-67`, `116-131` and `249-284`. Testable only in the browser tier today, while the sister rule in the client has a unit spec.                                                                                                  | Speculative     |

## <a id="top-recommendation"></a>Top recommendation

**[`ActivitySequence` owns the sequence numbers](#activity-sequence).** Three
of the five commits up to `fcf9c90` fix sequence numbers or the activity
popup, each in several of the modules this candidate merges, and ADR ARC-7
already plans the object.
