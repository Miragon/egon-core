# EgonClient API

`EgonClient` is the primary entry point for embedding a Domain Storytelling
diagram in an application. It acts as an application-service facade over the
diagram-js modeler, exposing a small, domain-focused API and hiding the
infrastructure (adapters, ports) behind it. Hosts of the collaborative-modeler
contract use `egon-core/collaborative` instead (see
[Collaborative-modeler hosts](#collaborative-modeler-hosts)), and a host
without a canvas, such as the extension side of an editor or a server, uses
`egon-core/document` (see
[Story document texts without a canvas](#story-document-texts-without-a-canvas)).

```ts
import { EgonClient } from "egon-core";
import { starterIcons } from "egon-core/icons";
import "egon-core/style.css";
```

The stylesheet is the complete editor stylesheet: it contains diagram-js's
base palette, context-pad, canvas, and interaction rules together with
egon-core's own glyphs for the palette tools and the context pad, drawn as
embedded SVG masks. It contains no icon font. Do not add a separate
`diagram-js/assets/diagram-js.css` import in the host. The host remains
responsible for sizing the container (directly or through `width` and `height`);
the stylesheet cannot infer the available application layout.

## Creating a client

```ts
static create(
    config: EgonClientConfig,
    additionalModules?: ModuleDeclaration[],
    ports?: EgonClientPorts,
): Promise<EgonClient>
```

`create` is asynchronous because the diagram-js adapters are loaded via dynamic
`import()` (works in both browser and Node ESM environments).

### `EgonClientConfig`

| Field            | Type                             | Description                                                                                                 |
| ---------------- | -------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `container`      | `HTMLElement`                    | The element to render the diagram into.                                                                     |
| `width`          | `string?`                        | Canvas width (default `"100%"`).                                                                            |
| `height`         | `string?`                        | Canvas height (default `"100%"`).                                                                           |
| `viewport`       | `ViewportData?`                  | Initial viewport (scroll + zoom).                                                                           |
| `textRenderer`   | `DomainStoryTextRendererConfig?` | Label typography overrides.                                                                                 |
| `colorPicker`    | `ColorPickerProvider \| false`   | Built-in when omitted; custom provider; or no actions. Ignored with [`ports`](#test-doubles-through-ports). |
| `initialIconSet` | `IconSetData \| false`           | Optional icon data loaded before creation resolves.                                                         |

`additionalModules` accepts extra diagram-js
[`ModuleDeclaration`](https://github.com/nikku/didi)s. `ports` is intended for
testing — when supplied, the client uses the injected `modelerPort`/`iconPort`
instead of creating diagram-js adapters (see
[Test doubles through `ports`](#test-doubles-through-ports)).

Each additional-module instance belongs to one editor session. Import creates a
new instance for its candidate, including candidates that ultimately fail.
Extensions must release listeners, timers, and DOM in `diagram.destroy`.
External effects and mutable shared `value` providers cannot be rolled back by
the core transaction.

An extension module's listener may stop a question or an intermediate event,
as diagram-js intends: a `canExecute` rule, a step of a drag before it ends,
`create.*` or `copyPaste.*`. It cannot stop an event the core relies on: the
lifecycle (`diagram.clear`, `diagram.destroy`), a change to elements or the
view (`elements.changed`, `shape.changed`, `commandStack.changed`,
`canvas.viewbox.changed`, `selection.changed`, …), a command hook other than
`canExecute`, the end of a gesture, a pan or the label editor, the
[start and end of an import](#telling-an-import-from-the-user), and every
`dst.*` event. A returned value, `stopPropagation()` or `preventDefault()` on
such an event is ignored, every later listener still runs, and the client
reports the stop once per event through `reportError`
([ADR ARC-10](adr/architecture.md#arc-10)).

```ts
const client = await EgonClient.create({
    container: document.getElementById("canvas")!,
    viewport: { x: 0, y: 0, width: 1200, height: 800 },
    initialIconSet: starterIcons,
});
```

`starterIcons` is an explicitly imported icon set containing the `Person`
actor and `Document` work object, passed here as the `initialIconSet`.
Omitting the option or setting it to `false` keeps the initial palette empty;
a host may pass its own `IconSetData` through the same option.
Initialization uses the normal icon sanitization and loading pipeline before
`create()` resolves. If it fails, creation disposes the new client and
rejects. Later `loadIcons()` calls and imports of a document with an icon set
replace this initial selection. A document without an icon set gets the icon
set the host chose last again: `initialIconSet`, or the icon set of the last
`loadIcons()` call, including icons the host removed from it in an earlier
story.

### Test doubles through `ports`

```ts
interface EgonClientPorts {
    modelerPort: ModelerPort;
    iconPort: IconPort;
}
```

`ModelerPort` is the sum of role interfaces, all exported from `egon-core`,
plus `destroy()`:

| Role                  | Methods                                                                                                                                                              |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `StoryDocumentPort`   | `import`, `export`, `onStoryChanged`/`offStoryChanged`, `onImportRepaired`/`offImportRepaired`                                                                       |
| `VisualExportPort`    | `exportSVG`, `exportPNG`                                                                                                                                             |
| `ViewportPort`        | `getViewport`, `setViewport`, `fitToScreen`, `onViewportChanged`/`offViewportChanged`                                                                                |
| `LabelDictionaryPort` | `getLabelDictionary`, `renameLabels`, `onLabelsChanged`/`offLabelsChanged`                                                                                           |
| `ReplayPort`          | `getReplayState`, `startReplay`, `stopReplay`, `nextReplayStep`, `previousReplayStep`, `seekReplayStep`, `setReplayShowGroups`, `onReplayChanged`/`offReplayChanged` |

`IconPort` is the sixth role, also with `destroy()`: `loadIcons`, `addIcon`,
`removeIcon`, `getIcons`, `hasIcon`, `getIconConfiguration`, `setIconOrder`,
`onIconsChanged`/`offIconsChanged`.

`EgonClient` routes each host event to the role that owns it, so a double's
`on*`/`off*` pair should follow the [event rules](#events): idempotent per
callback, and one `off*` removes the subscription. `story.changed` reports
every edit to the story, whichever role makes it: a double whose
`renameLabels` changes the story fires its
`story.changed` too, and so does a double whose `loadIcons`, `addIcon`,
`removeIcon` or `setIconOrder` changes the icon set the story exports (see
[Icon management](#icon-management)). `EgonClient.create` takes the whole `ModelerPort`; the
roles name which methods belong together, they do not let you pass fewer.

`exportPNG` takes a request type that the main entry does not export. Name it
as `Parameters<VisualExportPort["exportPNG"]>[0]`.

A client created with `ports` opens no color picker, whatever `colorPicker`
says, and calls no provider: the bridge between the editor and the picker is
internal, so injected ports cannot carry one. Test a `ColorPickerProvider`
with a client created without `ports`.

Migrating a double written for 0.3: delete `onColorPickerRequested`,
`onColorPickerClosed`, `offColorPickerRequested`, `offColorPickerClosed`,
`confirmPickedColor` and `cancelColorPicker`; the client no longer calls them.
A class that keeps them still compiles, but an object literal typed as
`ModelerPort` fails TypeScript's excess-property check until they are gone.
Code that called them through a `ModelerPort` no longer compiles. Clients
created without `ports` behave as before.

## Document operations

```ts
import(document: DomainStoryDocument): void
export(): DomainStoryDocument
```

`import` loads a domain story into the diagram (icons referenced by the
document's domain section are loaded automatically). `export` returns the
current diagram state as a `DomainStoryDocument`.

An import never commits a label the user is typing or the activity popup they
have open. When the imported story still has the element with the same id,
the label editor or popup reopens on it with what the user had changed, and
with the imported values in every field the user left untouched, so the
user's commit does not undo another author's change. Otherwise it closes. A
rejected import leaves it open as it was.

An element may refer to an icon that the document's icon set lacks. Such a
reference is resolved only from artwork the host registered (`initialIconSet`,
`loadIcons`, `addIcon`), never from artwork that an earlier imported
document brought; if the host registered none under that name, the element
stays without artwork and the export leaves the icon out, exactly as in a
fresh client. A document that carries no icon set (`iconSet`, `domain` or
`config`), such as a bare element array or a legacy `dst` file, gets the icon
set the host chose last: `initialIconSet`, or the icon set of the last
`loadIcons` call. A `loadIcons` call without a name keeps the shown story's
icon-set name for that story's export, but such a later document gets the name
the host gave before, never the name of an earlier document's icon set. Icon-set
edits made in an earlier story (`addIcon`, `removeIcon`, `setIconOrder`) do not
carry over to it, with one exception: artwork that `addIcon` registered under
a name of that icon set replaces the artwork there, because artwork is shared
by name, but `addIcon` adds no name to it.

Import treats every element, metadata field, scope value, and icon source as
untrusted at runtime, even when a caller has typed the value as
`DomainStoryDocument`. It accepts the current EGN v4 envelope and the supported
legacy `domain`/`dst` and bare-array formats. Historical type/icon spelling,
BPMN leftovers, annotation heights, missing or invalid sequence numbers of
activities that start at an actor (zero, negative, fractional or above
9999), sequence numbers saved on activities that do not, dangling edges,
invalid group parents, and a `null` title, description, scope or scope value
are repaired on import. A `null` title or description becomes `""`, and a
`null` scope or scope value is left out. Only connections that were removed
for a missing end are reported, through `import.repaired`; every other repair
is silent.
A scope value that the `Scope` enums do not name, such as one a newer egon.io
writes, is kept as it stands and exported again. The `Scope` type says so:
each field admits any string besides the enum members, so a host that
switches over the enums needs a default case.
Malformed records, duplicate or reserved ids, unsupported element families,
metadata and scope values that are neither a string nor `null`, a `version`
that is not a string, non-finite geometry, non-positive supplied dimensions,
and retained connections with fewer than two valid waypoints are rejected.
So is an element whose `x` or `y` lies past ±3.4028234663852886e38, the
largest 32-bit float, which is what a browser draws a position with.
Reserved ids are those starting with `__implicitroot` and those that name a
property every JavaScript object has, such as `toString`, `constructor` or
`__proto__`: the editor cannot hold them, and the error names the id.
A story document with an object or a list nested more than 1,000 levels deep,
counting the document itself as level 1, is rejected too, with the error
`<path>: a value nested more than 1000 levels deep`; the path names the
element record or field that holds the value, such as
`domainStory.businessObjects[3].notes`.
The older formats hold an element one or two levels higher than the EGN 4 an
export writes. An element that would pass the bound there is rejected as well,
so every export imports again, with an error such as
`element "a".notes: a value nested more than 1000 levels deep once written as EGN 4`.
So is a story document whose groups nest more than 1,000 deep, a group on
the background lying at depth 1: the editor removes groups by recursing
once per level, so it could not remove them
([ADR EDT-9](adr/editor-features.md#edt-9)). The error names the first such
group and the group it lies in, such as
`element "g1000".parent: the group lies in "g999" at nesting depth 1001, deeper than 1000`.
A group whose `parent` does not resolve lies on the background.

Fields the core does not read are kept: on the envelope, on `domainStory`, on
`scope`, on `iconSet`, on elements and on waypoints. An unknown field never
makes an import fail by its value, only by its nesting, and `export` writes
it back unchanged. On the envelope, `domainStory`, `scope` and `iconSet` it
comes after the known fields; elements and untouched waypoints keep the field
order of the imported document.
Icon-set edits keep the unknown `iconSet` fields; only the next import
replaces them. Changing the icon of an actor or a work object keeps its unknown
fields. A pasted element gets none of the unknown fields of its original, and a
waypoint loses its unknown fields when a layout replaces its route. BPMN
leftovers (`$type`, `$descriptor`, `di`) and `children` are dropped on import
and never written.

A document the import refuses makes `import` throw a `StoryDocumentRefusal`
with a reason code and the path to the refused value
([Why an import refuses a text](#why-an-import-refuses-a-text)).

The replacement is atomic: parsing, icon preparation, module construction, and
rendering are first rehearsed in an isolated editor session. If any of them
throws, the current story, icons, metadata, viewport, undo/redo history,
subscriptions, and live element identities remain unchanged. A successful
replacement preserves the viewport, starts with an empty undo/redo history and
fires no `story.changed`.

### The canvas across an import

Once the rehearsal succeeded, the story is drawn into the canvas the user
already sees. The canvas element (the focusable `<svg>` inside `container`),
its focus and its keys stay:

- A host may keep a reference to the canvas element across imports. A canvas
  that had the focus keeps it, so the next key the user presses still acts on
  the canvas.
- The import clears the selection and selects nothing again, and closes an
  open popup menu, such as the context pad's replace menu.
- A drag the user holds on an element, or a placement from the palette, is
  cancelled; a pan of the view goes on from the view the import left or the
  host sets after it.
- `additionalModules` are not constructed again for each import. An extension
  module of the shown story sees `diagram.clear` on each import instead of
  `diagram.destroy`, so per-document state it resets on `diagram.destroy` must
  also be reset on `diagram.clear`. The module is still constructed for each
  rehearsal and [visual export](#static-image-export), and destroyed with it.
- A `diagram.clear` listener of an extension module cannot stop the clear: a
  stop is ignored and reported through `reportError`, and the import shows
  only the new story.
- What the user copied stays on the clipboard, in the rare cases below too,
  so a paste after an import draws it into the imported story. A paste
  whose copied actors and work objects need an icon the shown story has no
  artwork for, because neither the host registered it nor the story
  document brought it, does nothing: a pasted element is drawn with the
  artwork it was copied with or not at all
  ([ADR ICO-7](adr/icons.md#ico-7)). An element that was drawn without
  artwork when it was copied pastes as it was.

In these rare cases the canvas element is still replaced and the extension
modules of the shown story see `diagram.destroy`. A host's reference to the
canvas element then points to the removed one. If the replaced canvas had the
focus, the new canvas element takes it over, without scrolling the page, so
the user's keys still act on the canvas:

- an import requested while the editor runs a command, for example from a
  color-picker provider's `dispose()` that the deletion of the element it
  colors calls;
- an import for which the editor cannot first stop a held drag or an open
  label editor or activity popup, or cannot prepare the stories it would
  draw, because something inside the core or an extension module threw, for
  example a listener of `additionalModules`. The import goes on as before and
  the failure is reported through `reportError`;
- an import whose drawing fails in the shown canvas after the rehearsal
  succeeded, when drawing the previous story again fails too. The previous
  story is then shown in a new canvas and the import throws.

When only the drawing in the shown canvas fails, the previous story is drawn
again in the same canvas, with its version and its changes but without its
undo/redo history, and the import throws. An open color-picker request is
closed then, and a running replay stops.

The isolated session is laid out off screen, attached to the document and as
large as the canvas's content box, so an import works the same while the
container is hidden (`display: none`), not yet in the document, or padded and
bordered. Padding and border do not change the zoom. An import into a
container without a size keeps the viewport the client last showed and shows
it once the container has a size again; a client that has not shown anything
yet keeps the view a new client starts with.

## Static image export

```ts
exportSVG(options?: SvgExportOptions): Promise<SvgExportResult>
exportPNG(options?: PngExportOptions): Promise<PngExportResult>
```

`exportSVG` returns `{ svg, width, height }`; `exportPNG` returns
`{ bytes: Uint8Array, width, height }`, so the host can create a Blob or write
the bytes through its own file API. Both render the complete story from one
captured document revision, independent of scroll, zoom, selection, replay,
editing overlays, and passive color previews. They never
change geometry, fire `story.changed`, or add history.

| Option               | SVG default | PNG default | Meaning                                     |
| -------------------- | ----------- | ----------- | ------------------------------------------- |
| `padding`            | `20`        | `20`        | Non-negative space around rendered content. |
| `background`         | transparent | `"white"`   | CSS background color.                       |
| `includeTitle`       | `false`     | `false`     | Render document title above the story.      |
| `includeDescription` | `false`     | `false`     | Render document description above it.       |
| `embedDocument`      | `true`      | n/a         | Embed EGN v4 in the SVG.                    |
| `scale`              | n/a         | `1`         | Positive finite output pixel scale.         |
| `signal`             | n/a         | none        | Optional host `AbortSignal`.                |

Empty stories still receive a positive content box. Both exports render in an
off-screen session attached to the document, so they return the same image
while the container is hidden or not in the document. If the story has
elements but its drawing still measures as an empty box, both reject with an
error instead of returning an image of only the padding. SVG embedding uses WPS's
hidden-text `<DST>` convention and preserves Unicode, XML characters, double
hyphens, `$` sequences, and literal delimiter-like text. Characters that XML
1.0 forbids, such as U+000B or U+FFFE, are kept in the embedded document but
render as U+FFFD in the image. PNG uses the same prepared SVG but omits
embedded document data before browser decoding.

```ts
const { bytes } = await client.exportPNG({
    scale: 2,
    signal: abortController.signal,
});
const png = new Blob([bytes], { type: "image/png" });
```

Cancellation rejects with an error whose `name` is `"AbortError"`. A successful
document replacement or `destroy()` also cancels pending PNG exports; a failed
import leaves them active. Decoding, measurement, and encoding failures reject
normally.

## Events

```ts
on<E extends EgonEventName>(event: E, callback: EgonEventMap[E]): void
off<E extends EgonEventName>(event: E, callback: EgonEventMap[E]): void
```

| Event              | Callback signature                   | Fired when …                     |
| ------------------ | ------------------------------------ | -------------------------------- |
| `story.changed`    | `() => void`                         | The story document changes.      |
| `viewport.changed` | `(viewport: ViewportData) => void`   | The view changes (see below).    |
| `icons.changed`    | `(icons: IconSet) => void`           | The registered icon set changes. |
| `labels.changed`   | `(labels: LabelDictionary) => void`  | The editable label set changes.  |
| `replay.changed`   | `(state: ReplayState) => void`       | Headless replay state changes.   |
| `import.repaired`  | `(repair: ImportRepairData) => void` | A damaged import is repaired.    |

Passing any other event name throws `TypeError` with the message
`Unknown Egon event: <name>`. TypeScript rejects unknown names at compile time;
the runtime check protects JavaScript callers and deliberate type escapes.
Calling `off` with a supported event and an unregistered callback is harmless.

```ts
client.on("story.changed", () => {
    const doc = client.export();
    // persist doc ...
});
```

`story.changed` fires for every edit of the story: a command, an undo or a
redo on the canvas, and an icon-set edit that changes the icon set the story
exports (see [Icon management](#icon-management)). It is
debounced, so a burst of changes of both kinds arrives as one call, and
`export()` already returns the changed story inside it.

An icon-set edit before the first import is a story change too. A host that
subscribes, calls `loadIcons` and only then imports its file asynchronously
gets a `story.changed` whose `export()` is an empty story with those icons;
saving it would overwrite the file. Pass the icons as `initialIconSet`, which
is no story change, or call `loadIcons` before you subscribe, or import before you
subscribe.

The client keeps no saved or unsaved state of its own
([ADR API-6](adr/public-api.md#api-6)): only the host knows when it saved. A
host tracks it in one of two ways:

- mark its document unsaved on `story.changed` and saved when it writes the
  file, as an editor document does;
- compare `export()` with the story document it saved last. An undo back to
  that state gives an export equal by value again, so the comparison also
  tells that a story is saved once more after undo. Compare the parsed
  documents field by field, not their JSON text: after undo the keys of an
  object, such as a waypoint, may come back in another order.

### Color-picker providers

With no `colorPicker` setting, the client opens its built-in anchored popover
(a client created with [`ports`](#test-doubles-through-ports) opens none).
It has an alpha-capable picker, a labeled hex field, checkerboard swatch, Apply
and Cancel controls, keyboard-operable sliders, focus restoration, and an
explanation that custom non-SVG artwork keeps its original colors. Drafting and
cancellation do not touch exports, events such as `story.changed`, or undo
history.

Set `colorPicker: false` to omit both single- and multi-selection color actions.
To replace the UI, provide this framework-independent contract:

```ts
type ColorPickerProvider = (request: ColorPickerRequest) => ColorPickerHandle;

interface ColorPickerRequest {
    readonly requestId: string;
    readonly elementIds: readonly string[];
    readonly color: string;
    readonly anchor: { readonly x: number; readonly y: number };
    readonly signal: AbortSignal;
}

interface ColorPickerHandle {
    readonly result: Promise<string | null>;
    dispose(): void;
}
```

The anchor is in browser-viewport coordinates. Resolve `result` with `#RGB`,
`#RGBA`, `#RRGGBB`, `#RRGGBBAA`, `rgb(r, g, b)`, or `rgba(r, g, b, a)` where
RGB channels are 0–255 and alpha is 0–1. Whitespace around the whole result,
named colors, percentages, modern space/slash RGB syntax, and out-of-range
channels are invalid; invalid results cancel without commands. Resolve `null`
for ordinary cancellation.

A valid result recolors every target as one undoable step. A result that every
target already shows changes nothing: no undo step and no `story.changed`.
Colors compare by value, so case, short or long hex, `rgb()`/`rgba()` and
every way of writing the default black count as the same color. `request.color`
converts back to the stored color exactly, so resolving it unchanged is a
no-op too.

```ts
const client = await EgonClient.create({
    container,
    colorPicker(request) {
        const picker = hostPicker.open(request.color, request.anchor);
        return { result: picker.result, dispose: () => picker.close() };
    },
});
```

The signal aborts and `dispose()` runs exactly once when the result settles or
the request is replaced/invalidated by selection, context-pad closure, deletion,
replacement, an unrelated command (including undo/redo), successful import, or
client destruction. A failed import retains it. Late results are ignored even
if a provider disregards cancellation. Throws, rejected results, invalid
handles, and cleanup failures are contained and reported through the platform's
`reportError` (or `console.error` fallback).

For a webview, create one Promise per request, post only serializable request
fields, resolve it from the matching webview reply, post cancellation when the
signal aborts, and remove listeners in `dispose()`. Migration from the old API
requires deleting `colorPicker.requested`/`colorPicker.closed` listeners and all
`previewPickedColor`/`confirmPickedColor`/`cancelColorPicker` calls; the provider
returns only the final decision. No document-level compatibility events exist.

## Viewport

```ts
getViewport(): ViewportData
setViewport(viewport: ViewportData): void
fitToScreen(): void
```

`getViewport()` and every `viewport.changed` callback return a fresh plain
object containing exactly `{ x, y, width, height }`. Internal diagram-js
viewbox fields such as scale and inner/outer bounds are never exposed.

`setViewport` throws a `TypeError` for a viewport without finite numbers and a
positive width and height. While the container has no size (`display: none`,
or not in the document), a canvas cannot show a view: `setViewport` keeps the
viewport and the canvas shows it once the container has a size again, and
`getViewport()` returns the view kept for it, never zeros or `NaN`. The kept
view is the last one the canvas showed or was given, also when the user never
scrolled or zoomed. Only a client whose container has had no size since it was
created, and that was given no viewport, has nothing kept. It reports the
placeholder `{ x: 0, y: 0, width: 1024, height: 768 }`, the view from the
origin at scale 1 in a 1024 × 768 canvas. Handed back to `setViewport`, the
placeholder is shown at another zoom in a container of another size.

The client notices on its own when a hidden container is shown again, and it
then shows the kept view, or a fit that waited. `viewport.changed` fires when
the user scrolls or zooms, when the host sets the viewport or fits, and when
such a kept view or waiting fit is shown. The last can happen without any
call, or during a `getViewport()` call that first notices the new size, so a
host should not read the event as navigation by the user.

`fitToScreen` scales the whole story to fit the visible canvas — the action to
wire to a "fit to screen" UI button. It only changes the view: no element
moves, nothing lands on the undo history and no `story.changed` fires. While
the container has no size, the fit waits and is shown once the container has a
size again. A story more than 2,000 times as wide or as high as the canvas
cannot be fitted: the view stays as it is.

`setViewport` and `fitToScreen` never commit a label the user is typing or the
activity popup they have open: it stays open with its input, its focus and its
caret, and moves with its element. The same holds for a view change through
diagram-js's own services
([Changing the view from an extension module](#changing-the-view-from-an-extension-module)).
The user's own scroll or zoom still commits an open label editor. A change to the story the host asks for, such as
`renameLabels`, closes an open label editor without committing it.

The client never moves a story to positive coordinates; its own SVG and PNG
exports do not need that. A host that passes documents to a tool that rejects
negative geometry can [bring a module for it](#aligning-the-story-to-the-origin).

## Icon management

```ts
loadIcons(icons: Partial<IconSetData>): void
addIcon(category: IconCategory, name: string, svg: string): void
removeIcon(category: IconCategory, name: string): void
getIcons(): IconSet
hasIcon(category: IconCategory, name: string): boolean
getIconConfiguration(): IconConfiguration
setIconOrder(category: IconCategory, names: readonly string[]): void
```

`loadIcons` replaces the selected icon set; omitted categories become empty.
`addIcon`, `removeIcon`, `hasIcon` and `setIconOrder` take the icon category
`"actor"` or `"workObject"`; any other value throws
`TypeError("Unknown icon category: …")` before anything changes.
`addIcon` adds one actor or work-object icon to that selection. Replacing the
artwork of an icon that is already selected keeps it in its place in the
order.

The icon set is part of the story document, so editing it is a story change.
`loadIcons`, `addIcon`, `removeIcon` and `setIconOrder` fire `story.changed`
(debounced like every other `story.changed`) when they change the icon set
that `export()` writes: its name, or the icons, their artwork or their order
in either category. `icons.changed` fires as before. A call that leaves the
exported icon set as it was fires no `story.changed`, for example:

- `loadIcons` with an icon set equal to the current one, or with the same
  icons and no name;
- `addIcon` with the artwork the icon already has;
- `removeIcon` of an icon that is not selected, or of the last icon of its
  category while an element uses it: the export still writes an icon that
  elements use (see `used` below), after the selected ones;
- `setIconOrder` with the current order, or one that moves only
  integer-like names, which the export writes first whatever their order
  (see below);
- a name on an icon set without icons, because the export writes no name
  then.

The `initialIconSet` a client is created with is part of setting it up, not an
icon-set edit: the new client starts without changes. Every later call is an
icon-set edit, before the first import as after it (see [Events](#events)).

An icon-set edit adds no undo step: undo and redo pass it by. A host that
wants to take one back applies the earlier icon set again, for example from a
`getIconConfiguration()` snapshot taken before.

Icon names are preserved verbatim, also names such as `__proto__` or
`toString` that every JavaScript object inherits: `hasIcon` reports only icons
of the icon set, and the icon maps keep such a name as their own key. Icon markup is treated as untrusted input and
may be normalized when stored or exported. Static SVG artwork is supported,
including shapes, text, transforms, gradients, clipping, masks, presentation
attributes and a restricted set of inline presentation styles. Scripts, event
handlers, `foreignObject`, animation, embedded stylesheets and executable or
external references are removed. Malformed or fully removed artwork is retained
under its original name as an empty inert SVG. Supported base64 PNG, JPEG, GIF
and WebP data URLs are preserved after validation.

Files saved by SVG editors such as Inkscape, Illustrator and draw.io are
accepted: the XML declaration, comments and an SVG DOCTYPE without an internal
subset are dropped, and base64 that is wrapped over several lines is
unwrapped. A DOCTYPE that declares entities or carries an internal subset
turns the icon into the empty inert SVG. Editor namespaces such as Inkscape's
`inkscape:` and `sodipodi:` elements and attributes are removed, while the
artwork they describe stays. `<symbol>` artwork is kept and drawn where a
`<use>` refers to it, by `href` or `xlink:href`; a sprite sheet with no
`<use>` draws nothing and is stored as the empty inert SVG. SVG fonts are
removed, and an `id` that names a document property, such as `head` or
`title`, is removed, so a `<use>` that refers to it draws nothing.

Embedded stylesheets are removed, so colours that an editor writes into a
`<style>` element and applies through classes are lost: the shapes keep their
geometry, and the canvas draws them all in the element's colour. Adobe
Illustrator does this with its "Internal CSS" styling option. Export such
icons with the "Presentation Attributes" styling option instead, which writes
the colours onto the shapes.

`getIconConfiguration()` adds the information that selection-only `getIcons()`
does not expose:

```ts
interface IconConfiguration {
    name: string;
    catalog: IconMap;
    selected: { actor: readonly string[]; workObject: readonly string[] };
    used: { actor: readonly string[]; workObject: readonly string[] };
}
```

`catalog` includes the artwork the host registered and the artwork the current
story brought, including artwork kept for elements after removal from the
creation selection. Artwork of previously imported stories is not kept.
`selected` is the current palette order and `used` lists distinct names
referenced by the story.
`setIconOrder` requires an exact permutation of the selected names in one
category. Duplicates, omissions, and extras throw before mutation; an unchanged
order is a no-op and does not emit `icons.changed`.

Existing methods compose the rest of a configuration workflow:

- Add or replace artwork/membership with `addIcon`; remove membership with
  `removeIcon`; query it with `hasIcon`.
- Apply/import a selection with `loadIcons`; read selected artwork with
  `getIcons`.
- Rename the set with `loadIcons({ ...client.getIcons(), name })`.
- Build drafts, filter a built-in catalog, cancel edits, and define reset policy
  in the host, then apply the result once.

Selection order is reliable within an editor session. EGN v4 stores icon maps
as object keys, so integer-like icon names may be reordered by JavaScript during
an export/import round trip; the file format is intentionally unchanged. For
the same reason a reorder that moves only integer-like names changes no story
document and fires no `story.changed`.

## Label dictionary

```ts
getLabelDictionary(): LabelDictionary
renameLabels(changes: readonly LabelRename[]): readonly string[]
```

The dictionary is a detached current snapshot with `activities` and
`workObjects` arrays of `{ label, originalLabel }` entries. Entries are
deduplicated by exact label text and sorted case-insensitively. A work-object
entry may include representative `icon` artwork as a data URL that an `<img>`
can load: SVG artwork is percent-encoded, so a `#` in it, as in
`fill="#ff0000"`, stays part of the picture; image artwork keeps its own data
URL. Missing artwork never hides the label.

Each rename is `{ category: "activity" | "workObject", originalLabel, label }`.
All matches are resolved before changes begin, so swaps and chains are
simultaneous. An empty `label` clears it. Unchanged and unmatched entries
are no-ops. Conflicting replacements for the same category/original text throw
before mutation. The returned IDs are the changed elements.

The whole effective batch is one undoable operation using the existing label
layout commands, so sequence numbers and layout behavior are preserved.
`labels.changed` provides a fresh snapshot after rename, undo/redo, and every
successful import.

## Headless replay

```ts
getReplayState(): ReplayState
startReplay(options?: { showGroups?: boolean }): ReplayState
stopReplay(): ReplayState
nextReplayStep(): ReplayState
previousReplayStep(): ReplayState
seekReplayStep(index: number): ReplayState
setReplayShowGroups(value: boolean): ReplayState
```

Replay groups actor-originating activities by numeric sequence number; equal
numbers are one parallel step and gaps remain playable. Each step traces through
downstream work objects with cycle guards and stops at actors. Reveal is
cumulative and includes annotations and labels; the current step is highlighted.
Groups default to hidden and can be toggled independently.

Every call returns a detached state:

```ts
interface ReplayState {
    active: boolean;
    stepIndex: number | null; // zero-based; null while inactive
    stepCount: number;
    sequenceNumber: number | null;
    hasGroups: boolean;
    showGroups: boolean;
}
```

Starting shows the first step. Empty/non-replayable stories remain inactive;
navigation clamps at both ends. Starting closes the label editor, the
activity popup, the selection and context pad, and the color picker; what the
user typed into the label editor or the activity popup is discarded, not
committed. A successful import, any
modeling/undo/redo command, or destruction stops replay and restores normal
presentation without changing geometry or history. Failed imports preserve it.

The core has no playback timer. Hosts may call `nextReplayStep()` on their own
schedule and must stop that timer whenever `replay.changed` reports
`active: false`.

## Lifecycle

```ts
destroy(): void
```

Tears down the modeler and releases its resources. Call it before removing the
container from the DOM. Destruction is idempotent and cancels pending PNG
exports without delivering later host events.

A destroyed client stays destroyed. Every other method throws
`Error("EgonClient has been destroyed")` before it does anything, also the
reads (`export`, `getIcons`, `getViewport`, …) and `on` and `off`;
`exportSVG` and `exportPNG` reject with that error instead. `destroy()` itself
may be called again and does nothing. `destroy()` already removes every
subscription, so a host that also calls `off` in its teardown calls it before
`destroy()` ([ADR API-5](adr/public-api.md#api-5)).

## Advanced integration

The raw plugin is intentionally not public. Pass diagram-js modules through
`EgonClient.create(config, additionalModules)` when a host needs an extension;
all persistence, dialogs, notifications, downloads, configuration drafts, and
playback controls remain host-owned.

Each module is constructed once for the editor session the user sees, and once
for every import rehearsal and [visual export](#static-image-export), which
destroy their instance afterwards. An import keeps the shown session: its instance sees
`diagram.clear` before the imported story is drawn, not `diagram.destroy` (see
[The canvas across an import](#the-canvas-across-an-import)).

### Telling the live editor session

A module learns which of these sessions it is in from the service
`editorSessionPurpose`, which it can read in its constructor
([ADR ARC-6](adr/architecture.md#arc-6)). Its `current` is

- `"live"` in the session the user sees,
- `"rehearsal"` in one an import draws off screen, which is thrown away
  unless the import shows it to the user,
- `"visualExport"` in one that an SVG or PNG export renders.

In the [rare cases](#the-canvas-across-an-import) in which an import replaces
the canvas, its rehearsal, or a session it built from the previous story,
becomes the live one. Its `current` then changes to `"live"`, and the event
`dst.session.live` fires once on its event bus, without a payload, before
`import()` returns or throws. The replaced session is destroyed right after.
So read `current` each time instead of keeping its value.

A module does nothing visible or global unless its session is live: no DOM
outside its canvas, no keys, no timers, no message to the host.

```ts
class ZoomPanel {
    static $inject = ["editorSessionPurpose", "eventBus", "canvas"];

    constructor(purpose, eventBus, canvas) {
        const mount = () => {
            // The user sees this canvas.
        };
        if (purpose.current === "live") {
            mount();
        } else {
            // Never fires in a session that is thrown away.
            eventBus.on("dst.session.live", mount);
        }
        eventBus.on("diagram.destroy", () => {
            // Remove what `mount` added, if it ran.
        });
    }
}
```

`dst.session.live` never fires in a session that is live from the start, and
no listener can stop it; one that throws is reported through `reportError`,
and the others still run.

### Telling an import from the user

An import changes the view and every element, on the same event bus on which
the user's own changes arrive. Two events bracket it, under the names
bpmn-js gave them ([ADR ARC-10](adr/architecture.md#arc-10)):

- `import.render.start` (`{}`) fires on the live session's event bus when an
  import starts to run, before it changes anything.
- `import.done` fires once the import is over, on the session that is live by
  then, which is another one in the
  [rare cases](#the-canvas-across-an-import) in which the import replaced the
  canvas. An accepted import hands it `{ warnings }`, a list of strings: a
  migration from an older EGN version, and each connection it dropped
  because an end is missing. A rejected one hands it
  `{ error, warnings: [] }`, where `error` is what `import()` throws.

Every start gets one end, so everything a module hears in between is the
import's. A session that an import promotes was built as its rehearsal and
hears only the end, after `dst.session.live`, so a module that is not live yet
counts as inside an import. A rehearsal that is thrown away and a visual
export fire neither. Neither event can be stopped, and a listener that throws
is reported through `reportError` without failing the import or keeping the
other listeners from hearing the event.

A listener of either event that calls `EgonClient.import()` gets the error
`Cannot start a reentrant import`, like every callback that runs inside an
import; it starts the next import in a later task. A listener may destroy the
client. From `import.render.start` the import then draws nothing and throws,
and no `import.done` follows on the destroyed session.

```ts
class UserViewChanges {
    static $inject = ["editorSessionPurpose", "eventBus"];

    constructor(purpose, eventBus) {
        let importing = purpose.current !== "live";
        eventBus.on("import.render.start", () => {
            importing = true;
        });
        eventBus.on("import.done", () => {
            importing = false;
        });
        eventBus.on("canvas.viewbox.changed", () => {
            if (!importing) {
                // The user or the host moved the view.
            }
        });
    }
}
```

### Keeping the label editor and the activity popup shut

An extension module that locks the canvas can keep both interactions shut.
Each asks a question on the event bus before it opens, whichever way the user
opens it, and again before it reopens after an import or a host's view change:

| Question                         | Payload       | Asked before                                       |
| -------------------------------- | ------------- | -------------------------------------------------- |
| `directEditing.activate.allowed` | `{ element }` | the label editor opens on `element` (diagram-js)   |
| `activityPopup.open.allowed`     | `{ element }` | the activity popup opens on the activity `element` |

```ts
function keepShut(eventBus: EventBus) {
    eventBus.on(
        ["directEditing.activate.allowed", "activityPopup.open.allowed"],
        () => (locked ? false : undefined),
    );
}
```

A listener that returns `false` or calls `event.preventDefault()` keeps the
interaction shut, and nothing else happens. Without such an answer it opens.
When a reopening is refused, the interaction stays closed and what the user
typed is dropped without being committed. An answer decides about openings
only: it does not close an interaction that is already open
([ADR EDT-8](adr/editor-features.md#edt-8)).

An extension module of a collaborative-modeler client needs this only for a
lock of its own: `client.setReadOnly(true)` keeps both shut already, with
every other way to a change.

### Following a read-only story

A [collaborative-modeler host](#a-read-only-story) can make the story
read-only. Every editor session has the service `editorReadOnly`, whose
`current` says so. It is there before the first module is constructed, so a
module can read it in its constructor, also in a session an import builds
while the story is read-only. Read `current` each time instead of keeping it.
With `EgonClient` it is always `false`.

Each real change fires `dst.readOnly.changed` with `{ readOnly }` once on the
live session, after the gesture and the open label editor or activity popup
have ended:

```ts
function followReadOnly(editorReadOnly, eventBus) {
    const show = (readOnly) => palette.classList.toggle("dimmed", readOnly);
    show(editorReadOnly.current);
    eventBus.on("dst.readOnly.changed", ({ readOnly }) => show(readOnly));
}
followReadOnly.$inject = ["editorReadOnly", "eventBus"];
```

A read-only story refuses whatever the core does not know to change nothing
([ADR EDT-11](adr/editor-features.md#edt-11)). For your own modules this
means:

- An editor action you registered with `editorActions.register` does not run
  through `editorActions.trigger`, a palette entry you added does nothing, and
  a key binding you added with `keyboard.addListener` is not called. That
  holds for an action that changes nothing too. Call your own function
  directly, from your own button or from a key listener on an element around
  the canvas: a refused key reaches it, neither prevented nor stopped.
- The context pad and the popup menu do not open, with your entries or
  without.
- A drag you start with `dragging.init` under a prefix of your own is
  refused: `init` returns `false`.
- `rules.allowed` is `false` for every rule but `element.copy`, yours
  included.
- `commandStack.execute`, and so every method of `modeling`, throws an error.
  Read `editorReadOnly.current` before a module changes the story by itself,
  for example on a timer or in its constructor. `undo` and `redo` do nothing,
  and `canUndo` and `canRedo` are `false` until the unlock.

### Changing the view from an extension module

A module or the host's chrome may change the view through the session's own
diagram-js services, for example `canvas.zoom(1.7)`,
`canvas.zoom("fit-viewport")`, `canvas.viewbox(box)`,
`canvas.scroll({ dx, dy })` or `zoomScroll.stepZoom(1)`. Such a call counts as
the host's view change, as `setViewport` does: a label editor or an activity
popup the user has open keeps its input, its focus and its caret and moves with
its element, and the story does not change.

A view change counts as the user's only while the browser delivers the user's
own view input to the canvas: the wheel, a pan on the empty background or with
the hand tool, or a view key, which is `+`, `=`, `-`, `0` or an arrow key with
Ctrl or Cmd. It commits an open label editor and leaves an open activity popup
where it is. A module that changes the view while one of these is delivered
counts as the user too. During any other key, such as `E` or an undo, it counts
as the host. The editor actions `stepZoom`, `zoom` and `moveCanvas` count as the
user's when a view key triggers them and as the host's when a button does
([ADR EDT-7](adr/editor-features.md#edt-7)).

### Aligning the story to the origin

The core never moves the whole story
([ADR EDT-1](adr/editor-features.md#edt-1)). A host that needs positive
coordinates, for a tool that rejects negative ones, registers a module that
moves it, for example
[`@bpmn-io/align-to-origin`](https://github.com/bpmn-io/align-to-origin). Such a
module has to run the move through the command stack, as that library does: then
it is one undo step and fires `story.changed`. Align before a save, not in
reaction to that event. A host that calls the module from outside must reach the
instance of the [live session](#telling-the-live-editor-session), not one of a
rehearsal or a visual export.

### The palette without a pointer

A click on a palette entry that creates an element, made by a pointer, starts
a placement that follows the pointer. A click without one places the element
at once ([ADR EDT-10](adr/editor-features.md#edt-10)): a `click` event whose
`detail` is 0, as Enter or Space on a focused button, a screen reader or
`entry.click()` makes it. The element goes to the centre of the visible
canvas, or of the [`freeArea`](#creating-and-attaching) a
collaborative-modeler host names, and as far down and right of it as other
elements lie there. It is selected, its label editor opens, and one undo
removes it.

The core draws the entries as diagram-js does: they are not focusable. A host
that wants a palette for the keyboard gives them a tab stop and turns Enter
and Space into clicks.

## Collaborative-modeler hosts

A host that embeds every notation through the collaborative-modeler contract
of `@miragon/modeler-api` uses the `egon-core/collaborative` entry instead of
`EgonClient` ([ADR API-4](adr/public-api.md#api-4)). The client it creates
runs on the same engine as `EgonClient`, passes the story document as text,
and meets the contract's laws and its recommendations.

```ts
import {
    createCollaborativeModeler,
    mergeDomainStoryText,
    DOMAIN_STORY_NOTATION, // "domain-story"
} from "egon-core/collaborative";
import "egon-core/style.css";
import {
    apiVersionsCompatible,
    MODELER_API_VERSION,
} from "@miragon/modeler-api";

const client = createCollaborativeModeler({ fitOnImport: true });
if (!apiVersionsCompatible(client.meta.apiVersion, MODELER_API_VERSION)) {
    throw new Error("This host binds another contract version");
}
client.attachTo(document.getElementById("canvas")!);
await client.importText(sharedText);
const stopListening = client.onContentChanged(() => {
    saveSharedText(client.exportText());
});
```

`@miragon/modeler-api` is an exact runtime dependency of egon-core, and only
this entry and `egon-core/document` import it: the bundle of an `EgonClient`
host does not contain it. A host that imports the contract's types or helpers itself declares the
same version in its own `package.json`. The entry exports
`createCollaborativeModeler`, `createCollaborativeViewer`,
`mergeDomainStoryText`, `DOMAIN_STORY_NOTATION` and the types `CollaborativeClientOptions`,
`CollaborativeClientWithExtensions` and `CollaborativeExtensions`; the
contract's own types come from `@miragon/modeler-api`.

### Creating and attaching

`client.meta` is `{ notation: "domain-story", apiVersion, editable: true }`
(`false` for a [viewer](#a-viewer)), where `apiVersion` is the `MODELER_API_VERSION` of the `@miragon/modeler-api`
version egon-core pins.
`attachTo(host)` mounts the canvas once, into an HTML element that is
attached to the document and has a size. A second call, an element that is
not HTML (such as an SVG element) and a call after `destroy()` throw.

`createCollaborativeModeler(options)` takes the contract's options under the
contract's names and defaults, plus `additionalModules`:

- `fitOnImport` (default `true`): every import fits the story into the view.
  In a container without width or height, such as a hidden one, the fit
  waits until the container has a size, unless the host sets a view first. A
  story more than 2,000 times as wide or as high as the container, or as the
  rectangle `freeArea` leaves free, keeps the view, and the import resolves.
- `freeArea`: given `insets`, that fit centres the story in the rectangle
  the insets leave free, scaled down but never zoomed in. The insets and the
  container's size are read each time the fit runs. A side that is negative
  or not a finite number counts as no inset. Insets that leave no free width
  or height, and an `insets` function that throws, give the fit into the
  whole container; the error is reported through the window's
  `reportError`, because the import has committed and still resolves. Given
  only `center`, the fit is the one without the option. Both forms also say
  where an element goes that the user places from the palette without a
  pointer (see [The palette without a pointer](#the-palette-without-a-pointer)):
  to the point `center()` gives, in diagram coordinates, or to the centre of
  the rectangle the insets leave. The function is called at each such
  placement. When `center()` gives `undefined`, no point with finite
  coordinates or a point outside the visible canvas, or when either function
  throws, the element goes to the centre of the visible canvas; what was
  thrown is reported as for the fit.
- `undoRedoKeys` (default `true`): `false` leaves Cmd/Ctrl+Z,
  Cmd/Ctrl+Shift+Z, Cmd/Ctrl+Y and Cmd/Ctrl+Shift+Y to the host, neither
  prevented nor stopped. Every other key binding stays, and a label being
  edited keeps its own undo.
- `additionalModules`: extra diagram-js modules for every editor session, as
  `EgonClient.create` takes them (see
  [Advanced integration](#advanced-integration)).

### Text, changes and view

- `importText(text)` replaces the story with the story document in `text`,
  in every EGN version that `EgonClient.import` reads. It never calls the
  `onContentChanged` listeners and starts an empty undo history; the icon set
  of the story document becomes the client's. It resolves with `warnings`:
  a migration from an older EGN version, and each connection it dropped
  because an end is missing. It rejects for a text that does not parse, a
  blank one included
  ([Story document texts without a canvas](#story-document-texts-without-a-canvas)),
  or that the import refuses, in both cases with a `StoryDocumentRefusal`
  ([Why an import refuses a text](#why-an-import-refuses-a-text)). When the parser or the rehearsal rejects the
  text, the story, its undo history and the selection stay as they were.
  An import rejected after the canvas was cleared, in the redraw or last
  fallback of [ADR ARC-8](adr/architecture.md#arc-8), shows the previous
  story again, but with an empty undo history, a stopped replay, and the
  emptied selection reported once. An import whose listener destroyed the
  client rejects too (see [`destroy()`](#the-import-queue-and-destroy)).
  The canvas element, its focus and the
  subscriptions survive an import
  ([The canvas across an import](#the-canvas-across-an-import)).
- `exportText()` returns the canonical text of the story document:
  importing that text and exporting again returns it byte for byte.
- `onContentChanged(listener)` is called synchronously for every change of
  the story document: a command, an undo, a redo, and an icon-set edit or a
  rename through the extensions. Inside the listener `exportText()` already
  returns the change. It returns the unsubscribe function.
- `getViewState()` returns `{ x, y, width, height }` in diagram coordinates,
  or `undefined` before `attachTo` and after `destroy()`. `setViewState`
  takes such a state back; it is no change of the story and never commits
  an open label editor or activity popup.

### Elements, content bounds and gestures

- `elements` is one frozen object for the client's life. `list()` gives each
  actor, work object, activity, annotation, annotation link and group once,
  under the id of its element record, with its label as `name`: an
  annotation's text, and no `name` for an empty label. The list follows the
  order the canvas holds the elements: an import draws the groups first,
  then the actors, work objects and annotations, then the activities and
  annotation links, each in the order of the story document; elements added
  later come after them. `bounds(id)` is the element's own box in diagram
  coordinates (the box around the waypoints for a connection), without its
  label. `reveal(id)` selects the element and, when the view does not show
  it with some room around it, centres it at the same zoom; it returns
  `false` for an id that is not listed. `selection()` and
  `onSelection(listener)` give the selected ids in the order they were
  selected. Removing selected elements reports what stays selected once, not
  once per element. An import reports an emptied selection as `[]` once,
  after it has drawn the story. Before `attachTo` and after `destroy()` the
  surface knows no element, and none of its methods throws.
- `contentBounds()` is the box of what the canvas draws of the story, labels
  included, united with every element box. It is measured from the drawn
  layer once per change of the drawing, so zoom and scroll do not move it;
  in a container without a size it is the union of the element boxes. It is
  `undefined` for a story without elements, before `attachTo` and after
  `destroy()`.
- `interaction` reports whether the user holds a gesture on the canvas: a
  drag or placement with the pointer, such as moving, resizing or connecting
  elements, a lasso selection, or placing an element from the palette.
  `active()` reads it, and `onChange(listener)` reports each change. A drag
  counts once its press has moved past diagram-js's drag threshold; a pan of
  the view, a tool that is only armed, an open label editor or activity
  popup, and keys never count, and neither does an element placed from the
  palette without a pointer. A drop reports `false` after its change has
  reached `onContentChanged`, so a host that reads the story when it hears
  `false` reads the drop. A host with a live sync defers a remote import
  while a gesture runs; an import that runs anyway cancels the gesture
  first and reports `false`. An import whose text is rejected before the
  canvas changes leaves the gesture running.

### A read-only story

```ts
client.setReadOnly(true); // the connection is gone
client.isReadOnly(); // true
client.setReadOnly(false); // and back
```

`setReadOnly(true)` keeps the user from changing the story, at once and until
`setReadOnly(false)`: across every import, accepted or rejected, and also when
it is called before `attachTo`. It throws after `destroy()`; `isReadOnly()`
never throws.

- The user can still select, also with the lasso and with Cmd/Ctrl+A, copy,
  zoom, and pan, with the hand tool or by dragging anywhere on the canvas.
  Everything else does nothing: dragging elements, bendpoints and handles, the
  palette's other entries, the context pad, the label editor, the activity
  popup, delete, cut, paste, undo and redo. A key that does nothing reaches
  the page.
- `importText`, the view, `elements.reveal`, replay and visual export go on.
  The [extensions](#extensions) that change the story document throw, so
  `exportText()` changes only through an import.
- Locking ends a held gesture as Escape does, and `interaction` reports
  `false` before the call returns. An open label editor or activity popup
  closes, and what the user typed is dropped, not committed. Read the story
  after the call, not before, if you save it at that moment.
- The undo history stays: after the unlock the user can undo what they did
  before the lock, unless an import came in between, which starts an empty
  history.
- The core shows no sign that the story is read-only. The palette stays
  visible. Show your own sign, and dim or hide the palette if you want to.

For extension modules see
[Following a read-only story](#following-a-read-only-story).

### A viewer

```ts
import { createCollaborativeViewer } from "egon-core/collaborative";

const viewer = createCollaborativeViewer();
viewer.attachTo(document.getElementById("canvas")!);
await viewer.importText(sharedText);
```

A host that only shows a story uses the viewer. It is the same client with
`meta.editable: false`, whose story is [read-only](#a-read-only-story) for
good:

- `setReadOnly(false)` throws, `setReadOnly(true)` does nothing, and
  `isReadOnly()` is always `true`. For a story the user may edit later, use
  `createCollaborativeModeler` and lock it.
- The palette and the context pad are not in the page. Extension modules can
  still register entries with their services; nothing shows them.
- The user can select, copy, zoom, pan and use the lasso with the keys and
  the pointer as on any read-only story.
- `onContentChanged` and `interaction.onChange` are never called, and
  `interaction.active()` is always `false`.
- It takes the options of `createCollaborativeModeler`. `undoRedoKeys` has no
  effect, because the viewer leaves those keys to the page anyway.

### Extensions

`extensions` is a frozen object of `EgonClient`'s methods for icons, the
label dictionary, replay and visual export: `loadIcons`, `addIcon`,
`removeIcon`, `getIcons`, `hasIcon`, `getIconConfiguration`, `setIconOrder`,
`getLabelDictionary`, `renameLabels`, `getReplayState`, `startReplay`,
`stopReplay`, `nextReplayStep`, `previousReplayStep`, `seekReplayStep`,
`setReplayShowGroups`, `exportSVG` and `exportPNG`. They behave as the
sections above describe, with these differences:

- There is no `on`. A host reads the icon set, the label dictionary and the
  replay state again after `onContentChanged` and after each `importText`
  settles. A command, an undo, a redo and a successful import stop a running
  replay; a successful import also cancels a pending `exportPNG`, which
  rejects with `AbortError`.
- They are not queued and act at once on the story the client shows. While
  an import runs and while the story is read-only, the methods that change
  the story document (`loadIcons`, `addIcon`, `removeIcon`, `setIconOrder`,
  `renameLabels`) throw and change nothing.
- Before `attachTo` and after `destroy()` every method throws; `exportSVG`
  and `exportPNG` reject instead.

### The import queue and `destroy()`

- An `importText` at rest runs before the call returns.
- An `importText` called from a listener the client calls or from the
  host's `freeArea` function, or while an earlier import waits or runs,
  waits for a later task, once the user action that the call belongs to has
  finished. Waiting imports run one per task, in call order, and their
  Promises settle in call order; a rejected import does not stop the queue.
- Extension modules hear each import start and end as
  [`import.render.start` and `import.done`](#telling-an-import-from-the-user).
  The start fires when the import runs, not when `importText` is called, and
  before the text is parsed, so a text that does not parse fires both. The
  end fires after the fit, just before the Promise settles, with the
  `warnings` it resolves with or the `error` it rejects with. In a container
  without a size the fit still waits by then. An `importText` from a listener
  of either event waits for its turn. A client destroyed from a listener of
  the start rejects the import and still fires its end, with that error,
  since the canvas is removed in a later task.
- A host may call `destroy()` from any listener, also while the user's input
  or a method of the client runs. It closes at once: no listener is called
  afterwards, and every waiting import rejects. The canvas is removed at
  once when no delivery and no method runs, otherwise in a later task. An
  import that called the listener which destroyed the client rejects, also
  once it has drawn the story. A second `destroy()` does nothing.

### Merging story document texts

```ts
mergeDomainStoryText(lastSyncedText, externalText, draftText): string
```

`egon-core/document` exports the same function for a host without a canvas
(see [below](#story-document-texts-without-a-canvas)).

A host whose shared text changes under the user's unsaved edits passes the
text both sides started from, the outside text and the client's
`exportText()`, and imports the merged text it gets back
([ADR DOC-7](adr/documents.md#doc-7)). The merged text is canonical. When
the texts are ones a client exported, its import resolves without warnings
and the export returns it byte for byte.
An unchanged side keeps the other side's text byte for byte, and the same
three texts always give the same result.

The merge works on elements by id, each element as one value. It throws a
`MergeConflictError` whose `conflictingIds` name every conflict once, in
code-point order. Two different conflicts never share a name:

- an element is named by its id. An id that is empty or begins with `/` or
  `~` gets a `~` before it, so `~/a` names the element `/a`, and `~~b` the
  element `~b`;
- any other value is named by the JSON Pointer
  ([RFC 6901](https://www.rfc-editor.org/rfc/rfc6901)) to its field in the
  story document: `/` before each key, and in a key `~` written as `~0` and
  `/` as `~1`. A key or an icon name keeps its dots and every other
  character, so the unknown envelope field `domainStory.title` is
  `/domainStory.title`, apart from the title `/domainStory/title`.

A name that begins with `/` is a field, every other one an element. The
merge names:

- two different changes to one element, in any fields, or a change on one
  side against its removal on the other: the element id;
- a reference that resolves in the merged text otherwise than on a side
  that holds the element as merged: the element and the id it references.
  This is a connection that one side adds or changes while the other
  removes its source or target, a member that one side adds to or changes
  in a group the other removed, and a connection whose missing end the
  other side adds. A member that the removing side's own text still places
  in the removed group keeps that place. Two groups that each side put
  into the other name both ids, and a cycle closed through a group neither
  side changed names that group too. A connection's `parent` is no
  reference;
- two different values of `title`, `description`, `version`, a scope value
  or an unknown field: its field, such as `/domainStory/title`,
  `/domainStory/scope/granularity` or `/origin`;
- two different artworks of one icon, two different icon-set names or two
  different reorderings of a palette: `/iconSet/actors/Person`,
  `/iconSet/name` or `/iconSet/actors`; an icon that one side removed while
  the other draws a merged element with it: the icon and those elements;
- groups that the two sides together nest more than 1,000 deep, which the
  import refuses: every group past that depth, also one neither side
  changed.

Sequence numbers are never renumbered: activities that both sides gave the
same sequence number keep it. Geometry is not reconciled. A text that is not
JSON, that the import refuses, or that is not in the EGN 4.0.0 shape that
`exportText()` writes throws a `MergeConflictError` without ids.

### Not offered

The client does not offer the contract's `appearance` surface.

## Story document texts without a canvas

```ts
import {
    checkStoryDocumentText,
    mergeDomainStoryText,
    newStoryDocumentText,
    StoryDocumentRefusal,
} from "egon-core/document";
```

`egon-core/document` holds data and functions over the text of a story
document, for a host without a canvas: the extension side of an editor, a
server, a command-line tool or an agent
([ADR API-1](adr/public-api.md#api-1)). It loads in plain Node without a
bundler and needs no DOM, no stylesheet and no editor: apart from its own
code it imports `@miragon/modeler-api`, whose `MergeConflictError` the merge
throws. Its type declarations need the `DOM` lib all the same, because those
of `@miragon/modeler-api` name DOM types.

- `mergeDomainStoryText` is the function `egon-core/collaborative` exports,
  described under
  [Merging story document texts](#merging-story-document-texts).
- `newStoryDocumentText(title?: string, iconSet?: IconSetData): string`
  returns the text of a new story document: no elements, that title, an
  empty description, and the starter icons (`egon-core/icons`) unless
  `iconSet` is given. `exportText()` returns it byte for byte after
  importing it, so a host that writes it into a new file does not see the
  file as changed; `EgonClient.export()` returns the same JSON value. The
  title is written as given: a host that shows a title on one line folds
  line breaks and white space before the call. Artwork in `iconSet` comes
  back unchanged only when it is spelled as an export writes it, such as the
  icon set of an exported story document, because an import sanitizes it.
- `checkStoryDocumentText(text: string): StoryDocumentRefusal | undefined`
  tells why an import would refuse the text, or `undefined` when it would
  take it. See [below](#why-an-import-refuses-a-text).

No import and no merge reads a blank text as an empty story: a file is blank
for a moment while another program rewrites it, and the import would empty
the canvas. A host that knows that a blank file was just created maps it
itself:

```ts
const text = fileText.trim() === "" ? newStoryDocumentText() : fileText;
await client.importText(text);
```

### Why an import refuses a text

`importText` rejects with a `StoryDocumentRefusal`, `EgonClient.import()`
throws one, and `checkStoryDocumentText` returns the same one without a
canvas. It is an `Error` with these fields:

| Field     | Content                                                                                     |
| --------- | ------------------------------------------------------------------------------------------- |
| `name`    | `"StoryDocumentRefusal"`                                                                    |
| `reason`  | a stable code, one of the table below                                                       |
| `path`    | the names and indexes from the story document down to the refused value, as the file has it |
| `message` | the reason and the place, for a person to read; it may change                               |

```ts
const refusal = checkStoryDocumentText(text);
if (refusal) showProblem(locate(text, refusal.path), refusal.message);
```

The path of an actor without `x` is
`["domainStory", "businessObjects", 0, "x"]`: the last step may name a field
that is missing, and an empty path is the whole text. Older egon.io versions
wrote some levels as JSON text inside a string. There the path has the step
`{ jsonText: true }`: `["dst", { jsonText: true }, 3, "x"]` leads into the
JSON that the string `dst` holds. In those files the message calls a field by
its EGN 4.0.0 name, and the path by the name the file has.

| `reason`                   | The value at `path`                                                                     |
| -------------------------- | --------------------------------------------------------------------------------------- |
| `invalid-json`             | is a text that is not JSON: the whole text, or a level written as JSON text             |
| `unrecognized-format`      | is not a domain story in any EGN version                                                |
| `nested-too-deep`          | is an object or a list more than 1,000 levels deep                                      |
| `groups-nested-too-deep`   | is the `parent` of a group that lies more than 1,000 groups deep                        |
| `not-an-object`            | has to be an object                                                                     |
| `not-a-string`             | has to be a text; an icon's artwork is one too                                          |
| `empty-string`             | is an empty text where an id, a type, a source or a target has to stand                 |
| `not-a-boolean`            | has to be `true` or `false`                                                             |
| `not-an-array-of-strings`  | has to be a list of texts                                                               |
| `not-a-finite-number`      | has to be a finite number                                                               |
| `not-positive`             | is a width or a height of 0 or less                                                     |
| `position-out-of-range`    | is an `x` or a `y` past the largest 32-bit float                                        |
| `duplicate-element-id`     | is the id of an earlier element                                                         |
| `reserved-element-id`      | is an id the canvas cannot hold, such as `toString` or one that begins `__implicitroot` |
| `unsupported-element-type` | names no element type                                                                   |
| `too-few-waypoints`        | has to be a list of at least two waypoints                                              |

- An import stops at the first refusal, so there is one refusal, not a list.
- A later version may add a code. A host shows a refusal with a code it does
  not know by its message.
- What an import repairs is no refusal: a text with an activity whose target
  is missing passes the check, and `importText` reports the repair in its
  `warnings`.
- An import can also fail for a reason that is not in the text, such as a
  destroyed client. Its error is then no `StoryDocumentRefusal`.
- A `MergeConflictError` without ids carries the message of the refusal.
- An `EgonClient` host that does not want `@miragon/modeler-api` in its
  bundle compares `error.name` and imports `StoryDocumentRefusal` with
  `import type`.
