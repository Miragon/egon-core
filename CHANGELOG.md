# Changelog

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
