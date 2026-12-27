import type { CollaborativeEnginePort } from "../domain/ports/CollaborativeEnginePort";
import { Viewport } from "../domain/model/Viewport";
import {
    FreeAreaInsets,
    readFreeAreaCenter,
    type ContentBoundsData,
    type HostFreeArea,
} from "../domain/model/FreeArea";
import { ClientLifecycle } from "../domain/model/ClientLifecycle";
import { ImportQueue } from "../domain/model/ImportQueue";
import { HostListeners } from "./HostListeners";
import {
    CollaborativeElements,
    type CollaborativeElementsSurface,
} from "./CollaborativeElements";
import {
    CollaborativeGestureWatch,
    type CollaborativeGestureSurface,
} from "./CollaborativeGestureWatch";
import {
    collaborativeExtensions,
    type CollaborativeExtensions,
} from "./CollaborativeExtensions";
import {
    formatStoryDocumentText,
    parseStoryDocumentText,
} from "../../story/domain/storyDocumentText";
import { importWarnings } from "../../story/domain/importWarnings";

/**
 * Shaped like the collaborative-modeler contract's `ModelerMeta`; this layer
 * imports no package (architecture rule D), so the infrastructure factory
 * checks that the shapes match.
 */
export interface CollaborativeClientMeta {
    readonly notation: string;
    readonly apiVersion: string;
    readonly editable: boolean;
}

/** Shaped like the contract's `ImportResult`. */
export interface CollaborativeImportResult {
    warnings: string[];
}

export interface CollaborativeClientSetup {
    readonly meta: CollaborativeClientMeta;
    /** `false` hands the view after an import to the host. */
    readonly fitOnImport: boolean;
    /**
     * What the host's chrome covers along the container's edges, read each
     * time a fit of the view after an import runs, which in a container
     * without a size is once it has one, and each time an element is placed
     * without a pointer; absent, the whole container counts as free.
     */
    readonly freeAreaInsets?: () => unknown;
    /**
     * The centre of the area the host's chrome leaves free, in diagram
     * coordinates, read each time an element is placed without a pointer. A
     * fit does not use it, because it names no rectangle.
     */
    readonly freeAreaCenter?: () => unknown;
    readonly mountEngine: (
        host: Element,
        options: EngineMountOptions,
    ) => CollaborativeEnginePort;
    /**
     * Where an error goes that no host call on the stack can take: a failing
     * host listener, so the next listener still runs, and a free area that
     * throws, since the import has committed or the user is placing an
     * element.
     */
    readonly reportError: (error: unknown) => void;
    /**
     * Where an error of a teardown goes that waited for the user action: no
     * host call is on the stack to throw to, and the contract lets nothing
     * escape from the user's input once a listener has destroyed the client.
     */
    readonly reportTeardownError: (error: unknown) => void;
    /**
     * Runs `run` once the running user action has finished, every listener
     * of the same input dispatch included: in a later task, in call order.
     */
    readonly afterUserAction: (run: () => void) => void;
}

export interface EngineMountOptions {
    /**
     * Asks the host where an element placed without a pointer goes; it never
     * throws.
     */
    readonly readFreeArea: () => HostFreeArea;
    /** Whether the story is read-only when the canvas is mounted. */
    readonly readOnly: boolean;
}

interface ImportRequest {
    readonly text: string;
    readonly resolve: (result: CollaborativeImportResult) => void;
    readonly reject: (error: unknown) => void;
}

/**
 * A client that passes the story document as text, the second facade over
 * `EgonClient`'s engine (ADR API-4). It is shaped like the contract's
 * `CollaborativeModeler`; `createCollaborativeModeler` builds it.
 */
export class CollaborativeClient {
    readonly meta: CollaborativeClientMeta;
    /**
     * Reach the engine at each call: they throw before the client is
     * attached and once it is destroyed, and act at once on the story the
     * client shows, also while an import waits. While an import runs, and
     * while the story is read-only, one that changes the story document
     * throws (ADR API-4).
     */
    readonly extensions: CollaborativeExtensions = collaborativeExtensions({
        ports: () => this.requireEngine("using its extensions").extensionPorts,
        portsToChangeTheStory: () =>
            this.requireEngineToChangeTheStory().extensionPorts,
    });
    /**
     * One object for the client's life, read live from the canvas: nothing
     * before the client is attached and once it is destroyed. An import
     * empties the selection and reports that once it has drawn the story,
     * also one rejected after the clear (ADR ARC-8); one the parser or the
     * rehearsal rejects reports nothing.
     */
    readonly elements: CollaborativeElementsSurface;
    /**
     * Whether the user holds a gesture on the canvas, one object for the
     * client's life. `interaction` is the contract's name for it; the
     * glossary keeps that word for an open label editor or activity popup,
     * which is no gesture. An accepted import's cancel of a held gesture
     * reaches the listeners before `importText` settles (ADR API-4).
     */
    readonly interaction: CollaborativeGestureSurface;
    private readonly canvasElements: CollaborativeElements;
    private readonly gestures: CollaborativeGestureWatch;
    private readonly fitOnImport: boolean;
    private readonly freeAreaInsets?: () => unknown;
    private readonly freeAreaCenter?: () => unknown;
    private readonly mountEngine: CollaborativeClientSetup["mountEngine"];
    private readonly reportError: CollaborativeClientSetup["reportError"];
    private readonly reportTeardownError: CollaborativeClientSetup["reportTeardownError"];
    private readonly afterUserAction: CollaborativeClientSetup["afterUserAction"];
    private readonly lifecycle = new ClientLifecycle();
    private readonly imports = new ImportQueue<ImportRequest>();
    private readonly contentListeners: HostListeners<[]>;
    private engine?: CollaborativeEnginePort;
    private readOnly = false;
    private stopFollowingStoryChanges?: () => void;

    constructor(setup: CollaborativeClientSetup) {
        this.meta = setup.meta;
        this.fitOnImport = setup.fitOnImport;
        this.freeAreaInsets = setup.freeAreaInsets;
        this.freeAreaCenter = setup.freeAreaCenter;
        this.mountEngine = setup.mountEngine;
        this.reportError = setup.reportError;
        this.reportTeardownError = setup.reportTeardownError;
        this.afterUserAction = setup.afterUserAction;
        this.contentListeners = new HostListeners(
            this.lifecycle,
            this.reportError,
        );
        this.canvasElements = new CollaborativeElements(
            this.lifecycle,
            this.reportError,
        );
        this.elements = this.canvasElements.surface;
        this.gestures = new CollaborativeGestureWatch(
            this.lifecycle,
            this.reportError,
        );
        this.interaction = this.gestures.surface;
    }

    attachTo(host: Element): void {
        this.assertNotDestroyed();
        if (this.engine) {
            throw new Error("The client is already attached to a host");
        }
        const engine = this.mountEngine(host, {
            readFreeArea: () => this.readFreeArea(),
            readOnly: this.readOnly,
        });
        this.engine = engine;
        // An extension module may have locked the client while it mounted.
        engine.setReadOnly(this.readOnly);
        this.stopFollowingStoryChanges = engine.onStoryChanged(() =>
            this.contentListeners.deliver(),
        );
        this.canvasElements.connect(engine);
        this.gestures.connect(engine);
    }

    /**
     * An import at rest runs before this returns, so a rejected text leaves
     * the story as it was (ADR DOC-2). One requested during a delivery of
     * the client's listeners, or while an earlier one waits or runs, waits
     * until the user action has finished and every import before it has
     * settled (ADR API-4).
     */
    importText(text: string): Promise<CollaborativeImportResult> {
        try {
            this.requireEngine("importing");
        } catch (error) {
            return Promise.reject(error);
        }
        return new Promise((resolve, reject) => {
            const request: ImportRequest = { text, resolve, reject };
            const turn = this.imports.request(
                request,
                this.lifecycle.delivering,
            );
            if (turn === "now") {
                this.runImport(request);
            } else {
                // One task per waiting import: each runs in a task of its
                // own, so the reactions to the Promise before it have run.
                this.afterUserAction(() => this.runNextImport());
            }
        });
    }

    exportText(): string {
        return formatStoryDocumentText(
            this.requireEngine("exporting").export(),
        );
    }

    onContentChanged(listener: () => void): () => void {
        return this.contentListeners.add(listener);
    }

    /**
     * What the canvas draws of the story, labels included, united with the
     * element boxes; `undefined` without elements, before the client is
     * attached and once it is destroyed (ADR API-4).
     */
    contentBounds(): ContentBoundsData | undefined {
        return this.canvasElements.contentBounds();
    }

    /** `undefined` until the client is attached, and after it is destroyed. */
    getViewState(): unknown {
        return this.lifecycle.closed ? undefined : this.engine?.getViewport();
    }

    setViewState(state: unknown): void {
        const viewport = Viewport.fromViewState(state);
        this.requireEngine("setting the view state").setViewport(
            viewport.toPlainObject(),
        );
    }

    /** Never throws; once the client is destroyed it keeps its last value. */
    isReadOnly(): boolean {
        return this.readOnly;
    }

    /**
     * Holds at once and across every import, also before the client is
     * attached (ADR EDT-11). A method of the client: the end of a gesture it
     * cancels reaches the host's listeners, and a destroy from one of them
     * leaves the canvas until it has returned (ADR API-4).
     */
    setReadOnly(readOnly: boolean): void {
        this.assertNotDestroyed();
        this.readOnly = readOnly;
        this.lifecycle.startMethod();
        try {
            this.engine?.setReadOnly(readOnly);
        } finally {
            this.lifecycle.endMethod();
        }
    }

    /**
     * Closes at once: no listener is called afterwards, and every waiting
     * import rejects. A destroy from a listener or from inside a method
     * leaves the canvas until the next task, because diagram-js and the
     * method go on with it once the host's code has returned (ADR API-4).
     */
    destroy(): void {
        const teardown = this.lifecycle.close();
        if (teardown === "none") {
            return;
        }
        this.contentListeners.clear();
        this.canvasElements.disconnect();
        this.gestures.disconnect();
        this.rejectRefusedImports(this.imports.close());
        if (teardown === "now") {
            this.tearDown();
        } else {
            this.afterUserAction(() => this.tearDownAfterUserAction());
        }
    }

    private tearDown(reportCleanupError?: (error: unknown) => void): void {
        this.stopFollowingStoryChanges?.();
        this.engine?.destroy(reportCleanupError);
    }

    /** No host call is on the stack to throw to. */
    private tearDownAfterUserAction(): void {
        try {
            this.tearDown(this.reportTeardownError);
        } catch (error) {
            this.reportTeardownError(error);
        }
    }

    private runNextImport(): void {
        const request = this.imports.takeNext();
        if (request) {
            this.runImport(request);
        }
    }

    /** The text is parsed only now, so imports settle in call order. */
    private runImport(request: ImportRequest): void {
        this.lifecycle.startMethod();
        try {
            const engine = this.requireEngine("importing");
            request.resolve(
                engine.runImport(() => this.importAndFit(engine, request.text)),
            );
        } catch (error) {
            request.reject(error);
        } finally {
            this.lifecycle.endMethod();
            this.rejectRefusedImports(this.imports.finished());
        }
    }

    private rejectRefusedImports(refused: readonly ImportRequest[]): void {
        for (const request of refused) {
            request.reject(
                new Error("The client was destroyed before the import ran"),
            );
        }
    }

    private importAndFit(
        engine: CollaborativeEnginePort,
        text: string,
    ): CollaborativeImportResult {
        // By an extension module that heard the import start.
        this.assertNotDestroyedDuringTheImport();
        const parsedDocument = parseStoryDocumentText(text);
        const imported = engine.import(parsedDocument);
        // The client is gone, so the import rejects although it has drawn
        // (outside contract law L7), and nothing fits a canvas about to go.
        this.assertNotDestroyedDuringTheImport();
        if (this.fitOnImport) {
            engine.fitViewport(
                this.freeAreaInsets && (() => this.readFreeAreaInsets()),
            );
        }
        return {
            warnings: importWarnings(
                imported.importedVersion,
                imported.removedConnectionIds,
            ),
        };
    }

    private assertNotDestroyedDuringTheImport(): void {
        if (this.lifecycle.closed) {
            throw new Error("The client was destroyed during the import");
        }
    }

    private readFreeArea(): HostFreeArea {
        return {
            center: this.askHost(this.freeAreaCenter, readFreeAreaCenter),
            insets: this.readFreeAreaInsets(),
        };
    }

    private readFreeAreaInsets(): FreeAreaInsets | undefined {
        return this.askHost(this.freeAreaInsets, (insets) =>
            FreeAreaInsets.read(insets),
        );
    }

    /**
     * The import has committed before any fit runs, so a host whose insets
     * throw gets the fit without them instead of a rejection that would
     * claim nothing was imported (contract law L7), and a user who places an
     * element gets it in the canvas's centre. A fit that waited for a size
     * and a placement run outside every method of the client, so asking the
     * host counts as a delivery: a destroy or an import the host requests
     * there leaves the canvas and its story to what goes on.
     */
    private askHost<Answer>(
        ask: (() => unknown) | undefined,
        read: (answer: unknown) => Answer | undefined,
    ): Answer | undefined {
        if (!ask || !this.lifecycle.startDelivery()) {
            return undefined;
        }
        try {
            return read(ask());
        } catch (error) {
            this.reportError(error);
            return undefined;
        } finally {
            this.lifecycle.endDelivery();
        }
    }

    private requireEngine(action: string): CollaborativeEnginePort {
        this.assertNotDestroyed();
        if (!this.engine) {
            throw new Error(`Attach the client to a host before ${action}`);
        }
        return this.engine;
    }

    /**
     * The import's own changes are no content change (contract law L1), so
     * one made beside it, from host code the import calls, would never reach
     * the host. While the story is read-only, only an import changes it.
     */
    private requireEngineToChangeTheStory(): CollaborativeEnginePort {
        const engine = this.requireEngine("using its extensions");
        if (this.imports.running) {
            throw new Error(
                "The story cannot change through the extensions while an import runs",
            );
        }
        if (this.readOnly) {
            throw new Error(
                "The story cannot change through the extensions while it is read-only",
            );
        }
        return engine;
    }

    private assertNotDestroyed(): void {
        if (this.lifecycle.closed) {
            throw new Error("The client has been destroyed");
        }
    }
}
