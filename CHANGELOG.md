# Changelog

## [0.7.1](https://github.com/Miragon/egon-core/compare/v0.7.0...v0.7.1) (2026-12-30)


### 🛠️ Misc

* **deps:** bump Miragon/actions/pin-npm-dependencies from 1.1.0 to 1.2.0 in the github-actions-all group ([#499](https://github.com/Miragon/egon-core/issues/499)) ([2f18ad5](https://github.com/Miragon/egon-core/commit/2f18ad5a9d9639ee60d759a26064c3c5e714e053))

## [0.7.0](https://github.com/Miragon/egon-core/compare/v0.6.2...v0.7.0) (2026-12-27)


### ⚠ BREAKING CHANGES

* `EgonClient.alignToOrigin()` and `ViewportPort.alignToOrigin()` are removed, and `fitToScreen()` no longer moves the story to positive coordinates or fires `story.changed`. A host that needs the move registers `@bpmn-io/align-to-origin`, or a module of its own, through `additionalModules` (see "Aligning the story to the origin" in `docs/Client.md`). A test double of `ViewportPort` drops the method.

### 🎉 New Features

* a collaborative host can make the domain story read-only ([#494](https://github.com/Miragon/egon-core/issues/494)) ([ad0b21c](https://github.com/Miragon/egon-core/commit/ad0b21c66d1fdc698f79a8b8af873e76aa818cbf))
* a palette entry clicked without a pointer places its element in the free area ([#489](https://github.com/Miragon/egon-core/issues/489)) ([f700ee9](https://github.com/Miragon/egon-core/commit/f700ee9bacb9a9fabc29a94e2d5a6b8aeab36fa5))
* a view change is the user's only by its input, so a host's keeps the open interaction ([#491](https://github.com/Miragon/egon-core/issues/491)) ([7266f4e](https://github.com/Miragon/egon-core/commit/7266f4e383aeef78a614fe144a39a5e7dc325a7f))
* an extension module can tell the live editor session ([#487](https://github.com/Miragon/egon-core/issues/487)) ([dd7d05d](https://github.com/Miragon/egon-core/commit/dd7d05d19156a5aec27e9a1349ef1dad5cf9b8e7))
* an import fires import.render.start and import.done ([#488](https://github.com/Miragon/egon-core/issues/488)) ([7dc27fc](https://github.com/Miragon/egon-core/commit/7dc27fc1572f82b3bef5f7c2cdde1a732f108517))
* hand hosts the text of a new story document ([#485](https://github.com/Miragon/egon-core/issues/485)) ([03c6277](https://github.com/Miragon/egon-core/commit/03c6277be3069d7006a18d88b12acaa0c45ba7d9))
* tell hosts why an import refuses a story document, as data ([#486](https://github.com/Miragon/egon-core/issues/486)) ([652d391](https://github.com/Miragon/egon-core/commit/652d391731f2600e7f39972be14514b1045acee4))
* the activity popup asks before it opens ([#490](https://github.com/Miragon/egon-core/issues/490)) ([3f798b1](https://github.com/Miragon/egon-core/commit/3f798b14a1c480b1784c65d32c605517673ff1c9))
* the collaborative entry exports a read-only viewer ([#495](https://github.com/Miragon/egon-core/issues/495)) ([333d3a1](https://github.com/Miragon/egon-core/commit/333d3a1d03c0cdafc234eb51f5251dcf3a611a95))
* the text merge on an entry that loads without diagram-js or a DOM ([#484](https://github.com/Miragon/egon-core/issues/484)) ([d2f6914](https://github.com/Miragon/egon-core/commit/d2f6914b2bf38400baaa54f06544400b3d1a0829))


### 🐞 Bug Fixes

* a destroyed client is released when it opened the first activity popup or color picker ([#473](https://github.com/Miragon/egon-core/issues/473)) ([76ddfca](https://github.com/Miragon/egon-core/commit/76ddfca8c8cf94df60ce26cb51d04a7e89e18347))
* a fit leaves the view as it is when the story is too large for it ([#483](https://github.com/Miragon/egon-core/issues/483)) ([5670fba](https://github.com/Miragon/egon-core/commit/5670fba602d87d72e9a37da76a2bbd5cfd3cb9f6))
* a paste after an import draws what the user copied ([#470](https://github.com/Miragon/egon-core/issues/470)) ([dec0c80](https://github.com/Miragon/egon-core/commit/dec0c8017d0125cb98d767f863f30d8ee33dd22b))
* an element whose artwork styles a marker as none can be dragged, placed and pasted ([#472](https://github.com/Miragon/egon-core/issues/472)) ([172dd08](https://github.com/Miragon/egon-core/commit/172dd083c287b85767108c6ed5cbf149484798ff))
* an import names the element whose position lies past the 32-bit floats ([#476](https://github.com/Miragon/egon-core/issues/476)) ([5ad6044](https://github.com/Miragon/egon-core/commit/5ad60445df71413019d4da2da41e2dbe0286a5f0))
* an import refuses a legacy story document whose export it could not import again ([#475](https://github.com/Miragon/egon-core/issues/475)) ([8d6ef78](https://github.com/Miragon/egon-core/commit/8d6ef788766f0aa739aacf8293525ab9ddcd54ff))
* deleting many selected elements takes near-linear time ([#474](https://github.com/Miragon/egon-core/issues/474)) ([3a1f04e](https://github.com/Miragon/egon-core/commit/3a1f04e03f16a75f522975cccfff375eca14c374))
* name every bundled work in the notices, and draw the glyphs with Lucide instead of bpmn-font ([#479](https://github.com/Miragon/egon-core/issues/479)) ([b0ed5a2](https://github.com/Miragon/egon-core/commit/b0ed5a2babc182ffafc39ba3a6373adb137ea626))


### 🔨 Refactoring

* align to the origin with the core's own command ([#477](https://github.com/Miragon/egon-core/issues/477)) ([9254863](https://github.com/Miragon/egon-core/commit/925486307bdf3c842c90b03a2c98cb6fe42c9434))
* drop alignToOrigin, and fitToScreen only fits the view ([#481](https://github.com/Miragon/egon-core/issues/481)) ([366a17f](https://github.com/Miragon/egon-core/commit/366a17f4f5ccf4163275f8dbe13b51d38749c81f))
* one editor engine under both facades ([#493](https://github.com/Miragon/egon-core/issues/493)) ([9072c9e](https://github.com/Miragon/egon-core/commit/9072c9e885e4083854e70904639a4e17d19aa73d))
* one rule decides what a host hears during an import ([#492](https://github.com/Miragon/egon-core/issues/492)) ([d83aa7b](https://github.com/Miragon/egon-core/commit/d83aa7b5d663c07dc14c4f228cb27e9ff15d9d54))
* strings, comments and docs say the glossary's words ([#496](https://github.com/Miragon/egon-core/issues/496)) ([aaa0664](https://github.com/Miragon/egon-core/commit/aaa0664c639e732b33de724a455a4eebdab2ba36))

## [0.6.2](https://github.com/Miragon/egon-core/compare/v0.6.1...v0.6.2) (2026-12-23)


### 🛠️ Misc

* remove conductor config ([#453](https://github.com/Miragon/egon-core/issues/453)) ([bb7bc8a](https://github.com/Miragon/egon-core/commit/bb7bc8a319b5ff60625a2af962a77382782f61fe))
* use pin-npm-dependencies from Miragon/actions ([#451](https://github.com/Miragon/egon-core/issues/451)) ([e177b54](https://github.com/Miragon/egon-core/commit/e177b54b57d22432995cf49309076a4b0a4ab768))

## [0.6.1](https://github.com/Miragon/egon-core/compare/v0.6.0...v0.6.1) (2026-12-23)


### 🐞 Bug Fixes

* **deps:** move to the modeler suite's 2026-12-22 release ([#440](https://github.com/Miragon/egon-core/issues/440)) ([3dde3de](https://github.com/Miragon/egon-core/commit/3dde3dedb0477c801f4900b526f379923c91b42f))

## [0.6.0](https://github.com/Miragon/egon-core/compare/v0.5.0...v0.6.0) (2026-12-23)


### ⚠ BREAKING CHANGES

* the `conflictingIds` of a `MergeConflictError` thrown by `mergeDomainStoryText` name a field by its JSON Pointer instead of a dotted path: `/domainStory/title` instead of `domainStory.title`, `/iconSet/actors/Person` instead of `iconSet.actors.Person`, and `/origin` instead of `origin` for an unknown envelope field. In a key, `~` is written `~0` and `/` is written `~1`, and dots stay. Element ids are unchanged, except that an id that begins with `/` or `~` gets a `~` before it. A host that reads these names takes one that begins with `/` as a field and every other one as an element.
* an import rejects a story document whose groups nest more than 1,000 deep, and the text merge reports such a result as a conflict. Before, such a document was imported, and removing its groups failed from about 2,000 levels. A host that imports such a file now gets an error such as `element "g1000".parent: the group lies in "g999" at nesting depth 1001, deeper than 1000`. A merge whose sides together nest that deep throws a `MergeConflictError` that names every group past the limit.
* ReplayState.activityNumber is now sequenceNumber; the defaultIcons export of egon-core/icons is now starterIcons; EgonClientConfig.defaultIcons is now initialIconSet; LabelEntry and LabelRename carry label and originalLabel instead of name and originalName.
* an import, and the text merge, reject a story document with a value nested more than 1,000 levels deep. Before, Chromium imported such a document up to between 4,000 and 8,000 levels and failed with a RangeError beyond; Node failed from 2,000 levels. A host that imports such documents must flatten the deep values before the import.
* an extension module can no longer stop an event the core relies on (lifecycle, element and view changes, command hooks other than canExecute, the end of a gesture or of the label editor, dst.* events): the stop is ignored and reported through reportError. In 0.5.0 such a stop skipped the core's listeners, and an import whose diagram.clear was stopped drew the new story on top of the old one; such an import now succeeds and shows only the new story.

### 🐞 Bug Fixes

* a destroyed client leaves no listener on the page, whatever the user had open ([#435](https://github.com/Miragon/egon-core/issues/435)) ([e41abc8](https://github.com/Miragon/egon-core/commit/e41abc827183df102926d7385a78dbbbbb72c7ff))
* a destroyed client leaves no observer or aliased page listener behind ([#443](https://github.com/Miragon/egon-core/issues/443)) ([74f0314](https://github.com/Miragon/egon-core/commit/74f0314eb4d2b72a6b962d003b4240eb414760b7))
* a group stays a member of a group whose own reference does not resolve ([#401](https://github.com/Miragon/egon-core/issues/401)) ([e268959](https://github.com/Miragon/egon-core/commit/e268959bd3163b8fed952eab2c92d1a9ccb0e35b))
* an annotation or group whose element type carries a suffix keeps its annotation links on recolor and its own default size ([#415](https://github.com/Miragon/egon-core/issues/415)) ([dffaae8](https://github.com/Miragon/egon-core/commit/dffaae81cae3fb6591b110f44a61fd28dbe1ce7d))
* an extension module can no longer stop an event the core relies on ([d18e7fc](https://github.com/Miragon/egon-core/commit/d18e7fc530053356dcb59338a6d1885d0f07b31c))
* an icon name may contain an element type, and no element type is compared whole ([#426](https://github.com/Miragon/egon-core/issues/426)) ([ca6ef4f](https://github.com/Miragon/egon-core/commit/ca6ef4fe8306ae8eef817128fa087e96a95dcd00))
* an icon set with thousands of icons is stored and styled in linear time ([#422](https://github.com/Miragon/egon-core/issues/422)) ([26e2bcb](https://github.com/Miragon/egon-core/commit/26e2bcbe6d08c8e62b6123216ebd13023a4fafbf))
* an import after the user copied an element shows only the imported story ([#398](https://github.com/Miragon/egon-core/issues/398)) ([a086581](https://github.com/Miragon/egon-core/commit/a086581225cbf7b3d14d2f846f6a63e70274935a))
* an import fills missing sequence numbers in linear time ([#421](https://github.com/Miragon/egon-core/issues/421)) ([06d3fb3](https://github.com/Miragon/egon-core/commit/06d3fb3c9eeb027cb56c93189afc61a2fcf3ea55))
* an import nests a chain of groups in linear time, whatever order the story document lists them in ([#418](https://github.com/Miragon/egon-core/issues/418)) ([07f6e41](https://github.com/Miragon/egon-core/commit/07f6e41dfba237462748bb26960cb8497806e24d))
* an import or text merge rejects groups nested more than 1,000 deep ([#428](https://github.com/Miragon/egon-core/issues/428)) ([8f1c53c](https://github.com/Miragon/egon-core/commit/8f1c53caf73c5b8d021bc2777a93e7fde4a917f3))
* an import rejects values nested more than 1,000 levels deep, and unknown fields are copied, compared and written without recursion ([#423](https://github.com/Miragon/egon-core/issues/423)) ([6dcbc25](https://github.com/Miragon/egon-core/commit/6dcbc25e8f69eb228a718bac7736af22f8748f72))
* building the replay of a long domain story takes linear time and never overflows the stack ([#420](https://github.com/Miragon/egon-core/issues/420)) ([a549978](https://github.com/Miragon/egon-core/commit/a54997871d05116d61b439c0c75b6f280ac4b3a0))
* deeply nested groups are placed, removed and cut without overflowing the stack ([#425](https://github.com/Miragon/egon-core/issues/425)) ([8efac82](https://github.com/Miragon/egon-core/commit/8efac82d173e747c10f38ebd74fae3d5578f5e7d))
* editing never nests groups more than 1,000 deep ([#427](https://github.com/Miragon/egon-core/issues/427)) ([c0d5d1f](https://github.com/Miragon/egon-core/commit/c0d5d1fef2858c760596be6e6f9a5747face9d80))
* every drawn artwork refers only to its own definitions ([#444](https://github.com/Miragon/egon-core/issues/444)) ([cea9340](https://github.com/Miragon/egon-core/commit/cea9340f57d0c0430b32c664637d9f44467b6fee))
* growth specs tell a linear pass from a quadratic one on a busy machine ([#437](https://github.com/Miragon/egon-core/issues/437)) ([0f8d515](https://github.com/Miragon/egon-core/commit/0f8d515642dc9a33219f932b315ddd4eaf46ddb3))
* labels and getIcons() no longer misread an icon name or a suffixed element type ([#410](https://github.com/Miragon/egon-core/issues/410)) ([525981e](https://github.com/Miragon/egon-core/commit/525981e592996e62160681399b381a8eea9c6db5))
* resolving element references takes linear time in the depth of group nesting ([#406](https://github.com/Miragon/egon-core/issues/406)) ([9987132](https://github.com/Miragon/egon-core/commit/9987132ce09469512eebe5faa199bc1e15f4bb2d))
* selecting every element of a long domain story takes near-linear time ([#447](https://github.com/Miragon/egon-core/issues/447)) ([092be5a](https://github.com/Miragon/egon-core/commit/092be5a85c3d2b7300aff5a531cd7d5e5c98c590))
* starting a replay of a long domain story takes linear time ([#439](https://github.com/Miragon/egon-core/issues/439)) ([267493c](https://github.com/Miragon/egon-core/commit/267493cee3342cd4f52960eab049ac5066946cc2))
* the published type declarations resolve under moduleResolution node16 and nodenext ([#399](https://github.com/Miragon/egon-core/issues/399)) ([b59f095](https://github.com/Miragon/egon-core/commit/b59f095e02d86e70efcc486b205b35c6daea10c3))
* the text merge of a large story document takes linear time ([#429](https://github.com/Miragon/egon-core/issues/429)) ([fa354cb](https://github.com/Miragon/egon-core/commit/fa354cb81f4e22516fef4f533a692c696847eb80))
* the text merge resolves element references by the import's own rules ([#403](https://github.com/Miragon/egon-core/issues/403)) ([bc3403e](https://github.com/Miragon/egon-core/commit/bc3403ea80822463b4705bf46d510ba70571ea0c))
* two conflicts of the text merge never share one name ([#445](https://github.com/Miragon/egon-core/issues/445)) ([6679552](https://github.com/Miragon/egon-core/commit/66795522231b475ea29ef5c4466d9886387172fd))
* two icons whose names differ only in case keep their own artwork and replace entries ([#436](https://github.com/Miragon/egon-core/issues/436)) ([c408d5a](https://github.com/Miragon/egon-core/commit/c408d5aeaf2202eedd2e66eb0b9b6efcae339334))


### 🔨 Refactoring

* a listener on the event bus cannot stop an event by returning a value ([#402](https://github.com/Miragon/egon-core/issues/402)) ([a19385e](https://github.com/Miragon/egon-core/commit/a19385eb64f9c5953cad1d4d99bab46cb5aead4e))
* an element record's references are resolved in one module ([#405](https://github.com/Miragon/egon-core/issues/405)) ([3cdbfa4](https://github.com/Miragon/egon-core/commit/3cdbfa4d67f3ba2a0671e7ac340136033c131d9b))
* ElementType names the annotation, the annotation link and the work object in glossary terms ([#416](https://github.com/Miragon/egon-core/issues/416)) ([0bc830a](https://github.com/Miragon/egon-core/commit/0bc830acbe68ae2d78ba5628ca30c050e80d0b0c))
* every event the core listens to or fires has a typed, classified name ([#419](https://github.com/Miragon/egon-core/issues/419)) ([fe737a5](https://github.com/Miragon/egon-core/commit/fe737a5451bccdcccc90a93823749eaa12a99ab2))
* one domain module composes and parses an element type ([#408](https://github.com/Miragon/egon-core/issues/408)) ([3eff1c3](https://github.com/Miragon/egon-core/commit/3eff1c331dbd876badec329e386862f28a839866))
* the domain test for an annotation link is named isAnnotationLink ([#407](https://github.com/Miragon/egon-core/issues/407)) ([1b51432](https://github.com/Miragon/egon-core/commit/1b514322e93d2427288b45b13758879589812c60))
* the palette, the context pad and the replace options read one list of offers ([#409](https://github.com/Miragon/egon-core/issues/409)) ([5d3f152](https://github.com/Miragon/egon-core/commit/5d3f1525ace5e6c540bc0092336af0006404ea96))
* the public API says sequence number, starter icons, initial icon set and label ([#424](https://github.com/Miragon/egon-core/issues/424)) ([e08d7db](https://github.com/Miragon/egon-core/commit/e08d7db93af74fdf9afc56c89a5cfc44c192a23a))


### 🛠️ Misc

* an import whose clear an extension module stops rejects (superseded before release by the change that keeps such events from being stopped) ([6925054](https://github.com/Miragon/egon-core/commit/6925054e693c213a10724a351acde3b0aa5df61e))
* **deps:** bump the github-actions-all group with 2 updates ([#430](https://github.com/Miragon/egon-core/issues/430)) ([ab29496](https://github.com/Miragon/egon-core/commit/ab294961c571dd95bcf822fef74b2e3aa225a4bc))
* **deps:** bump the npm-minor-patch group with 14 updates ([#431](https://github.com/Miragon/egon-core/issues/431)) ([5fe72b6](https://github.com/Miragon/egon-core/commit/5fe72b69deb858238d3703669f55ac6df241e82d))
* growth specs run in parallel files ([#448](https://github.com/Miragon/egon-core/issues/448)) ([57bb073](https://github.com/Miragon/egon-core/commit/57bb073702e4d6744fcef0143d2f4ddf9717dd19))
* no copy a conflicted merge leaves is committed ([#432](https://github.com/Miragon/egon-core/issues/432)) ([9665b04](https://github.com/Miragon/egon-core/commit/9665b046555fa878e79ea453225b86a7752f6e1a))
* raise the infrastructure line coverage threshold ([#449](https://github.com/Miragon/egon-core/issues/449)) ([80e8c71](https://github.com/Miragon/egon-core/commit/80e8c71369683b1827d6c5e2074b9110f2e12c6c))
* the browser suite fails when diagram-js or the core stops an event the core relies on ([#446](https://github.com/Miragon/egon-core/issues/446)) ([b02c1cf](https://github.com/Miragon/egon-core/commit/b02c1cf529f82e1d9a5405ea29b3c6cb58cbe203))

## [0.5.0](https://github.com/Miragon/egon-core/compare/v0.4.0...v0.5.0) (2026-12-18)


### ⚠ BREAKING CHANGES

* the fields of the public Scope type (granularity, pointInTime, domainPurity) admit any string besides their enum members, because an import keeps a scope value the enums do not name. A host that assigns a scope field to an enum-typed variable or checks a switch over the enums for exhaustiveness no longer compiles; give it a default case. See ADR DOC-4.

### 🎉 New Features

* the public Scope type admits the scope values an import keeps ([#366](https://github.com/Miragon/egon-core/issues/366)) ([1d24c3f](https://github.com/Miragon/egon-core/commit/1d24c3f952dc8fb395b45c40bc603401217a8360))


### 🐞 Bug Fixes

* a destroyed client no longer throws from a pending palette tooltip ([#391](https://github.com/Miragon/egon-core/issues/391)) ([8bdbc78](https://github.com/Miragon/egon-core/commit/8bdbc78323c5ef2b7cdc5fe46f57afe141bc4c17))
* a group's removal entry asks the rules like every other removal entry ([#359](https://github.com/Miragon/egon-core/issues/359)) ([5d0584b](https://github.com/Miragon/egon-core/commit/5d0584ba750778f63c7024040e514b63df0d2ca8))
* a paste keeps color and annotation text inside its command ([#284](https://github.com/Miragon/egon-core/issues/284)) ([1ec02f4](https://github.com/Miragon/egon-core/commit/1ec02f48c4513546352c3bd10308311699b7417c))
* a removed group's members keep their stacking order when lifted out ([#344](https://github.com/Miragon/egon-core/issues/344)) ([83d7dd4](https://github.com/Miragon/egon-core/commit/83d7dd440b62cf2a27b1c6bd8c5d259361a92553))
* a rename never reaches an element without a label ([#342](https://github.com/Miragon/egon-core/issues/342)) ([e868051](https://github.com/Miragon/egon-core/commit/e868051ec7eacf32ed28455564faca170dc5db86))
* a reversed activity between work objects gets no sequence number ([#291](https://github.com/Miragon/egon-core/issues/291)) ([3cd4cf4](https://github.com/Miragon/egon-core/commit/3cd4cf4932d351a1672c7bbcfbca859fc9ef3a90))
* accept only sequence numbers from 1 to 9999 ([#295](https://github.com/Miragon/egon-core/issues/295)) ([ff5f742](https://github.com/Miragon/egon-core/commit/ff5f7421f8629d0cf66b34c2b70748246ce385f2))
* activity popup closes on replay, opens on E and skips no-op edits ([#293](https://github.com/Miragon/egon-core/issues/293)) ([e559000](https://github.com/Miragon/egon-core/commit/e559000a3f30cd32f2e4bc5ce94b71080d7db490))
* an annotation is fitted to its text, even when its element record carries a name ([#361](https://github.com/Miragon/egon-core/issues/361)) ([3010830](https://github.com/Miragon/egon-core/commit/3010830e6573e724e7996a980205a1e239d23c66))
* base group membership under the space tool on where elements end up ([#322](https://github.com/Miragon/egon-core/issues/322)) ([a6eec91](https://github.com/Miragon/egon-core/commit/a6eec919c56d971cca9f2f2208345e0487a0cf9e))
* change of type keeps the color, and an annotation recolor reaches every link ([#286](https://github.com/Miragon/egon-core/issues/286)) ([5f3f6ef](https://github.com/Miragon/egon-core/commit/5f3f6effabd09fad5f30166fcae6a005d8c573dd))
* deny a group as the source of an activity or annotation link ([#290](https://github.com/Miragon/egon-core/issues/290)) ([cb46201](https://github.com/Miragon/egon-core/commit/cb46201404c23ae7ca7b8575d3efed3073be0da4))
* import story documents with a null title, description or scope, or an unknown scope value ([#325](https://github.com/Miragon/egon-core/issues/325)) ([d11772f](https://github.com/Miragon/egon-core/commit/d11772fb261719dc1f03a77d9ce47f8d8e6e61df))
* keep a missing sequence number missing after undo ([#321](https://github.com/Miragon/egon-core/issues/321)) ([26fe95e](https://github.com/Miragon/egon-core/commit/26fe95e5a5823978abdc3102b3e08ba306987c7a))
* keep an open label editor or activity popup open when the host's container gets its size back ([#312](https://github.com/Miragon/egon-core/issues/312)) ([a5d88b0](https://github.com/Miragon/egon-core/commit/a5d88b0d6df35bb44546c7788612249dd9c73952))
* PNG export cancellation paths and the colour picker's pointer drag ([#343](https://github.com/Miragon/egon-core/issues/343)) ([521f3b8](https://github.com/Miragon/egon-core/commit/521f3b810f37cfcca43704dd500644ffe83827c3))
* refuse calls on a destroyed client and close four API edge cases ([#294](https://github.com/Miragon/egon-core/issues/294)) ([fcf9c90](https://github.com/Miragon/egon-core/commit/fcf9c90930780bab8a3544dacdd179bae9fbfe9e))
* scope the label editor's lookups to the canvas container ([#340](https://github.com/Miragon/egon-core/issues/340)) ([52639dc](https://github.com/Miragon/egon-core/commit/52639dc6cfec23f26f7034e6b60a1d1d91c27cf8))


### 🔨 Refactoring

* a StoryGraph snapshot of the domain story ([#379](https://github.com/Miragon/egon-core/issues/379)) ([2ad78b5](https://github.com/Miragon/egon-core/commit/2ad78b55f930776331f74d5acd5eb89b9a28017c))
* add ActivitySequence, which decides the sequence numbers of numbered activities ([#328](https://github.com/Miragon/egon-core/issues/328)) ([ab6bf40](https://github.com/Miragon/egon-core/commit/ab6bf4046c6d596b20e10c3be1d8a7df9a40ee07))
* add GroupTree, which decides where a group lands, which members it takes in and which it keeps on removal ([#348](https://github.com/Miragon/egon-core/issues/348)) ([9eb2ff0](https://github.com/Miragon/egon-core/commit/9eb2ff014e451483fba6991c1a281d237e13c77e))
* add prepareStoryDocument, which parses, validates and repairs a story document in one fixed order ([#333](https://github.com/Miragon/egon-core/issues/333)) ([5a6a291](https://github.com/Miragon/egon-core/commit/5a6a2917943f0f21a03d1d6261fe139d1791432f))
* branches that decide nothing go, and the color picker seeds DEFAULT_COLOR ([#365](https://github.com/Miragon/egon-core/issues/365)) ([00cbbb2](https://github.com/Miragon/egon-core/commit/00cbbb2343b26d4537cee86878ebbc501777c022))
* delete the dirty flag; the host tracks saved state ([#323](https://github.com/Miragon/egon-core/issues/323)) ([4aa7ac9](https://github.com/Miragon/egon-core/commit/4aa7ac9bd7e96c7e0e4854aa842520eaf6774015))
* delete the unused filename sanitizer, and the last mutation floor goes ([#364](https://github.com/Miragon/egon-core/issues/364)) ([2b2e9de](https://github.com/Miragon/egon-core/commit/2b2e9de0a635e704df2f4bc19b3b276b5929f5c3))
* DomainStoryUpdater applies GroupTree's landing and new members, and the groupAdoption hint goes ([#351](https://github.com/Miragon/egon-core/issues/351)) ([598a501](https://github.com/Miragon/egon-core/commit/598a5010566822d97b4e5f237cb153f61b333035))
* drop the unused SVG text helpers and a nesting check that can never trigger ([#367](https://github.com/Miragon/egon-core/issues/367)) ([afb51ba](https://github.com/Miragon/egon-core/commit/afb51ba8d47508e18c426f32eece6226975aafd9))
* element records are typed per element type ([#386](https://github.com/Miragon/egon-core/issues/386)) ([521432c](https://github.com/Miragon/egon-core/commit/521432c98e1a1d166fb2397d635cad85f0dba4b3))
* import repair, replay and the renderer ask ActivitySequence for the sequence number ([#329](https://github.com/Miragon/egon-core/issues/329)) ([c492a5a](https://github.com/Miragon/egon-core/commit/c492a5ad51cfa98549a318686e7c3aa1103c0642))
* labels.renameBatch applies a rename by element id ([#347](https://github.com/Miragon/egon-core/issues/347)) ([b12a633](https://github.com/Miragon/egon-core/commit/b12a63358b46a01074535c36935484dcaf335ad7))
* no command mirrors geometry or ends into the element record ([#390](https://github.com/Miragon/egon-core/issues/390)) ([9e851c2](https://github.com/Miragon/egon-core/commit/9e851c2b1555b736a15f40ba4c0272744258dc42))
* one decision chooses the interaction an element opens ([#387](https://github.com/Miragon/egon-core/issues/387)) ([9d136b2](https://github.com/Miragon/egon-core/commit/9d136b2aed12976331d5129cb36dc0b3718c21e5))
* one writer applies sequence number changes on create, reconnect and reversing the direction ([#330](https://github.com/Miragon/egon-core/issues/330)) ([2a24a67](https://github.com/Miragon/egon-core/commit/2a24a6708b65d8250e815817adb9625837fc6617))
* promote rolls back only what the refused moves changed ([#358](https://github.com/Miragon/egon-core/issues/358)) ([fdba2b4](https://github.com/Miragon/egon-core/commit/fdba2b4b52bbd48410d505e4a33ef5e7603b4081))
* remove inert code that looks like live editor state ([#313](https://github.com/Miragon/egon-core/issues/313)) ([f727833](https://github.com/Miragon/egon-core/commit/f727833cfd8a6c09c48aca4dce147a03c5ef5b90))
* sequence numbers are decided over the story graph ([#383](https://github.com/Miragon/egon-core/issues/383)) ([a162d9c](https://github.com/Miragon/egon-core/commit/a162d9c8ae4bef249e3926c9a0b7f17c5c1f7f34))
* the change of type writes no activity ends after its command ([#360](https://github.com/Miragon/egon-core/issues/360)) ([aa78558](https://github.com/Miragon/egon-core/commit/aa785583233f4b1d10361874ccddb028c05161d0))
* the collaborative engine follows the announcement ([#377](https://github.com/Miragon/egon-core/issues/377)) ([3bf54d2](https://github.com/Miragon/egon-core/commit/3bf54d212325bd211f9af75f4998df0bae471b29))
* the EGN parser moves into story/domain under the mutation gate ([#331](https://github.com/Miragon/egon-core/issues/331)) ([fd6afb6](https://github.com/Miragon/egon-core/commit/fd6afb6da68ec84a03a2ef379093f211b0b3b19a))
* the export projects geometry and ends from the canvas ([#388](https://github.com/Miragon/egon-core/issues/388)) ([e868901](https://github.com/Miragon/egon-core/commit/e86890134ff02320d87ddac58a736bb48735c59b))
* the export reads element records through a port; ElementRegistryService goes ([#385](https://github.com/Miragon/egon-core/issues/385)) ([9a4f296](https://github.com/Miragon/egon-core/commit/9a4f296d795b138db9e3d2fd0003489631b5c377))
* the import announces once per run that changed the live session ([#375](https://github.com/Miragon/egon-core/issues/375)) ([9ec21d5](https://github.com/Miragon/egon-core/commit/9ec21d5f51c56eeac9147e3e9d127352d2a7461d))
* the import becomes one module ([#352](https://github.com/Miragon/egon-core/issues/352)) ([d39f758](https://github.com/Miragon/egon-core/commit/d39f7585110768bc38a065fbc313dc3a8116bb6b))
* the import returns what it read, and the collaborative engine stops listening for it ([#354](https://github.com/Miragon/egon-core/issues/354)) ([c563f3f](https://github.com/Miragon/egon-core/commit/c563f3f9a2b70df3b622ae44bc245a5b726b2953))
* the label dictionary projection in labelDictionary/domain (inert) ([#345](https://github.com/Miragon/egon-core/issues/345)) ([bfc89af](https://github.com/Miragon/egon-core/commit/bfc89af42d4c8d950f5a3c16a705766764f6c3b7))
* the label dictionary reads the story graph ([#380](https://github.com/Miragon/egon-core/issues/380)) ([1071125](https://github.com/Miragon/egon-core/commit/10711256a6cf87b95b4ef9d9f896f8f1901e0283))
* the label dictionary service gathers a snapshot and asks the projection ([#350](https://github.com/Miragon/egon-core/issues/350)) ([3c045fa](https://github.com/Miragon/egon-core/commit/3c045fa65da457ab9106a2f48ac1f5b9cee0c68b))
* the label rename reaches diagram-js through LabelRenamePort ([#353](https://github.com/Miragon/egon-core/issues/353)) ([0298fdb](https://github.com/Miragon/egon-core/commit/0298fdbd86396d8d53ca9580f5877800bb1aa0f3))
* the modeler's host subscriptions and the replay follow the announcement ([#376](https://github.com/Miragon/egon-core/issues/376)) ([68c7ccc](https://github.com/Miragon/egon-core/commit/68c7ccc7eac2a9b7891e0ab49cd0368b88470d57))
* the replay walks the story graph ([#384](https://github.com/Miragon/egon-core/issues/384)) ([f587a6b](https://github.com/Miragon/egon-core/commit/f587a6baef37c74c0bd5605ffe9e145ad6d929b6))
* the session owner announces a change of the live session ([#374](https://github.com/Miragon/egon-core/issues/374)) ([e6ddca3](https://github.com/Miragon/egon-core/commit/e6ddca3cd874a32f42b35ab9e44966fb292edbbd))
* the session port draws a copy, so a prepared story draws any number of times ([#368](https://github.com/Miragon/egon-core/issues/368)) ([411df95](https://github.com/Miragon/egon-core/commit/411df95160f6df3ee9a88bf557415decd0c284c9))
* the session port draws a new session in one operation ([#369](https://github.com/Miragon/egon-core/issues/369)) ([4c51e0c](https://github.com/Miragon/egon-core/commit/4c51e0c170259424e00d882ff05a44ff80b8a7b2))
* the session port draws a story in place in one operation ([#371](https://github.com/Miragon/egon-core/issues/371)) ([530c879](https://github.com/Miragon/egon-core/commit/530c87962f64d61da87fca26c28e1a01fda9a672))
* the session port hands on and snapshots a session in one read each ([#372](https://github.com/Miragon/egon-core/issues/372)) ([24cba90](https://github.com/Miragon/egon-core/commit/24cba9092451831b0bcb277c4e93073b12c28e10))
* the session port holds a session still in one operation ([#370](https://github.com/Miragon/egon-core/issues/370)) ([84ba50f](https://github.com/Miragon/egon-core/commit/84ba50f236e498f1cb961ae5c5ac2965804015f0))
* the session port's lifecycle checks hold for both adapters ([#373](https://github.com/Miragon/egon-core/issues/373)) ([c6ba915](https://github.com/Miragon/egon-core/commit/c6ba9151c08d5e800cb3990337f76b583d9bb2b3))
* the story export's icon set comes from one domain function, which the fake session port shares ([#362](https://github.com/Miragon/egon-core/issues/362)) ([dcd5b9b](https://github.com/Miragon/egon-core/commit/dcd5b9b6f189f0c02539adab08ebf72a490c6a9a))
* the story service draws through a port ([#378](https://github.com/Miragon/egon-core/issues/378)) ([9cd6b3a](https://github.com/Miragon/egon-core/commit/9cd6b3a70079229c329db2a90acaf3493b88a2c6))
* used icons are read from the story graph ([#382](https://github.com/Miragon/egon-core/issues/382)) ([f20803b](https://github.com/Miragon/egon-core/commit/f20803bbd32b1094d919415b4435047c2339a32b))


### 📔 Documentation

* add the architecture review of 2026-12-10 ([#296](https://github.com/Miragon/egon-core/issues/296)) ([08bc466](https://github.com/Miragon/egon-core/commit/08bc466029ea42a8297bb8f3109a9d22d27048e4))
* drop deleted group names from a spec, and ADR ARC-5 names its two-client browser specs ([#356](https://github.com/Miragon/egon-core/issues/356)) ([c7c8ea5](https://github.com/Miragon/egon-core/commit/c7c8ea5a369b0785620fe8533f51e7ac7538a852))
* refresh the infrastructure decision audit ([#338](https://github.com/Miragon/egon-core/issues/338)) ([48c028a](https://github.com/Miragon/egon-core/commit/48c028ab620f15cfcdcd3c3f822b7ced7ff4a058))


### 🛠️ Misc

* add egon.io-written fixtures for annotations, nested groups, uploaded icons and parallel activities ([#326](https://github.com/Miragon/egon-core/issues/326)) ([e74f4cc](https://github.com/Miragon/egon-core/commit/e74f4cca42cb6fed69a7b07be184450684f6b6ff))
* adopt Stryker mutation testing as the domain quality gate ([#310](https://github.com/Miragon/egon-core/issues/310)) ([825687e](https://github.com/Miragon/egon-core/commit/825687ecc4a133ff270b0d46b5d2bcf747f8224e))
* **deps:** bump semver from 5.7.2 to 5.7.3 ([#393](https://github.com/Miragon/egon-core/issues/393)) ([21b7df0](https://github.com/Miragon/egon-core/commit/21b7df04f2c9f4d5f01e2de989fa767454d3980a))
* **deps:** bump the github-actions-all group across 1 directory with 7 updates ([#392](https://github.com/Miragon/egon-core/issues/392)) ([a3bdf65](https://github.com/Miragon/egon-core/commit/a3bdf65b94081cbfaa7205185bec5f9bb132c6f1))
* **deps:** bump the npm-major group across 1 directory with 2 updates ([#225](https://github.com/Miragon/egon-core/issues/225)) ([4ee6ae1](https://github.com/Miragon/egon-core/commit/4ee6ae1fa041f5a6c804290001d6392a640074ba))
* **deps:** lock minimatch 11 to the patched 11.0.10 ([#287](https://github.com/Miragon/egon-core/issues/287)) ([b527ba0](https://github.com/Miragon/egon-core/commit/b527ba0bc74653d8ca31f57bd5ade4b610f0e9a4))
* drop the Dependabot Gradle entry for a folder this repo does not have ([#288](https://github.com/Miragon/egon-core/issues/288)) ([2a0abea](https://github.com/Miragon/egon-core/commit/2a0abeab49465ef217c2444d7e5eb4af355ee9c9))
* kill the surviving domain mutants outside the files under refactoring ([#327](https://github.com/Miragon/egon-core/issues/327)) ([57be7af](https://github.com/Miragon/egon-core/commit/57be7afe985687d1a1c949f1a31caab39f69ad56))
* lock clearing an annotation's text as one undo step ([#292](https://github.com/Miragon/egon-core/issues/292)) ([73aa2ad](https://github.com/Miragon/egon-core/commit/73aa2ad52378e71b5c2d9adc7b7bc4230b68ddd4))
* lock replay, group removal, copy and paste, and the SVG export in Playwright journeys ([#317](https://github.com/Miragon/egon-core/issues/317)) ([06cb317](https://github.com/Miragon/egon-core/commit/06cb3176fcd08c6f4c8561079538f0f090d785ca))
* lock the connection grammar under real reconnect and connect drags ([#311](https://github.com/Miragon/egon-core/issues/311)) ([9983d8d](https://github.com/Miragon/egon-core/commit/9983d8d5890e360d9a68ecf5816621c152170059))
* lock the editor's keyboard shortcuts and bind them regardless of module order ([#315](https://github.com/Miragon/egon-core/issues/315)) ([ce5a6f1](https://github.com/Miragon/egon-core/commit/ce5a6f14210e1f12ef68699bb4121ba91b5d41d9))
* lock the label editor event order and group membership under resize and the space tool ([#314](https://github.com/Miragon/egon-core/issues/314)) ([30e245f](https://github.com/Miragon/egon-core/commit/30e245f06e36dd56d36e76a7f4c92b7a90a448af))
* lock undo and redo symmetry of user actions on the exported story ([#316](https://github.com/Miragon/egon-core/issues/316)) ([06c6b33](https://github.com/Miragon/egon-core/commit/06c6b331d0faa4b088dacc21b6282c2c72665699))
* pin the failure paths around a committed import and editor-session promotion ([#341](https://github.com/Miragon/egon-core/issues/341)) ([d76d53a](https://github.com/Miragon/egon-core/commit/d76d53a1102e2149d9f3ea2da104ac8dcb43b7f1))
* report coverage in the CI job summary instead of a PR comment ([#289](https://github.com/Miragon/egon-core/issues/289)) ([bba783f](https://github.com/Miragon/egon-core/commit/bba783f752555788f877e9cf36304efd4af767fe))
* scan with the organization's CodeQL default setup instead of codeql.yml ([#308](https://github.com/Miragon/egon-core/issues/308)) ([4676283](https://github.com/Miragon/egon-core/commit/4676283a2e6279593ef2dcf88060d922c73359f8))
* semantic ratchets in the architecture spec, frozen at today's offenders ([#337](https://github.com/Miragon/egon-core/issues/337)) ([d208129](https://github.com/Miragon/egon-core/commit/d208129feda171686371e77ecf53f2740be86b57))
* the in-place promotion's cases run through the import transaction ([#349](https://github.com/Miragon/egon-core/issues/349)) ([67d7e0e](https://github.com/Miragon/egon-core/commit/67d7e0e4e9cd7118690792b9771f6e7d7bc8aa7a))
* the session fake restores the host's registrations only into an empty session ([#363](https://github.com/Miragon/egon-core/issues/363)) ([a07ab33](https://github.com/Miragon/egon-core/commit/a07ab3396ee8d4a6df11848567e155446f801350))

## [0.4.0](https://github.com/Miragon/egon-core/compare/v0.3.1...v0.4.0) (2026-12-09)


### ⚠ BREAKING CHANGES

* modules passed through additionalModules now see diagram.clear instead of diagram.destroy on each import, because the live diagram is kept. A module that set up per-story state on creation must reset it on diagram.clear.
* ModelerPort no longer declares onColorPickerRequested, onColorPickerClosed, offColorPickerRequested, offColorPickerClosed, confirmPickedColor and cancelColorPicker. Host test doubles drop them; EgonClient no longer opens a color picker over ports passed to create. See ADR API-1 and docs/Client.md for the migration.

### 🎉 New Features

* a gesture tracker that tells gestures from pans and armed tools ([#269](https://github.com/Miragon/egon-core/issues/269)) ([0c64cbb](https://github.com/Miragon/egon-core/commit/0c64cbb13c5ae465428b9532b38a8fa57c59a7bd))
* a host may destroy the collaborative client from any listener ([#270](https://github.com/Miragon/egon-core/issues/270)) ([9581601](https://github.com/Miragon/egon-core/commit/958160175212b32ffd2b455a07a2f6082f362405))
* canonical bytes for the collaborative document text ([#258](https://github.com/Miragon/egon-core/issues/258)) ([163eae1](https://github.com/Miragon/egon-core/commit/163eae1e9bc7ec144f2b9262b933d6f9cc1df360))
* collaborative imports wait for the user action and keep their call order ([#268](https://github.com/Miragon/egon-core/issues/268)) ([63b58ba](https://github.com/Miragon/egon-core/commit/63b58baf93a4cafb882748eaa388ff8f0835e98f))
* elements port, gesture watch and the collaborative elements object, not yet exposed ([#272](https://github.com/Miragon/egon-core/issues/272)) ([8a76283](https://github.com/Miragon/egon-core/commit/8a76283091837115a7cc7f05f2b01018aee05a8c))
* export egon-core/collaborative ([#280](https://github.com/Miragon/egon-core/issues/280)) ([2ad72ee](https://github.com/Miragon/egon-core/commit/2ad72ee4d393641f0e765b09e6fccc009b1deb55))
* icon-set edits fire story.changed ([#260](https://github.com/Miragon/egon-core/issues/260)) ([779cb3f](https://github.com/Miragon/egon-core/commit/779cb3f2cf9be13f1776c6d73b419487d7bc42fa))
* imports apply in place, so the canvas, injector and subscriptions survive ([#276](https://github.com/Miragon/egon-core/issues/276)) ([79905b0](https://github.com/Miragon/egon-core/commit/79905b0349529c7b66a58fd9508477b42e0f1be0)), closes [#243](https://github.com/Miragon/egon-core/issues/243)
* in-place import strategy with redraw and promote fallbacks, not yet wired ([#275](https://github.com/Miragon/egon-core/issues/275)) ([0ea7932](https://github.com/Miragon/egon-core/commit/0ea7932391b60735b2e2ae4ecaf046ca98dc16d2))
* keep unknown fields at every level of a story document ([#253](https://github.com/Miragon/egon-core/issues/253)) ([781f34b](https://github.com/Miragon/egon-core/commit/781f34b68e56e2123576be3f30bf0837fa6eb181))
* listed elements, element boxes and content bounds as domain rules ([#266](https://github.com/Miragon/egon-core/issues/266)) ([63cfae7](https://github.com/Miragon/egon-core/commit/63cfae7b68d5a776fda1c1e9c51b6c5cd60c7362))
* the collaborative client exposes elements and contentBounds ([#278](https://github.com/Miragon/egon-core/issues/278)) ([1852a4e](https://github.com/Miragon/egon-core/commit/1852a4eaf8ea7769e2c493a965ec723ac2a8f378))
* the collaborative client exposes gesture state as interaction, checked with real pointer gestures ([#279](https://github.com/Miragon/egon-core/issues/279)) ([f824fd5](https://github.com/Miragon/egon-core/commit/f824fd525b9ac38c67fff804a2f35033b604260f))
* the collaborative client reaches icons, labels, replay and visual export through extensions ([#274](https://github.com/Miragon/egon-core/issues/274)) ([b2e260e](https://github.com/Miragon/egon-core/commit/b2e260e9a738f48c1824ef7ff6eaeb6f82c5418d))
* the conformance kit checks that a pan runs on through an import ([#277](https://github.com/Miragon/egon-core/issues/277)) ([bec3600](https://github.com/Miragon/egon-core/commit/bec3600129f77c568758c495d54d15806664771d))
* three-way text merge for story documents ([#263](https://github.com/Miragon/egon-core/issues/263)) ([d05cc78](https://github.com/Miragon/egon-core/commit/d05cc78d93096d74ea86d013113c4925f21aad95))
* undoRedoKeys and freeArea options for the collaborative client ([#261](https://github.com/Miragon/egon-core/issues/261)) ([2200b7c](https://github.com/Miragon/egon-core/commit/2200b7caa1f430ba1e6ef6d0dd8d08d848c7018d))
* wide random ids for new elements ([#252](https://github.com/Miragon/egon-core/issues/252)) ([28609ab](https://github.com/Miragon/egon-core/commit/28609ab54e70f5b3fbeb653081be942a8c5a309a))


### 🐞 Bug Fixes

* a host view change never commits an open label editor ([#262](https://github.com/Miragon/egon-core/issues/262)) ([185aea4](https://github.com/Miragon/egon-core/commit/185aea4e368510ff12a1b30638d3bd15fc886d9f))
* bump transitive undici and brace-expansion for advisories ([#215](https://github.com/Miragon/egon-core/issues/215)) ([ea6ef2e](https://github.com/Miragon/egon-core/commit/ea6ef2eb2effbbf9fab531ce9cca46bb26a46101))
* import and export while the host container is hidden, detached or padded ([#259](https://github.com/Miragon/egon-core/issues/259)) ([c43c11a](https://github.com/Miragon/egon-core/commit/c43c11ada2095e97eadb499ffb69db0693182b02))
* keep every label intact in the .egn.svg export ([#238](https://github.com/Miragon/egon-core/issues/238)) ([bc61de7](https://github.com/Miragon/egon-core/commit/bc61de75ee130ea3fecbbc2f3358e01dbb217557))
* keep icons saved by SVG editors ([#239](https://github.com/Miragon/egon-core/issues/239)) ([ed8f86c](https://github.com/Miragon/egon-core/commit/ed8f86cf8db6499c52836a8e921bd81254e893db))
* one undo step per user action; removing a group keeps its members ([#255](https://github.com/Miragon/egon-core/issues/255)) ([d90268a](https://github.com/Miragon/egon-core/commit/d90268a26e13d45f1d4453cdbaf84d813997688a))
* publish and dispose after an import even when a post-commit step fails ([#249](https://github.com/Miragon/egon-core/issues/249)) ([4a15c69](https://github.com/Miragon/egon-core/commit/4a15c696075bd37d4b3bf775ff8a12afcb8148ab))
* replay hides the elements not yet told ([#273](https://github.com/Miragon/egon-core/issues/273)) ([5f225b2](https://github.com/Miragon/egon-core/commit/5f225b26a1930c3edd902fb2f4d3ced463b0f429))
* resolve icon references only from host-registered icons and the story document ([#254](https://github.com/Miragon/egon-core/issues/254)) ([d6edc91](https://github.com/Miragon/egon-core/commit/d6edc9140e73df70851b5e24f87522bb7b3dcd1d))


### 🔨 Refactoring

* add the inert collaborative-modeler facade and its conformance kit ([#242](https://github.com/Miragon/egon-core/issues/242)) ([d130e32](https://github.com/Miragon/egon-core/commit/d130e323447ee76aa3738ff276595e32d67c7c1f))
* an accepted import cancels the held gesture and suspends the interaction before the session changes ([#271](https://github.com/Miragon/egon-core/issues/271)) ([ad9c59b](https://github.com/Miragon/egon-core/commit/ad9c59b1a1f93c5c01a3c3afd455e05113d88223))
* browser harness without sleeps or probe copies ([#241](https://github.com/Miragon/egon-core/issues/241)) ([26741a0](https://github.com/Miragon/egon-core/commit/26741a0ab8e4144426bed398f7f85c2e714b700f))
* domain and service test harness ([#247](https://github.com/Miragon/egon-core/issues/247)) ([0a1aae6](https://github.com/Miragon/egon-core/commit/0a1aae6c2ebfa8dbb22294f760161991ec74c4d0))
* ImportTransaction and VisualExportService as application services ([#248](https://github.com/Miragon/egon-core/issues/248)) ([9bc1c04](https://github.com/Miragon/egon-core/commit/9bc1c04e16b1eedfc76e8a2add3c164e116a571f))
* per-session state is reset when the canvas is cleared ([#267](https://github.com/Miragon/egon-core/issues/267)) ([e1e12f4](https://github.com/Miragon/egon-core/commit/e1e12f40169145cbdf06c0c5c1d2d2560f7c8978))
* split ModelerPort by role and make the color-picker bridge internal ([#250](https://github.com/Miragon/egon-core/issues/250)) ([b1ee431](https://github.com/Miragon/egon-core/commit/b1ee431f0f63a0501f05950a1dc9bc37b3100369))
* typed internal event catalogue and HostEventHub ([#245](https://github.com/Miragon/egon-core/issues/245)) ([e18d248](https://github.com/Miragon/egon-core/commit/e18d24801b43499665cf593f99d963768855dcc7))


### 📔 Documentation

* add the glossary and record it as the project's language ([#235](https://github.com/Miragon/egon-core/issues/235)) ([a092c6b](https://github.com/Miragon/egon-core/commit/a092c6b493acb29cc19173f9e46efc2dbffcc2d4))
* apply test-first to every layer ([#230](https://github.com/Miragon/egon-core/issues/230)) ([85ce8d2](https://github.com/Miragon/egon-core/commit/85ce8d28507e663809884f90380c811c7fc13536))
* consolidate ADRs into topic-based decision files ([#209](https://github.com/Miragon/egon-core/issues/209)) ([1dc05a4](https://github.com/Miragon/egon-core/commit/1dc05a4754d9e06708fa7484679c2686abc92652))
* correct the README's export claim and the import-repair report ([#234](https://github.com/Miragon/egon-core/issues/234)) ([3332925](https://github.com/Miragon/egon-core/commit/333292530e32bf2ff47b8707c6ad514d402a69c9))
* glossary terms for gestures; ARC-8 settles its remaining gaps ([#265](https://github.com/Miragon/egon-core/issues/265)) ([11bd8bb](https://github.com/Miragon/egon-core/commit/11bd8bb389aec0ceef7cb89ae53862a1ea7ce2a2))
* own the code and its names; stop upstream sync rounds ([#233](https://github.com/Miragon/egon-core/issues/233)) ([6a60354](https://github.com/Miragon/egon-core/commit/6a60354140eb9941e75aaba53bc5f68e18ec909e))
* record rich domain model, mutation gate and trunk-based delivery ([#208](https://github.com/Miragon/egon-core/issues/208)) ([c311f7e](https://github.com/Miragon/egon-core/commit/c311f7e4a6ae4c33329d206101ec500655cce291))
* record the collaborative-modeler decisions as proposed ADRs ([#240](https://github.com/Miragon/egon-core/issues/240)) ([055f75c](https://github.com/Miragon/egon-core/commit/055f75cee79eb7b47b51e1d4c9f8fdb2540df405))
* trim comments to why-only and drop issue references ([#220](https://github.com/Miragon/egon-core/issues/220)) ([bff224f](https://github.com/Miragon/egon-core/commit/bff224fbf1458cda2234b09ceb6144f2e85dab3c))


### 🛠️ Misc

* check changed sources before Claude stops ([#232](https://github.com/Miragon/egon-core/issues/232)) ([ec9061e](https://github.com/Miragon/egon-core/commit/ec9061ef4a926e19e6ed9f66b3e408f02b7460e2))
* **deps-dev:** bump vite from 8.2.2 to 8.2.4 ([#172](https://github.com/Miragon/egon-core/issues/172)) ([71e534d](https://github.com/Miragon/egon-core/commit/71e534d42431e60fcefb1d0efa77b14598c436df))
* **deps:** bump cross-spawn from 7.0.6 to 7.1.2 ([#244](https://github.com/Miragon/egon-core/issues/244)) ([87c392b](https://github.com/Miragon/egon-core/commit/87c392bb55d0788b87b111cc0be427d6f6610c25))
* **deps:** bump dompurify from 3.4.15 to 3.4.16 ([#166](https://github.com/Miragon/egon-core/issues/166)) ([4b7e98f](https://github.com/Miragon/egon-core/commit/4b7e98fb3902091e8a2d28f48bf71bb1c94921d4))
* **deps:** bump handlebars from 4.7.9 to 4.7.10 ([#170](https://github.com/Miragon/egon-core/issues/170)) ([29ab6d8](https://github.com/Miragon/egon-core/commit/29ab6d8bace53dd286eea4027773a74c64d7309b))
* **deps:** bump source-map-js from 1.2.1 to 1.2.2 ([#167](https://github.com/Miragon/egon-core/issues/167)) ([eaca0e7](https://github.com/Miragon/egon-core/commit/eaca0e792a2f7b29f68ace65ffc67501ebdc9a54))
* **deps:** bump the github-actions-all group across 1 directory with 7 updates ([#171](https://github.com/Miragon/egon-core/issues/171)) ([47faf89](https://github.com/Miragon/egon-core/commit/47faf89b2874f82081d50cdfc5c66a65e306a749))
* give the comment scan the same timeout as the graph build ([#236](https://github.com/Miragon/egon-core/issues/236)) ([7605595](https://github.com/Miragon/egon-core/commit/7605595d18a2b7f2fa17d67f4f43f78348d27fdd))
* group dependabot security updates and split npm majors ([#210](https://github.com/Miragon/egon-core/issues/210)) ([d6a2ebb](https://github.com/Miragon/egon-core/commit/d6a2ebb2c65daa8e8c52f02f96d65c1287739915))
* leave the files Release Please writes out of the format check ([#282](https://github.com/Miragon/egon-core/issues/282)) ([30b53c5](https://github.com/Miragon/egon-core/commit/30b53c5ba34d176222daa085655d81082ba6c30a))
* load project skills and add Claude Code permissions and format hook ([#229](https://github.com/Miragon/egon-core/issues/229)) ([6461fca](https://github.com/Miragon/egon-core/commit/6461fcaf8d416a3402a33efadf695c6e6c8ebbfc))
* merge unit and browser coverage with per-layer ratchets ([#219](https://github.com/Miragon/egon-core/issues/219)) ([d7c3b0b](https://github.com/Miragon/egon-core/commit/d7c3b0b295ef61a1aad1c9d2027afaeeac17c9e6))
* the collaborative entry freeze check gets the cold-import timeout ([#283](https://github.com/Miragon/egon-core/issues/283)) ([ae3532c](https://github.com/Miragon/egon-core/commit/ae3532cb905a88a55dde7a3ed727412701c83d0d))
* vendor grilling, design and domain-modeling skills ([#231](https://github.com/Miragon/egon-core/issues/231)) ([ac2f03a](https://github.com/Miragon/egon-core/commit/ac2f03a77b25a6d56ced1c6856ca8b1d4a8ed5da))

## [0.3.1](https://github.com/Miragon/egon-core/compare/v0.3.0...v0.3.1) (2026-10-07)

### 🐞 Bug Fixes

- make client creation exception safe ([#164](https://github.com/Miragon/egon-core/issues/164)) ([4137bc1](https://github.com/Miragon/egon-core/commit/4137bc116cda10d8b36e7e71a4606a5749aa34a5))

## [0.3.0](https://github.com/Miragon/egon-core/compare/v0.2.0...v0.3.0) (2026-09-15)

### 🎉 New Features

- publish optional starter icon pack ([#159](https://github.com/Miragon/egon-core/issues/159)) ([1f8dcc6](https://github.com/Miragon/egon-core/commit/1f8dcc6fc6d9ee29b53fdac30bf19e5072835b38))

### 🛠️ Misc

- add conductor settings ([a65a8b8](https://github.com/Miragon/egon-core/commit/a65a8b8cff5dc40cbb6fbf59ffce913aeeeef6b8))
- **deps:** bump the npm-all group with 3 updates ([#157](https://github.com/Miragon/egon-core/issues/157)) ([ffde328](https://github.com/Miragon/egon-core/commit/ffde32894ff18cdfc56ddc3fe8529e9f9964f20d))

## [0.2.0](https://github.com/Miragon/egon-core/compare/v0.1.0...v0.2.0) (2026-09-14)

### ⚠ BREAKING CHANGES

- replaces the public picker events and preview/confirm/cancel methods with a provider contract that owns cancellation, cleanup, and stale-result protection. Bundles react-colorful against diagram-js's shared Preact runtime without consumer React dependencies or aliases, includes license notices, and updates migration documentation, SYNC.md, and [ADR 0035](docs/adr/0035-bundled-color-picker-and-provider-contract.md). Validation passed: typecheck, lint, formatting, 892 unit tests including architecture checks, 177 browser tests, and all 8 isolated-package journeys after rebasing onto main, including the package build and consumer checks.

### 🎉 New Features

- add default color picker and host provider override ([#153](https://github.com/Miragon/egon-core/issues/153)) ([38973d7](https://github.com/Miragon/egon-core/commit/38973d7fa6579eb5f43a00e50a81401f4158249a))

### 🐞 Bug Fixes

- default color picker and host provider override ([#156](https://github.com/Miragon/egon-core/issues/156)) ([aef15d1](https://github.com/Miragon/egon-core/commit/aef15d1d255d7cb683d9fc78e34c8c5fdaee5465))
- **deps:** update undici to 8.10.2 ([#154](https://github.com/Miragon/egon-core/issues/154)) ([f1ebf3b](https://github.com/Miragon/egon-core/commit/f1ebf3b0bff0a7c9375725709622666529d22310))

### 🛠️ Misc

- **deps:** bump js-yaml from 4.3.0 to 4.3.2 ([#142](https://github.com/Miragon/egon-core/issues/142)) ([b7e8e15](https://github.com/Miragon/egon-core/commit/b7e8e15ac191a0b473d56b4f9e860a0d988e9dbc))
- **deps:** bump postcss from 8.5.20 to 8.5.28 ([#100](https://github.com/Miragon/egon-core/issues/100)) ([2a5732f](https://github.com/Miragon/egon-core/commit/2a5732fff19169875e65a081d71239942791c43d))
- **deps:** bump tar from 7.5.20 to 7.5.22 ([#93](https://github.com/Miragon/egon-core/issues/93)) ([e07c7d0](https://github.com/Miragon/egon-core/commit/e07c7d06ae124839079fbbca67050deddbb93fc3))
- **deps:** bump the github-actions-all group across 1 directory with 5 updates ([#130](https://github.com/Miragon/egon-core/issues/130)) ([25c050f](https://github.com/Miragon/egon-core/commit/25c050f79a3818138419678db14866cb9883051a))

## 0.1.0 (2026-09-13)

### 🎉 New Features

- add demo harness and Playwright user journeys ([#110](https://github.com/Miragon/egon-core/issues/110)) ([2aa9793](https://github.com/Miragon/egon-core/commit/2aa97938decec51af06ee5b4d63bd2318cefdb6b))
- adopt @bpmn-io/align-to-origin, expose alignToOrigin and fitToScreen ([#40](https://github.com/Miragon/egon-core/issues/40)) ([3e6dfd7](https://github.com/Miragon/egon-core/commit/3e6dfd7b94adb981d25d7fe57b5c78940c3cf13a))
- bootstrap the repo to build, test, lint & typecheck standalone ([#17](https://github.com/Miragon/egon-core/issues/17)) ([7f39e6d](https://github.com/Miragon/egon-core/commit/7f39e6d724944b7372f3841b04057319eff71ad6)), closes [#1](https://github.com/Miragon/egon-core/issues/1)
- expose remaining host capabilities through EgonClient ([#149](https://github.com/Miragon/egon-core/issues/149)) ([8fb46f3](https://github.com/Miragon/egon-core/commit/8fb46f3e659c5804fdd7effb236a249d5b7b42f9))
- modeling command integration suite (browser tier) + four bug fixes ([#64](https://github.com/Miragon/egon-core/issues/64)) ([c86c94e](https://github.com/Miragon/egon-core/commit/c86c94e80c52d7b887a624b60412d0b874aa2b9e))
- re-enable color change with multi-select support ([#49](https://github.com/Miragon/egon-core/issues/49)) ([c178baa](https://github.com/Miragon/egon-core/commit/c178baa4350e34d3f63f71262614ded31d6e8e02))
- support EGN v4.0.0 file format and fix legacy v1.x import ([#21](https://github.com/Miragon/egon-core/issues/21)) ([f7a6a43](https://github.com/Miragon/egon-core/commit/f7a6a437f92ba9f8e40758d91fabf4c65c16462b))

### 🐞 Bug Fixes

- cancel debounced timers and remove the icon style node on destroy ([#80](https://github.com/Miragon/egon-core/issues/80)) ([5601a7a](https://github.com/Miragon/egon-core/commit/5601a7adffe8ed37b2a66f32f3d79566ed38c9d8))
- complete Unicode SVG encoding regression coverage ([#144](https://github.com/Miragon/egon-core/issues/144)) ([51c81f2](https://github.com/Miragon/egon-core/commit/51c81f206c90b33cf6272a6b8260ae620e841edb))
- correct color conversion, SVG sanitization, and replacement filtering ([#106](https://github.com/Miragon/egon-core/issues/106)) ([4b4d431](https://github.com/Miragon/egon-core/commit/4b4d431421b1ed6c8493a16e217ab141878c971d))
- correct latent labeling, color undo, and public API defects ([#105](https://github.com/Miragon/egon-core/issues/105)) ([7b95dd6](https://github.com/Miragon/egon-core/commit/7b95dd68b2c7dfdfaa2303ffde98c0cbe5fd9cf7))
- correct wrong dependency-internal assumptions and port bugs from the offline refactor ([#82](https://github.com/Miragon/egon-core/issues/82)) ([e3ce86b](https://github.com/Miragon/egon-core/commit/e3ce86b6d5343b5cfbd684f1f0f27d7828cafffe))
- cover browser rendering and editor interactions ([#109](https://github.com/Miragon/egon-core/issues/109)) ([29b3704](https://github.com/Miragon/egon-core/commit/29b3704dfbc84e57cbae1df8d439ee923f1934a5))
- declare missing **depends** and finish textRenderer config injection ([#92](https://github.com/Miragon/egon-core/issues/92)) ([1ef5aca](https://github.com/Miragon/egon-core/commit/1ef5acaafd040f93dcb8ce852c217a9a1c4b7764))
- deny an annotation as a connection source in canConnect ([#78](https://github.com/Miragon/egon-core/issues/78)) ([84c131e](https://github.com/Miragon/egon-core/commit/84c131e7a749cc05fc7a4744102eeaf9f4b89e3a))
- deny forbidden activity↔annotation reconnect at both endpoints ([#73](https://github.com/Miragon/egon-core/issues/73)) ([55df24b](https://github.com/Miragon/egon-core/commit/55df24bf9ee1c84f4781146195e6c9ee95b20836))
- hide context-pad delete on rule denial and clear stale color-picker selection ([#95](https://github.com/Miragon/egon-core/issues/95)) ([34525f8](https://github.com/Miragon/egon-core/commit/34525f8944ee4bd205de01c91b1870116b7ac349))
- icon names with dots break CSS classes and import/export round-trip ([#22](https://github.com/Miragon/egon-core/issues/22)) ([921d134](https://github.com/Miragon/egon-core/commit/921d134999026022ecc8f394649f5cbee56ca941))
- make group adoption consistent with persistence and undo ([#135](https://github.com/Miragon/egon-core/issues/135)) ([7d728a7](https://github.com/Miragon/egon-core/commit/7d728a7aea0a6c5a15343e0772a0f32e3b2f170c))
- make the activity number edit one atomic command ([#77](https://github.com/Miragon/egon-core/issues/77)) ([a644129](https://github.com/Miragon/egon-core/commit/a644129537ada3db5cedc126bc36fee6488dc4bc))
- persist reversed activity waypoints ([#134](https://github.com/Miragon/egon-core/issues/134)) ([7c16fe9](https://github.com/Miragon/egon-core/commit/7c16fe9a8c40586e2fc3618b4550c62b1b58bb94))
- port upstream autocomplete rewrite and revive keyboard navigation ([#24](https://github.com/Miragon/egon-core/issues/24)) ([ce3164d](https://github.com/Miragon/egon-core/commit/ce3164d292991937a90bce5b3b7f0cb2231e1638))
- preserve editor state when document import fails ([#136](https://github.com/Miragon/egon-core/issues/136)) ([f253d4f](https://github.com/Miragon/egon-core/commit/f253d4ff2fc83b6167cce89b5d35a0f9fb1343fc))
- preserve group membership across open-save round trips ([#107](https://github.com/Miragon/egon-core/issues/107)) ([07ff1af](https://github.com/Miragon/egon-core/commit/07ff1af4aee389dcf84f5f2b1d6b176fc4beaed0))
- preserve icon names during legacy whitespace repair ([#143](https://github.com/Miragon/egon-core/issues/143)) ([3c022d6](https://github.com/Miragon/egon-core/commit/3c022d666e07fbc59de094ae17bc972728f81f1a))
- prevent script execution through imported SVG icons ([#132](https://github.com/Miragon/egon-core/issues/132)) ([a760833](https://github.com/Miragon/egon-core/commit/a760833ad51ab6f393068cd1bc48362ccec08fed))
- refresh imported icons and deduplicate event subscriptions ([#104](https://github.com/Miragon/egon-core/issues/104)) ([68b3337](https://github.com/Miragon/egon-core/commit/68b333730ee2bc43b51cedc06a579d207cf03d37))
- refresh shared icon artwork on add and re-add ([#139](https://github.com/Miragon/egon-core/issues/139)) ([c46e02a](https://github.com/Miragon/egon-core/commit/c46e02ac8bea46488a240018c8ee2ef9cbd57068))
- remove-group-without-children as one modeling transaction ([#76](https://github.com/Miragon/egon-core/issues/76)) ([2cc5efb](https://github.com/Miragon/egon-core/commit/2cc5efb820ed739e84487d112e22d616303156dd))
- render autocomplete labels as text ([#131](https://github.com/Miragon/egon-core/issues/131)) ([fc74a40](https://github.com/Miragon/egon-core/commit/fc74a408d707d3e88377b2d84d13ae4ee41c1ecc))
- renderer must not write to the model (waypoint drift + default colour) ([#75](https://github.com/Miragon/egon-core/issues/75)) ([ea19a46](https://github.com/Miragon/egon-core/commit/ea19a4611c2043a548e820ad62a76bc250bafcf6))
- replace deprecated ContextPad.getPad() in replace-menu positioning ([#25](https://github.com/Miragon/egon-core/issues/25)) ([ad2c51c](https://github.com/Miragon/egon-core/commit/ad2c51ce2f6fb8b0b4069aebdae989246304b148))
- restore pickedColor and text-annotation content on copy-paste ([#39](https://github.com/Miragon/egon-core/issues/39)) ([6cd02f5](https://github.com/Miragon/egon-core/commit/6cd02f5d31374335dd7486faeeb59399e1dedabd))
- retain referenced icon assets when exporting stories ([#133](https://github.com/Miragon/egon-core/issues/133)) ([fabd4da](https://github.com/Miragon/egon-core/commit/fabd4dab55386170b18f68043d42a18536f88725))
- scope color-picker requests to their originating client ([#141](https://github.com/Miragon/egon-core/issues/141)) ([357e309](https://github.com/Miragon/egon-core/commit/357e30986a826b6737d7e5393b668881ac12b8d1))
- scope generated icon CSS to each editor session ([#140](https://github.com/Miragon/egon-core/issues/140)) ([fd75259](https://github.com/Miragon/egon-core/commit/fd752593eb5961ae9667de20d181a20fab78602d))
- scope popup and version banner to each canvas ([#103](https://github.com/Miragon/egon-core/issues/103)) ([571c013](https://github.com/Miragon/egon-core/commit/571c0130e4f7e430628a0d46b915bc54b713d8c4))
- separate work-object palette entries from actors ([#101](https://github.com/Miragon/egon-core/issues/101)) ([dd26d74](https://github.com/Miragon/egon-core/commit/dd26d746ab86a6439830a2cec802a5a6d7e5b40a))
- ship editor styles and validate package archives ([#146](https://github.com/Miragon/egon-core/issues/146)) ([9c95b65](https://github.com/Miragon/egon-core/commit/9c95b650b27c8d7d440b2eb6af95e8db59983f3a))
- stop sanitizing labels at edit time ([#37](https://github.com/Miragon/egon-core/issues/37)) ([ed77fc9](https://github.com/Miragon/egon-core/commit/ed77fc95454764eaa50bc884d811992b2324aa47))
- terminate ID allocation after four-digit suffix collisions ([#145](https://github.com/Miragon/egon-core/issues/145)) ([c48337d](https://github.com/Miragon/egon-core/commit/c48337d7770b87b2f9418f94dbba64832fa121bf))
- update annotation bracket preview on resize, port getAnnotationBracketSvg ([#38](https://github.com/Miragon/egon-core/issues/38)) ([6a91d68](https://github.com/Miragon/egon-core/commit/6a91d68e483e2b4b1773216861b49a9e2e5a6869))

### 🔨 Refactoring

- carve out shared/ and labelDictionary/, drop dead entity duplicate ([#32](https://github.com/Miragon/egon-core/issues/32)) ([ca4bf07](https://github.com/Miragon/egon-core/commit/ca4bf07d97418fe0f2baf71a92a0b57a321cf8e6))
- consolidate getTypeIconSRC into getIconSource ([#48](https://github.com/Miragon/egon-core/issues/48)) ([faf51f2](https://github.com/Miragon/egon-core/commit/faf51f287f87f49cde811d37a55fd215f31f64dc))
- consolidate story domain and import/export services into story/ ([#34](https://github.com/Miragon/egon-core/issues/34)) ([c026267](https://github.com/Miragon/egon-core/commit/c0262677057c6449cb88880e64ad0acddd6ff80a))
- eliminate module-level singletons for multi-instance safety ([#42](https://github.com/Miragon/egon-core/issues/42)) ([2ed7fcf](https://github.com/Miragon/egon-core/commit/2ed7fcfab51c958eaf0fa3d8474de3f6a617e68b))
- extract deferred notation policies into domain ([#152](https://github.com/Miragon/egon-core/issues/152)) ([4900acd](https://github.com/Miragon/egon-core/commit/4900acdc65d320712fbc8ee75da03e1f0fea87f5))
- freeze public API to EgonClient, enforce target invariants ([#30](https://github.com/Miragon/egon-core/issues/30)) ([#36](https://github.com/Miragon/egon-core/issues/36)) ([dda10bd](https://github.com/Miragon/egon-core/commit/dda10bdcbf7501604b4fa9cfebb2e0ea65f9868d))
- make Dictionary generic, add find/toRecord/fromRecord, get() throws ([#47](https://github.com/Miragon/egon-core/issues/47)) ([8a9f248](https://github.com/Miragon/egon-core/commit/8a9f248fbc29e3455062c01acf4245dede1a0085))
- move activity numbering math into domain ([#62](https://github.com/Miragon/egon-core/issues/62)) ([4f7a0be](https://github.com/Miragon/egon-core/commit/4f7a0be3e9db560f0bbacbb842cbd00a26492a6c))
- move client hexagon and diagram-js features into modeler/ ([#35](https://github.com/Miragon/egon-core/issues/35)) ([0ecdccf](https://github.com/Miragon/egon-core/commit/0ecdccfe22e9f58bd31a62ce7f841cae561161c1))
- move connection & element-type rules into domain ([#61](https://github.com/Miragon/egon-core/issues/61)) ([7b8ea5b](https://github.com/Miragon/egon-core/commit/7b8ea5bfeffea696fa8ec950740b9789dd395f7a))
- move icon services to iconSet/ and split CSS injection into infra ([#33](https://github.com/Miragon/egon-core/issues/33)) ([9691442](https://github.com/Miragon/egon-core/commit/9691442a5dc2e8d7c4a0db2be191c60b27184fe9))
- move label geometry to domain and freeze predicate imports ([#108](https://github.com/Miragon/egon-core/issues/108)) ([ada6afc](https://github.com/Miragon/egon-core/commit/ada6afc05c88d902d5b1f297bbd0146ab8f07793))
- remove numbering-registry dead code, port upstream low-prio cleanups ([#43](https://github.com/Miragon/egon-core/issues/43)) ([669dd5e](https://github.com/Miragon/egon-core/commit/669dd5e6aa3ec66fb3627d7522e8c57156b48c00))
- remove the renderer's remaining writes to the model ([#81](https://github.com/Miragon/egon-core/issues/81)) ([de0a85d](https://github.com/Miragon/egon-core/commit/de0a85dd20b8d5322e45b780f5b475df846c9c70))
- type the grammar↔adapter rule-verdict seam ([#79](https://github.com/Miragon/egon-core/issues/79)) ([729b8d8](https://github.com/Miragon/egon-core/commit/729b8d87c92b3cdca83f481b3063b8be0cbfd265))

### 📔 Documentation

- add ADR 0007 — adopt EGN v4.0.0 as the canonical file format ([#23](https://github.com/Miragon/egon-core/issues/23)) ([df726a7](https://github.com/Miragon/egon-core/commit/df726a7613027a14f07822e6d7d88dfb48d0600c))
- add CLAUDE.md with repo conventions and architecture rules ([#31](https://github.com/Miragon/egon-core/issues/31)) ([df86dc2](https://github.com/Miragon/egon-core/commit/df86dc2cd2045f088b19bfcb09c7e1c28cc056f8))
- add SYNC.md with upstream sync baseline, mapping, and process ([#50](https://github.com/Miragon/egon-core/issues/50)) ([c1a4d4a](https://github.com/Miragon/egon-core/commit/c1a4d4a34b6ba56838a4dc70d05030e491a35b6a))
- update pr template ([#58](https://github.com/Miragon/egon-core/issues/58)) ([779defa](https://github.com/Miragon/egon-core/commit/779defa1e4cf7e16ffe8eb0dfdee83465dd455fa))

### 🛠️ Misc

- add audit job, coverage PR report, and ci rollup gate ([#20](https://github.com/Miragon/egon-core/issues/20)) ([366dd16](https://github.com/Miragon/egon-core/commit/366dd16afd08ceec8fc00b4daee505775602c10f))
- adopt Release Please and GitHub package archives ([#148](https://github.com/Miragon/egon-core/issues/148)) ([38406a2](https://github.com/Miragon/egon-core/commit/38406a24797da8178ecbe21f8580b15be13955ce))
- remove dead auto-place, rule, and event seams ([#94](https://github.com/Miragon/egon-core/issues/94)) ([b3f231c](https://github.com/Miragon/egon-core/commit/b3f231cfe744a47cdc1dc77aa029d1124856ca79))
- update agents setup ([#137](https://github.com/Miragon/egon-core/issues/137)) ([8a11ec4](https://github.com/Miragon/egon-core/commit/8a11ec49fa1748ae28f0697ef4b921710de12443))
- vitest projects (unit + browser) and shared test infrastructure ([#59](https://github.com/Miragon/egon-core/issues/59)) ([59cd3c8](https://github.com/Miragon/egon-core/commit/59cd3c876c773fca34fd5b7e04cb97dcba3beae7))
