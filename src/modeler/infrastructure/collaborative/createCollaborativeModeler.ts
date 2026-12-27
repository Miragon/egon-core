import type { ModuleDeclaration } from "didi";
import {
    MODELER_API_VERSION,
    type CollaborativeModeler,
    type CollaborativeModelerOptions,
    type DiagramPoint,
    type ElementBounds,
    type ElementsSurface,
    type FreeArea,
    type FreeAreaInsets,
    type InteractionSurface,
} from "@miragon/modeler-api";

import { CollaborativeClient } from "../../service/CollaborativeClient";
import type { CollaborativeExtensions } from "../../service/CollaborativeExtensions";
import {
    reportPostCommitError,
    reportToConsoleOnly,
} from "../../../shared/infrastructure/reportError";
import { withoutEditingChromeModule } from "../read-only/withoutEditingChrome";
import { DiagramJsCollaborativeEngine } from "./DiagramJsCollaborativeEngine";
import { NextTaskScheduler } from "./NextTaskScheduler";

/** The notation id of Domain Storytelling under the contract. */
export const DOMAIN_STORY_NOTATION = "domain-story";

/**
 * The contract's options under the contract's names and defaults, plus
 * `EgonClient`'s escape hatch for diagram-js modules (ADR API-4).
 *
 * - `fitOnImport` (default true): fit the story into the view after every
 *   import; in a container without width or height the fit waits until it
 *   has a size, unless the host sets a view first.
 * - `freeArea`: given `insets`, that fit shows the story in the free
 *   rectangle the insets leave, read from the host and from the container's
 *   size each time the fit runs, also when it waited for a size. A side that is negative or not a finite
 *   number counts as no inset; insets that leave no free width or height,
 *   and insets that throw, give the fit into the whole container. Given only
 *   `center`, the fit is the one without the option.
 *   Either form also says where an element goes that the user places without
 *   a pointer: to the centre, or to the centre of the rectangle the insets
 *   leave. A centre that is no point, that the view does not show or that
 *   throws counts as none; without one, the element goes to the centre of
 *   the canvas (ADR EDT-10).
 * - `undoRedoKeys` (default true): `false` leaves the keys the canvas binds
 *   to undo and redo (Cmd/Ctrl+Z, Cmd/Ctrl+Shift+Z, Cmd/Ctrl+Y and
 *   Cmd/Ctrl+Shift+Y) to the host, neither prevented nor stopped; every
 *   other key binding stays, and a label being edited keeps its own undo
 *   either way.
 */
export interface CollaborativeClientOptions extends Pick<
    CollaborativeModelerOptions,
    "fitOnImport" | "freeArea" | "undoRedoKeys"
> {
    /** Extra diagram-js modules for every editor session, as `EgonClient.create` takes them. */
    readonly additionalModules?: ModuleDeclaration[];
}

/** The contract's client, plus what the contract does not cover (ADR API-4). */
export interface CollaborativeClientWithExtensions extends CollaborativeModeler {
    /**
     * The contract's optional elements surface, always present here, with
     * `bounds`: one object for the client's life (ADR API-4).
     */
    readonly elements: Required<ElementsSurface>;
    /**
     * The contract's optional interaction surface, always present here: one
     * object for the client's life. The contract's `interaction` is what the
     * glossary calls a gesture, a drag or placement with the pointer; a pan
     * and an armed tool are none (ADR API-4).
     */
    readonly interaction: InteractionSurface;
    /** The contract's optional content bounds, always present here (ADR API-4). */
    contentBounds(): ElementBounds | undefined;
    /**
     * Whether the user may not change the domain story (ADR EDT-11). Never
     * throws; once the client is destroyed it keeps its last value.
     */
    isReadOnly(): boolean;
    /**
     * Locks or unlocks the domain story for the user, at once and across
     * every import, also before the client is attached (ADR EDT-11). What
     * the user can still do is to select, use the lasso and the hand tool,
     * pan, zoom and copy; `importText`, replay and visual export go on.
     * Locking ends a held gesture as Escape does and closes an open label
     * editor or activity popup without committing it. Extension modules hear
     * each real change as `dst.readOnly.changed` with `{ readOnly }`. Throws
     * once the client is destroyed, and on a viewer that is to be unlocked.
     */
    setReadOnly(readOnly: boolean): void;
    /**
     * `EgonClient`'s methods for icons, the label dictionary, replay and
     * visual export, on the same editor. They throw before the client is
     * attached and once it is destroyed, the visual exports reject instead;
     * while an import runs or the story is read-only, those that change the
     * story document throw.
     */
    readonly extensions: CollaborativeExtensions;
}

/**
 * Creates a client that implements the collaborative-modeler contract of
 * `@miragon/modeler-api` on `EgonClient`'s engine. The
 * `egon-core/collaborative` entry exports it (ADR API-4).
 */
export function createCollaborativeModeler(
    options: CollaborativeClientOptions = {},
): CollaborativeClientWithExtensions {
    return createClient(options, true);
}

/**
 * Creates the contract's read-only viewer: the client of
 * `createCollaborativeModeler` with `meta.editable: false` and a story that is
 * read-only for good, so `setReadOnly(false)` throws. It has no palette and no
 * context pad in the page, and reports no content change and no gesture. It
 * takes the same options; `undoRedoKeys` means nothing to it (ADR API-4).
 */
export function createCollaborativeViewer(
    options: CollaborativeClientOptions = {},
): CollaborativeClientWithExtensions {
    return createClient(options, false);
}

function createClient(
    options: CollaborativeClientOptions,
    editable: boolean,
): CollaborativeClientWithExtensions {
    return new CollaborativeClient({
        meta: {
            notation: DOMAIN_STORY_NOTATION,
            apiVersion: MODELER_API_VERSION,
            editable,
        },
        fitOnImport: options.fitOnImport ?? true,
        freeAreaInsets: freeAreaInsets(options.freeArea),
        freeAreaCenter: freeAreaCenter(options.freeArea),
        mountEngine: (host, { readFreeArea, readOnly }) => {
            if (!isHtmlElement(host)) {
                throw new TypeError(
                    "The collaborative client mounts into an HTML element",
                );
            }
            return new DiagramJsCollaborativeEngine(host, {
                additionalModules: [
                    ...(options.additionalModules ?? []),
                    ...(editable ? [] : [withoutEditingChromeModule]),
                ],
                undoRedoKeys: options.undoRedoKeys ?? true,
                readFreeArea,
                readOnly,
            });
        },
        reportError: reportPostCommitError,
        // The contract's destroy rule counts an error on the window after a
        // destroy from a listener as escaping from the user's input.
        reportTeardownError: reportToConsoleOnly,
        afterUserAction: new NextTaskScheduler().schedule,
    });
}

/**
 * Only the `insets` form names a rectangle to fit into; a `center` alone
 * leaves the fit as it is without the option, as the contract allows.
 */
function freeAreaInsets(
    freeArea: FreeArea | undefined,
): (() => FreeAreaInsets) | undefined {
    if (typeof freeArea?.insets !== "function") {
        return undefined;
    }
    // Called on the host's object, so an `insets` method keeps its `this`.
    const area = freeArea as { insets: () => FreeAreaInsets };
    return () => area.insets();
}

/** The `center` form, or an untyped host's `center` beside its insets. */
function freeAreaCenter(
    freeArea: FreeArea | undefined,
): (() => DiagramPoint | undefined) | undefined {
    if (typeof freeArea?.center !== "function") {
        return undefined;
    }
    const area = freeArea as { center: () => DiagramPoint | undefined };
    return () => area.center();
}

const XHTML_NAMESPACE = "http://www.w3.org/1999/xhtml";

/** By namespace, since every window has its own `HTMLElement` constructor. */
function isHtmlElement(host: Element): host is HTMLElement {
    return host.namespaceURI === XHTML_NAMESPACE;
}
