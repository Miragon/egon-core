import { describe, expect, it } from "vitest";

import { aRefusal } from "../../../__tests__/helpers/aRefusal";
import {
    CollaborativeClient,
    type EngineMountOptions,
} from "../CollaborativeClient";
import { ImportReports } from "../ImportReports";
import type { CollaborativeEnginePort } from "../../domain/ports/CollaborativeEnginePort";
import type { DomainStoryDocument } from "../../../story/domain/DomainStoryDocument";
import type { ViewportData } from "../../domain/model/Viewport";
import type {
    ContentBoundsData,
    FreeAreaInsets,
    HostFreeArea,
} from "../../domain/model/FreeArea";
import type { CanvasItemSnapshot } from "../../../story/domain/listedElement";
import { aStory } from "../../../__tests__/builders/aStory";
import { FakeIconPort } from "../../../__tests__/fakes/FakeIconPort";
import { FakeModelerPort } from "../../../__tests__/fakes/FakeModelerPort";
import type { CollaborativeExtensions } from "../CollaborativeExtensions";

/**
 * Unit tier: the client is service code behind `CollaborativeEnginePort`, so
 * an in-memory engine replaces the canvas (ADR TST-5). The canvas itself is
 * covered by the conformance kit in the browser tier.
 */

const META = {
    notation: "domain-story",
    apiVersion: "2.0.0",
    editable: true,
} as const;

const FITTED_VIEWPORT: ViewportData = {
    x: -10,
    y: -10,
    width: 400,
    height: 300,
};
const INITIAL_VIEWPORT: ViewportData = { x: 0, y: 0, width: 800, height: 600 };

function storyDocument(title: string): DomainStoryDocument {
    return aStory().titled(title).toDocument({});
}

function storyText(title: string): string {
    return JSON.stringify(storyDocument(title));
}

/**
 * Holds one story; an import replaces it whole, and what is reported while
 * it runs is decided by the rule the real engine reports through.
 */
class InMemoryEngine implements CollaborativeEnginePort {
    readonly host: Element;
    readonly readFreeArea: () => HostFreeArea;
    /** Whether the user may not change the story, in every session. */
    readOnly: boolean;
    /** Ends what the user holds or has open, where host code may run. */
    duringLock?: () => void;
    story: DomainStoryDocument = storyDocument("");
    viewport: ViewportData = { ...INITIAL_VIEWPORT };
    destroyCount = 0;
    removedConnectionIds: string[] = [];
    importedVersion = "4.0.0";
    rejectNextImport = false;
    changeDuringImport = false;
    /**
     * Host code that runs while the engine imports, after it has drawn the
     * story, as a listener of a delivery inside the import does.
     */
    duringImport?: () => void;
    /** How many imports the engine was told to run. */
    importStarts = 0;
    /** An extension module that hears the import start. */
    duringImportStart?: () => void;
    destroyFailure?: Error;
    /**
     * An error the teardown catches itself, as the real engine does with a
     * failing `diagram.destroy` listener, and hands to the given reporter.
     */
    cleanupFailure?: Error;
    /** What the teardown reported where no reporter was given to it. */
    readonly cleanupErrorsOfItsOwn: unknown[] = [];
    /** The free-area insets of every fit, `undefined` for a fit without. */
    readonly fits: (FreeAreaInsets | undefined)[] = [];
    /** Holds each fit back, as a canvas without a size does, until `runWaitingFit()`. */
    fitsWait = false;
    private waitingFit?: () => void;
    private readonly storyListeners = new Set<() => void>();
    private readonly reports = new ImportReports();
    items: CanvasItemSnapshot[] = [];
    drawnBox: ContentBoundsData | undefined;
    /** Host code that runs while a reveal scrolls, after it has selected. */
    duringRevealScroll?: () => void;
    private selectedIds: string[] = [];
    private readonly selectionListeners = new Set<() => void>();
    private gestureRunning = false;
    private readonly gestureListeners = new Set<(running: boolean) => void>();
    readonly iconPort = new FakeIconPort();
    readonly modelerPort = new FakeModelerPort();
    readonly extensionPorts = {
        icons: this.iconPort,
        labels: this.modelerPort,
        replay: this.modelerPort,
        visualExport: this.modelerPort,
    };

    constructor(host: Element, { readFreeArea, readOnly }: EngineMountOptions) {
        this.host = host;
        this.readFreeArea = readFreeArea;
        this.readOnly = readOnly;
        this.reports.onStoryChanged(() =>
            [...this.storyListeners].forEach((listener) => listener()),
        );
    }

    runImport<Result>(importStory: () => Result): Result {
        this.importStarts += 1;
        this.duringImportStart?.();
        return importStory();
    }

    import(document: unknown) {
        return this.reports.during(() => this.replaceStory(document));
    }

    private replaceStory(document: unknown) {
        if (this.rejectNextImport) {
            throw new Error("rejected by the engine");
        }
        if (this.changeDuringImport) {
            this.emitStoryChanged();
        }
        this.story = document as DomainStoryDocument;
        this.duringImport?.();
        return {
            removedConnectionIds: [...this.removedConnectionIds],
            importedVersion: this.importedVersion,
        };
    }

    export(): DomainStoryDocument {
        return structuredClone(this.story);
    }

    onStoryChanged(listener: () => void): () => void {
        this.storyListeners.add(listener);
        return () => this.storyListeners.delete(listener);
    }

    getViewport(): ViewportData {
        return { ...this.viewport };
    }

    setViewport(viewport: ViewportData): void {
        this.viewport = { ...viewport };
    }

    fitViewport(readInsets?: () => FreeAreaInsets | undefined): void {
        const fit = () => {
            this.fits.push(readInsets?.());
            this.viewport = { ...FITTED_VIEWPORT };
        };
        if (this.fitsWait) {
            this.waitingFit = fit;
        } else {
            fit();
        }
    }

    runWaitingFit(): void {
        this.waitingFit?.();
        this.waitingFit = undefined;
    }

    destroy(reportCleanupError?: (error: unknown) => void): void {
        this.destroyCount += 1;
        if (this.cleanupFailure) {
            (
                reportCleanupError ??
                ((error) => this.cleanupErrorsOfItsOwn.push(error))
            )(this.cleanupFailure);
        }
        if (this.destroyFailure) throw this.destroyFailure;
    }

    canvasItemSnapshots(): CanvasItemSnapshot[] {
        return [...this.items];
    }

    canvasItemSnapshot(id: string): CanvasItemSnapshot | undefined {
        return this.items.find((item) => item.id === id);
    }

    selectedCanvasItemSnapshots(): CanvasItemSnapshot[] {
        return this.selectedIds.flatMap(
            (id) => this.canvasItemSnapshot(id) ?? [],
        );
    }

    onSelectionChanged(listener: () => void): () => void {
        this.selectionListeners.add(listener);
        return () => this.selectionListeners.delete(listener);
    }

    /** Selects, then scrolls, where host code may run again. */
    reveal(id: string): void {
        this.select(id);
        this.duringRevealScroll?.();
    }

    drawnContentBox(): ContentBoundsData | undefined {
        return this.drawnBox;
    }

    /** Selects as the canvas does, telling every selection listener. */
    select(...ids: string[]): void {
        this.selectedIds = ids;
        [...this.selectionListeners].forEach((listener) => listener());
    }

    isGestureRunning(): boolean {
        return this.gestureRunning;
    }

    onGestureChanged(listener: (running: boolean) => void): () => void {
        this.gestureListeners.add(listener);
        return () => this.gestureListeners.delete(listener);
    }

    setReadOnly(readOnly: boolean): void {
        this.readOnly = readOnly;
        this.duringLock?.();
    }

    /** A gesture starts or ends on the canvas, telling every listener. */
    reportGesture(running: boolean): void {
        this.gestureRunning = running;
        [...this.gestureListeners].forEach((listener) => listener(running));
    }

    /** A user command: the story changes, then the listeners run. */
    runCommand(title: string): void {
        this.story = storyDocument(title);
        this.emitStoryChanged();
    }

    get storyListenerCount(): number {
        return this.storyListeners.size;
    }

    private emitStoryChanged(): void {
        this.reports.storyChanged();
    }
}

/**
 * Holds the task the client schedules for after the user action, as the
 * browser holds a task until the running input handler has returned.
 */
class HeldTasks {
    private readonly waiting: (() => void)[] = [];

    readonly schedule = (run: () => void): void => {
        this.waiting.push(run);
    };

    get count(): number {
        return this.waiting.length;
    }

    /** Runs the oldest task, as the browser runs the next one. */
    runNext(): void {
        this.waiting.shift()?.();
    }

    /** The user action has ended: every task runs, each in its own turn. */
    async endUserAction(): Promise<void> {
        while (this.waiting.length > 0) {
            this.runNext();
            await settledMicrotasks();
        }
    }
}

/** Lets every pending Promise reaction run, as before the browser's next task. */
function settledMicrotasks(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, 0));
}

function titleOf(client: CollaborativeClient): string {
    return JSON.parse(client.exportText()).domainStory.title;
}

interface Setup {
    client: CollaborativeClient;
    engines: InMemoryEngine[];
    reportedErrors: unknown[];
    reportedTeardownErrors: unknown[];
    tasks: HeldTasks;
    engine(): InMemoryEngine;
}

interface SetupOptions {
    /** `false` for a viewer. */
    editable?: boolean;
    fitOnImport?: boolean;
    freeAreaInsets?: () => unknown;
    freeAreaCenter?: () => unknown;
}

function setup(options: SetupOptions = {}): Setup {
    const engines: InMemoryEngine[] = [];
    const reportedErrors: unknown[] = [];
    const reportedTeardownErrors: unknown[] = [];
    const tasks = new HeldTasks();
    const client = new CollaborativeClient({
        meta: { ...META, editable: options.editable ?? true },
        fitOnImport: options.fitOnImport ?? true,
        freeAreaInsets: options.freeAreaInsets,
        freeAreaCenter: options.freeAreaCenter,
        mountEngine: (host, mountOptions) => {
            const engine = new InMemoryEngine(host, mountOptions);
            engines.push(engine);
            return engine;
        },
        reportError: (error) => reportedErrors.push(error),
        reportTeardownError: (error) => reportedTeardownErrors.push(error),
        afterUserAction: tasks.schedule,
    });
    return {
        client,
        engines,
        reportedErrors,
        reportedTeardownErrors,
        tasks,
        engine: () => {
            const [engine] = engines;
            if (!engine) throw new Error("no engine mounted");
            return engine;
        },
    };
}

function attachedSetup(options: SetupOptions = {}): Setup {
    const result = setup(options);
    result.client.attachTo(document.createElement("div"));
    return result;
}

const MOVIEGOER: CanvasItemSnapshot = {
    id: "shape_1001",
    type: "domainStory:actorPerson",
    name: "Moviegoer",
    box: { x: 100, y: 100, width: 75, height: 75 },
};
const TICKET: CanvasItemSnapshot = {
    id: "shape_1003",
    type: "domainStory:workObjectDocument",
    name: "Ticket",
    box: { x: 300, y: 300, width: 75, height: 75 },
};

describe("CollaborativeClient", () => {
    describe("meta and mounting", () => {
        it("declares the meta it was created with", () => {
            expect(setup().client.meta).toEqual({
                notation: "domain-story",
                apiVersion: "2.0.0",
                editable: true,
            });
        });

        it("mounts the engine into the host it is attached to", () => {
            const { client, engines } = setup();
            const host = document.createElement("div");

            client.attachTo(host);

            expect(engines.map((engine) => engine.host)).toEqual([host]);
        });

        it("mounts only once", () => {
            const { client, engines } = attachedSetup();

            expect(() =>
                client.attachTo(document.createElement("div")),
            ).toThrow(new Error("The client is already attached to a host"));
            expect(engines).toHaveLength(1);
        });

        it("cannot be attached after it was destroyed", () => {
            const { client, engines } = setup();
            client.destroy();

            expect(() =>
                client.attachTo(document.createElement("div")),
            ).toThrow(new Error("The client has been destroyed"));
            expect(engines).toHaveLength(0);
        });
    });

    describe("import and export", () => {
        it("rejects an import before the client is attached", async () => {
            await expect(
                setup().client.importText(storyText("A")),
            ).rejects.toThrow(
                new Error("Attach the client to a host before importing"),
            );
        });

        it("imports the story document of the text and exports its canonical text", async () => {
            const { client } = attachedSetup();

            await client.importText(storyText("Imported"));

            // The builder lists the domain story's fields in another order.
            expect(client.exportText()).toBe(
                [
                    "{",
                    '  "iconSet": {',
                    '    "name": "",',
                    '    "actors": {},',
                    '    "workObjects": {}',
                    "  },",
                    '  "domainStory": {',
                    '    "businessObjects": [],',
                    '    "title": "Imported",',
                    '    "description": "",',
                    '    "version": "4.0.0"',
                    "  }",
                    "}",
                    "",
                ].join("\n"),
            );
        });

        it("rejects text that is no JSON and leaves the story untouched", async () => {
            const { client } = attachedSetup();
            await client.importText(storyText("Kept"));

            await expect(client.importText('{"domainStory":')).rejects.toThrow(
                aRefusal("The text is not a story document: it is not JSON"),
            );
            expect(JSON.parse(client.exportText()).domainStory.title).toBe(
                "Kept",
            );
        });

        it("rejects what the engine rejects", async () => {
            const { client, engine } = attachedSetup();
            engine().rejectNextImport = true;

            await expect(client.importText(storyText("A"))).rejects.toThrow(
                new Error("rejected by the engine"),
            );
        });

        it("cannot export before it is attached", () => {
            expect(() => setup().client.exportText()).toThrow(
                new Error("Attach the client to a host before exporting"),
            );
        });

        it("resolves with the migration and repair warnings of the version and repairs the engine reports", async () => {
            const { client, engine } = attachedSetup();
            engine().removedConnectionIds = ["connection_1"];
            engine().importedVersion = "2.2.0";

            await expect(client.importText(storyText("A"))).resolves.toEqual({
                warnings: [
                    "Migrated the story document from EGN 2.2.0 to EGN 4.0.0.",
                    "Dropped the connection connection_1: its source or target is not in the story document.",
                ],
            });
        });

        it("resolves without warnings for an EGN 4.0.0 story document", async () => {
            const { client } = attachedSetup();

            await expect(client.importText(storyText("A"))).resolves.toEqual({
                warnings: [],
            });
        });
    });

    describe("the view after an import", () => {
        it("fits the view to the imported story", async () => {
            const { client } = attachedSetup();

            await client.importText(storyText("A"));

            expect(client.getViewState()).toEqual(FITTED_VIEWPORT);
        });

        it("leaves the view to the host when it fits on its own", async () => {
            const { client } = attachedSetup({ fitOnImport: false });

            await client.importText(storyText("A"));

            expect(client.getViewState()).toEqual(INITIAL_VIEWPORT);
        });

        it("keeps the view of a rejected import", async () => {
            const { client, engine } = attachedSetup();
            engine().rejectNextImport = true;

            await client.importText(storyText("A")).catch(() => undefined);

            expect(client.getViewState()).toEqual(INITIAL_VIEWPORT);
        });

        it("fits without a free area when the host passes no insets", async () => {
            const { client, engine } = attachedSetup();

            await client.importText(storyText("A"));

            expect(engine().fits).toEqual([undefined]);
        });

        it("fits into the free area the host's insets leave, read when each fit runs", async () => {
            let insets = { top: 10, right: 20, bottom: 30, left: 40 };
            const { client, engine } = attachedSetup({
                freeAreaInsets: () => insets,
            });

            await client.importText(storyText("A"));
            insets = { top: 0, right: 300, bottom: 0, left: 0 };
            await client.importText(storyText("B"));

            expect(engine().fits).toEqual([
                { top: 10, right: 20, bottom: 30, left: 40 },
                { top: 0, right: 300, bottom: 0, left: 0 },
            ]);
        });

        it("reads the insets when a fit that waits for a size runs, not when the import commits", async () => {
            let insets = { top: 10, right: 0, bottom: 0, left: 0 };
            const { client, engine } = attachedSetup({
                freeAreaInsets: () => insets,
            });
            engine().fitsWait = true;

            await client.importText(storyText("A"));
            insets = { top: 0, right: 0, bottom: 0, left: 40 };
            engine().runWaitingFit();

            expect(engine().fits).toEqual([
                { top: 0, right: 0, bottom: 0, left: 40 },
            ]);
        });

        it("reports the error of insets that throw when a waiting fit runs", async () => {
            const failure = new Error("the host's chrome is gone");
            const { client, engine, reportedErrors } = attachedSetup({
                freeAreaInsets: () => {
                    throw failure;
                },
            });
            engine().fitsWait = true;
            await client.importText(storyText("A"));
            expect(reportedErrors).toEqual([]);

            engine().runWaitingFit();

            expect(engine().fits).toEqual([undefined]);
            expect(reportedErrors).toEqual([failure]);
        });

        it("counts an inset that is negative or not a number as none", async () => {
            const { client, engine } = attachedSetup({
                freeAreaInsets: () => ({
                    top: -5,
                    right: Number.NaN,
                    bottom: 30,
                    left: 40,
                }),
            });

            await client.importText(storyText("A"));

            expect(engine().fits).toEqual([
                { top: 0, right: 0, bottom: 30, left: 40 },
            ]);
        });

        it("reads no insets when the host fits on its own", async () => {
            let reads = 0;
            const { client, engine } = attachedSetup({
                fitOnImport: false,
                freeAreaInsets: () => {
                    reads += 1;
                    return { top: 10, right: 0, bottom: 0, left: 0 };
                },
            });

            await client.importText(storyText("A"));

            expect(reads).toBe(0);
            expect(engine().fits).toEqual([]);
        });

        it("fits without a free area and reports the error when reading the insets throws", async () => {
            const failure = new Error("the host's chrome is gone");
            const { client, engine, reportedErrors } = attachedSetup({
                freeAreaInsets: () => {
                    throw failure;
                },
            });

            await expect(client.importText(storyText("A"))).resolves.toEqual({
                warnings: [],
            });

            expect(engine().fits).toEqual([undefined]);
            expect(reportedErrors).toEqual([failure]);
            expect(JSON.parse(client.exportText()).domainStory.title).toBe("A");
        });
    });

    describe("the free area an element placed without a pointer goes to", () => {
        it("is nothing the host named, when it passes neither form", () => {
            const { engine } = attachedSetup();

            expect(engine().readFreeArea()).toEqual({});
        });

        it("is the centre the host gives, read each time", () => {
            let center: unknown = { x: 10, y: 20 };
            const { engine } = attachedSetup({ freeAreaCenter: () => center });

            expect(engine().readFreeArea()).toEqual({
                center: { x: 10, y: 20 },
            });
            center = { x: 30, y: 40 };
            expect(engine().readFreeArea()).toEqual({
                center: { x: 30, y: 40 },
            });
        });

        it("is the insets the host gives, read as the fit reads them", () => {
            const { engine } = attachedSetup({
                freeAreaInsets: () => ({ top: -5, right: 1, bottom: 2 }),
            });

            expect(engine().readFreeArea()).toEqual({
                insets: { top: 0, right: 1, bottom: 2, left: 0 },
            });
        });

        it.each([
            ["undefined, as while there is none", undefined],
            ["no point", { x: Number.NaN, y: 1 }],
        ])("has no centre when the host's is %s", (_case, center) => {
            const { engine, reportedErrors } = attachedSetup({
                freeAreaCenter: () => center,
            });

            expect(engine().readFreeArea()).toEqual({});
            expect(reportedErrors).toEqual([]);
        });

        it("has no centre when the host's throws, and reports the error", () => {
            const failure = new Error("the host's chrome is gone");
            const { engine, reportedErrors } = attachedSetup({
                freeAreaCenter: () => {
                    throw failure;
                },
            });

            expect(engine().readFreeArea()).toEqual({});
            expect(reportedErrors).toEqual([failure]);
        });

        it("a host's centre leaves the fit after an import as it is without one", async () => {
            const { client, engine } = attachedSetup({
                freeAreaCenter: () => ({ x: 10, y: 20 }),
            });

            await client.importText(storyText("A"));

            expect(engine().fits).toEqual([undefined]);
        });

        it("leaves the canvas to the placement when the host destroys the client from its centre", () => {
            const { client, engine, tasks } = attachedSetup({
                freeAreaCenter: () => {
                    client.destroy();
                    return { x: 10, y: 20 };
                },
            });

            expect(engine().readFreeArea()).toEqual({
                center: { x: 10, y: 20 },
            });
            expect(engine().destroyCount).toBe(0);

            tasks.runNext();

            expect(engine().destroyCount).toBe(1);
        });

        it("asks nothing more once the host has destroyed the client from its centre", () => {
            let insetsRead = 0;
            const { client, engine } = attachedSetup({
                freeAreaCenter: () => client.destroy(),
                freeAreaInsets: () => {
                    insetsRead += 1;
                    return {};
                },
            });

            engine().readFreeArea();

            expect(insetsRead).toBe(0);
        });

        it.each(["freeAreaCenter", "freeAreaInsets"] as const)(
            "leaves the story to the placement when the host imports from its %s, and imports once the user action ends",
            async (form) => {
                let importing: Promise<unknown> | undefined;
                const { client, engine, tasks } = attachedSetup({
                    [form]: () => {
                        importing ??= client.importText(storyText("Imported"));
                        return undefined;
                    },
                });

                engine().readFreeArea();
                engine().runCommand("Placed");

                expect(titleOf(client)).toBe("Placed");

                await tasks.endUserAction();

                await expect(importing).resolves.toEqual({ warnings: [] });
                expect(titleOf(client)).toBe("Imported");
            },
        );
    });

    describe("view state", () => {
        it("has no view state before it is attached", () => {
            expect(setup().client.getViewState()).toBeUndefined();
        });

        it("reads the viewport of the engine", () => {
            expect(attachedSetup().client.getViewState()).toEqual(
                INITIAL_VIEWPORT,
            );
        });

        it("sets the viewport from a view state, without its extra fields", () => {
            const { client, engine } = attachedSetup();

            client.setViewState({ x: 1, y: 2, width: 3, height: 4, scale: 9 });

            expect(engine().viewport).toEqual({
                x: 1,
                y: 2,
                width: 3,
                height: 4,
            });
        });

        it("rejects a view state it cannot read and keeps the viewport", () => {
            const { client, engine } = attachedSetup();

            expect(() => client.setViewState({ x: 1 })).toThrow(TypeError);
            expect(engine().viewport).toEqual(INITIAL_VIEWPORT);
        });

        it("cannot set a view state before it is attached", () => {
            expect(() => setup().client.setViewState(INITIAL_VIEWPORT)).toThrow(
                new Error(
                    "Attach the client to a host before setting the view state",
                ),
            );
        });

        it("fires no content change for a view change", () => {
            const { client } = attachedSetup();
            let calls = 0;
            client.onContentChanged(() => (calls += 1));

            client.setViewState({ x: 5, y: 5, width: 50, height: 50 });

            expect(calls).toBe(0);
        });
    });

    describe("content changes", () => {
        it("delivers a story change synchronously, with the export already changed", () => {
            const { client, engine } = attachedSetup();
            const exportsAtDelivery: string[] = [];
            client.onContentChanged(() =>
                exportsAtDelivery.push(
                    JSON.parse(client.exportText()).domainStory.title,
                ),
            );

            engine().runCommand("Changed");

            expect(exportsAtDelivery).toEqual(["Changed"]);
        });

        it("delivers to listeners subscribed before the client was attached", () => {
            const { client, engine } = setup();
            let calls = 0;
            client.onContentChanged(() => (calls += 1));
            client.attachTo(document.createElement("div"));

            engine().runCommand("Changed");

            expect(calls).toBe(1);
        });

        it("stops delivering once unsubscribed", () => {
            const { client, engine } = attachedSetup();
            let calls = 0;
            const unsubscribe = client.onContentChanged(() => (calls += 1));

            unsubscribe();
            engine().runCommand("Changed");

            expect(calls).toBe(0);
        });

        it("delivers nothing while an import runs", async () => {
            const { client, engine } = attachedSetup();
            let calls = 0;
            client.onContentChanged(() => (calls += 1));
            engine().changeDuringImport = true;

            await client.importText(storyText("A"));

            expect(calls).toBe(0);
        });

        it("delivers again after a rejected import", async () => {
            const { client, engine } = attachedSetup();
            let calls = 0;
            client.onContentChanged(() => (calls += 1));
            engine().rejectNextImport = true;
            await client.importText(storyText("A")).catch(() => undefined);

            engine().runCommand("Changed");

            expect(calls).toBe(1);
        });

        it("skips a listener that an earlier listener of the same delivery unsubscribed", () => {
            const { client, engine } = attachedSetup();
            const called: string[] = [];
            let unsubscribeSecond = (): void => undefined;
            client.onContentChanged(() => {
                called.push("first");
                unsubscribeSecond();
            });
            unsubscribeSecond = client.onContentChanged(() =>
                called.push("second"),
            );

            engine().runCommand("Changed");

            expect(called).toEqual(["first"]);
        });

        it("reports a failing listener and still calls the next one", () => {
            const { client, engine, reportedErrors } = attachedSetup();
            const failure = new Error("host listener failed");
            const called: string[] = [];
            client.onContentChanged(() => {
                throw failure;
            });
            client.onContentChanged(() => called.push("second"));

            engine().runCommand("Changed");

            expect(reportedErrors).toEqual([failure]);
            expect(called).toEqual(["second"]);
        });

        it("calls a listener subscribed twice once per change", () => {
            const { client, engine } = attachedSetup();
            let calls = 0;
            const listener = (): void => {
                calls += 1;
            };
            client.onContentChanged(listener);
            client.onContentChanged(listener);

            engine().runCommand("Changed");

            expect(calls).toBe(1);
        });
    });

    describe("the import queue", () => {
        it("applies an import at rest within the call", () => {
            const { client, tasks } = attachedSetup();

            void client.importText(storyText("At rest"));

            expect(titleOf(client)).toBe("At rest");
            expect(tasks.count).toBe(0);
        });

        it("leaves the story untouched by an import requested inside a content delivery until the user action ends, then resolves with it applied", async () => {
            const { client, engine, tasks } = attachedSetup();
            let importing: Promise<unknown> | undefined;
            const titlesInTheListener: string[] = [];
            client.onContentChanged(() => {
                importing ??= client.importText(storyText("Imported"));
                titlesInTheListener.push(titleOf(client));
            });
            let settled = false;

            engine().runCommand("Changed");
            void importing?.then(() => (settled = true));
            await settledMicrotasks();

            expect(titlesInTheListener).toEqual(["Changed"]);
            expect(titleOf(client)).toBe("Changed");
            expect(settled).toBe(false);

            await tasks.endUserAction();

            await expect(importing).resolves.toEqual({ warnings: [] });
            expect(titleOf(client)).toBe("Imported");
            expect(client.getViewState()).toEqual(FITTED_VIEWPORT);
        });

        it("keeps the call order, also of an import requested once the user action has returned while an earlier one waits", async () => {
            const { client, engine, tasks } = attachedSetup();
            const settledInOrder: string[] = [];
            let first: Promise<unknown> | undefined;
            client.onContentChanged(() => {
                first ??= client
                    .importText(storyText("Before"))
                    .then(() =>
                        settledInOrder.push("the document from before"),
                    );
            });

            engine().runCommand("Changed");
            const second = client
                .importText(storyText("Echo"))
                .then(() => settledInOrder.push("the echo"));

            expect(titleOf(client)).toBe("Changed");

            await tasks.endUserAction();
            await Promise.all([first, second]);

            expect(settledInOrder).toEqual([
                "the document from before",
                "the echo",
            ]);
            expect(titleOf(client)).toBe("Echo");
        });

        it("starts the next import only once the Promise of the one before has settled", async () => {
            const { client, engine, tasks } = attachedSetup();
            const titlesWhenSettled: string[] = [];
            client.onContentChanged(() => {
                void client
                    .importText(storyText("First"))
                    .then(() => titlesWhenSettled.push(titleOf(client)));
                void client
                    .importText(storyText("Second"))
                    .then(() => titlesWhenSettled.push(titleOf(client)));
            });
            engine().runCommand("Changed");

            await tasks.endUserAction();

            expect(titlesWhenSettled).toEqual(["First", "Second"]);
        });

        it("settles a text that is no story document in its turn, and the next import runs", async () => {
            const { client, engine, tasks } = attachedSetup();
            const settledInOrder: string[] = [];
            client.onContentChanged(() => {
                void client
                    .importText(storyText("Before"))
                    .then(() => settledInOrder.push("Before"));
                client
                    .importText('{"domainStory":')
                    .catch((error: Error) =>
                        settledInOrder.push(error.message),
                    );
                void client
                    .importText(storyText("After"))
                    .then(() => settledInOrder.push("After"));
            });
            engine().runCommand("Changed");

            await tasks.endUserAction();

            expect(settledInOrder).toEqual([
                "Before",
                "The text is not a story document: it is not JSON",
                "After",
            ]);
            expect(titleOf(client)).toBe("After");
        });

        it("settles what the engine rejects in its turn, and the next import runs", async () => {
            const { client, engine, tasks } = attachedSetup();
            const settledInOrder: string[] = [];
            client.onContentChanged(() => {
                client
                    .importText(storyText("Rejected"))
                    .catch((error: Error) =>
                        settledInOrder.push(error.message),
                    );
                void client
                    .importText(storyText("After"))
                    .then(() => settledInOrder.push("After"));
            });
            engine().runCommand("Changed");
            engine().rejectNextImport = true;

            tasks.runNext();
            engine().rejectNextImport = false;
            await tasks.endUserAction();

            expect(settledInOrder).toEqual(["rejected by the engine", "After"]);
            expect(titleOf(client)).toBe("After");
        });

        it("lets an import requested while an import at rest runs wait for its turn", async () => {
            let nested: Promise<unknown> | undefined;
            const { client, tasks } = attachedSetup({
                freeAreaInsets: () => {
                    nested ??= client.importText(storyText("Nested"));
                    return { top: 0, right: 0, bottom: 0, left: 0 };
                },
            });

            await client.importText(storyText("At rest"));

            expect(titleOf(client)).toBe("At rest");

            await tasks.endUserAction();

            await expect(nested).resolves.toEqual({ warnings: [] });
            expect(titleOf(client)).toBe("Nested");
        });

        it("delivers no content change while a waiting import runs", async () => {
            const { client, engine, tasks } = attachedSetup();
            let calls = 0;
            client.onContentChanged(() => {
                calls += 1;
                if (calls === 1) void client.importText(storyText("A"));
            });
            engine().runCommand("Changed");
            engine().changeDuringImport = true;

            await tasks.endUserAction();

            expect(titleOf(client)).toBe("A");
            expect(calls).toBe(1);
        });
    });

    describe("destroy", () => {
        it("destroys the engine and unsubscribes from it", () => {
            const { client, engine } = attachedSetup();

            client.destroy();

            expect(engine().destroyCount).toBe(1);
            expect(engine().storyListenerCount).toBe(0);
        });

        it("is safe to call twice", () => {
            const { client, engine } = attachedSetup();

            client.destroy();
            client.destroy();

            expect(engine().destroyCount).toBe(1);
        });

        it("is safe before the client was attached", () => {
            expect(() => setup().client.destroy()).not.toThrow();
        });

        it("calls no listener after a listener destroyed the client", () => {
            const { client, engine } = attachedSetup();
            const called: string[] = [];
            client.onContentChanged(() => {
                called.push("first");
                client.destroy();
            });
            client.onContentChanged(() => called.push("second"));

            engine().runCommand("Changed");

            expect(called).toEqual(["first"]);
        });

        it("rejects an import after it was destroyed", async () => {
            const { client } = attachedSetup();
            client.destroy();

            await expect(client.importText(storyText("A"))).rejects.toThrow(
                new Error("The client has been destroyed"),
            );
        });

        it("rejects every waiting import in call order, and imports nothing afterwards", async () => {
            const { client, engine, tasks } = attachedSetup();
            const settledInOrder: string[] = [];
            client.onContentChanged(() => {
                client
                    .importText(storyText("First"))
                    .catch((error: Error) =>
                        settledInOrder.push(`first: ${error.message}`),
                    );
                client
                    .importText(storyText("Second"))
                    .catch((error: Error) =>
                        settledInOrder.push(`second: ${error.message}`),
                    );
            });
            engine().runCommand("Changed");

            client.destroy();
            await tasks.endUserAction();

            expect(settledInOrder).toEqual([
                "first: The client was destroyed before the import ran",
                "second: The client was destroyed before the import ran",
            ]);
            expect(engine().story.domainStory.title).toBe("Changed");
        });

        it("rejects the imports that wait only after the running one has settled, when its fit destroys the client", async () => {
            const settledInOrder: string[] = [];
            const { client, engine, tasks } = attachedSetup({
                freeAreaInsets: () => {
                    client.destroy();
                    return { top: 0, right: 0, bottom: 0, left: 0 };
                },
            });
            client.onContentChanged(() => {
                void client
                    .importText(storyText("First"))
                    .then(() => settledInOrder.push("first: imported"));
                client
                    .importText(storyText("Second"))
                    .catch((error: Error) =>
                        settledInOrder.push(`second: ${error.message}`),
                    );
            });
            engine().runCommand("Changed");

            await tasks.endUserAction();

            expect(settledInOrder).toEqual([
                "first: imported",
                "second: The client was destroyed before the import ran",
            ]);
            expect(engine().destroyCount).toBe(1);
        });

        it("tears the engine down only once the user action has ended, when a listener destroyed the client", () => {
            const { client, engine, tasks } = attachedSetup();
            client.onContentChanged(() => client.destroy());

            engine().runCommand("Changed");

            expect(engine().destroyCount).toBe(0);
            expect(tasks.count).toBe(1);

            tasks.runNext();

            expect(engine().destroyCount).toBe(1);
            expect(engine().storyListenerCount).toBe(0);
        });

        it("tears the engine down at once when destroyed at rest, with nothing left for later", () => {
            const { client, engine, tasks } = attachedSetup();

            client.destroy();

            expect(engine().destroyCount).toBe(1);
            expect(tasks.count).toBe(0);
        });

        it("tears down once, when a listener destroys the client twice", async () => {
            const { client, engine, tasks } = attachedSetup();
            client.onContentChanged(() => {
                client.destroy();
                client.destroy();
            });

            engine().runCommand("Changed");
            await tasks.endUserAction();

            expect(engine().destroyCount).toBe(1);
        });

        it("reports the error of a teardown that waited for the user action to the teardown reporter, instead of throwing it", () => {
            const {
                client,
                engine,
                tasks,
                reportedErrors,
                reportedTeardownErrors,
            } = attachedSetup();
            const failure = new Error("the canvas could not be removed");
            engine().destroyFailure = failure;
            client.onContentChanged(() => client.destroy());
            engine().runCommand("Changed");

            expect(() => tasks.runNext()).not.toThrow();
            expect(reportedTeardownErrors).toEqual([failure]);
            expect(reportedErrors).toEqual([]);
        });

        it("hands the teardown reporter to the engine for the errors it catches itself, when the teardown waited for the user action", () => {
            const {
                client,
                engine,
                tasks,
                reportedErrors,
                reportedTeardownErrors,
            } = attachedSetup();
            const failure = new Error("a destroy listener failed");
            engine().cleanupFailure = failure;
            client.onContentChanged(() => client.destroy());
            engine().runCommand("Changed");

            tasks.runNext();

            expect(reportedTeardownErrors).toEqual([failure]);
            expect(engine().cleanupErrorsOfItsOwn).toEqual([]);
            expect(reportedErrors).toEqual([]);
        });

        it("leaves the errors of a teardown at rest to the engine's own reporter", () => {
            const { client, engine, reportedTeardownErrors } = attachedSetup();
            const failure = new Error("a destroy listener failed");
            engine().cleanupFailure = failure;

            client.destroy();

            expect(engine().cleanupErrorsOfItsOwn).toEqual([failure]);
            expect(reportedTeardownErrors).toEqual([]);
        });

        it("rejects an import during which the client was destroyed, also once the engine has drawn it, and skips the fit", async () => {
            const { client, engine, tasks } = attachedSetup();
            engine().duringImport = () => client.destroy();

            await expect(client.importText(storyText("Drawn"))).rejects.toThrow(
                new Error("The client was destroyed during the import"),
            );

            expect(engine().story.domainStory.title).toBe("Drawn");
            expect(engine().fits).toEqual([]);
            expect(engine().destroyCount).toBe(0);

            tasks.runNext();

            expect(engine().destroyCount).toBe(1);
        });

        it("rejects an import whose start destroyed the client, before it draws anything", async () => {
            const { client, engine, tasks } = attachedSetup();
            const before = engine().story;
            engine().duringImportStart = () => client.destroy();

            await expect(client.importText(storyText("Never"))).rejects.toThrow(
                new Error("The client was destroyed during the import"),
            );

            expect(engine().story).toBe(before);
            expect(engine().fits).toEqual([]);
            expect(engine().destroyCount).toBe(0);
            tasks.runNext();
            expect(engine().destroyCount).toBe(1);
        });

        it("starts an import before it parses its text, also one that does not parse", async () => {
            const { client, engine } = attachedSetup();

            await expect(client.importText("{")).rejects.toThrow();

            expect(engine().importStarts).toBe(1);
        });

        it("rejects a waiting import during which the client was destroyed", async () => {
            const { client, engine, tasks } = attachedSetup();
            let importing: Promise<unknown> | undefined;
            client.onContentChanged(() => {
                importing ??= client.importText(storyText("Waited"));
            });
            engine().runCommand("Changed");
            engine().duringImport = () => client.destroy();
            const rejection = expect(importing).rejects.toThrow(
                new Error("The client was destroyed during the import"),
            );

            await tasks.endUserAction();

            await rejection;
            expect(engine().destroyCount).toBe(1);
        });

        it("resolves an import whose fit destroyed the client from the insets, and tears down after the fit", async () => {
            const { client, engine, tasks } = attachedSetup({
                freeAreaInsets: () => {
                    client.destroy();
                    return { top: 10, right: 0, bottom: 0, left: 0 };
                },
            });

            await expect(client.importText(storyText("A"))).resolves.toEqual({
                warnings: [],
            });

            expect(engine().fits).toEqual([
                { top: 10, right: 0, bottom: 0, left: 0 },
            ]);
            expect(engine().destroyCount).toBe(0);

            tasks.runNext();

            expect(engine().destroyCount).toBe(1);
        });

        it("tears down after a fit that waited for a size, when its insets destroyed the client", async () => {
            const { client, engine, tasks } = attachedSetup({
                freeAreaInsets: () => {
                    client.destroy();
                    return { top: 0, right: 0, bottom: 0, left: 40 };
                },
            });
            engine().fitsWait = true;
            await client.importText(storyText("A"));

            engine().runWaitingFit();

            expect(engine().viewport).toEqual(FITTED_VIEWPORT);
            expect(engine().destroyCount).toBe(0);

            tasks.runNext();

            expect(engine().destroyCount).toBe(1);
        });

        it("has no view state after it was destroyed", () => {
            const { client } = attachedSetup();
            client.destroy();

            expect(client.getViewState()).toBeUndefined();
        });
    });

    describe("elements", () => {
        it("are one object for the client's life: before the attach, after it and after an import", async () => {
            const { client } = setup();
            const beforeTheAttach = client.elements;

            client.attachTo(document.createElement("div"));
            const afterTheAttach = client.elements;
            await client.importText(storyText("A"));

            expect(beforeTheAttach.list).toBeTypeOf("function");
            expect(afterTheAttach).toBe(beforeTheAttach);
            expect(client.elements).toBe(beforeTheAttach);
        });

        it("offer the contract's elements surface and nothing else, which a host cannot change", () => {
            const { client } = setup();

            expect(Object.keys(client.elements).sort()).toEqual([
                "bounds",
                "list",
                "onSelection",
                "reveal",
                "selection",
            ]);
            expect(Object.isFrozen(client.elements)).toBe(true);
        });

        it("list nothing before the client is attached, then the elements of its canvas", () => {
            const { client, engine } = setup();
            expect(client.elements.list()).toEqual([]);

            client.attachTo(document.createElement("div"));
            engine().items = [MOVIEGOER, TICKET];

            expect(client.elements.list()).toEqual([
                { id: "shape_1001", name: "Moviegoer" },
                { id: "shape_1003", name: "Ticket" },
            ]);
        });

        it("keep working when a host calls a method detached from the object", () => {
            const { client, engine } = attachedSetup();
            engine().items = [MOVIEGOER, TICKET];
            const { reveal, selection, bounds } = client.elements;

            expect(reveal(TICKET.id)).toBe(true);
            expect(selection()).toEqual([TICKET.id]);
            expect(bounds(TICKET.id)).toEqual({
                x: 300,
                y: 300,
                width: 75,
                height: 75,
            });
        });

        it("deliver each selection change of the canvas to the host as element ids", () => {
            const { client, engine } = attachedSetup();
            engine().items = [MOVIEGOER, TICKET];
            const deliveries: string[][] = [];
            client.elements.onSelection((ids) => deliveries.push(ids));

            engine().select(MOVIEGOER.id);
            engine().select();

            expect(deliveries).toEqual([[MOVIEGOER.id], []]);
        });

        it("deliver no selection once a listener destroyed the client, also while the teardown waits", () => {
            const { client, engine, tasks } = attachedSetup();
            engine().items = [MOVIEGOER, TICKET];
            const deliveries: string[][] = [];
            client.elements.onSelection((ids) => deliveries.push(ids));
            client.onContentChanged(() => client.destroy());
            engine().runCommand("Changed");

            engine().select(MOVIEGOER.id);

            expect(deliveries).toEqual([]);
            expect(client.elements.list()).toEqual([]);
            tasks.runNext();
            expect(engine().destroyCount).toBe(1);
        });

        it("make an import from a selection listener wait until the user action has finished", async () => {
            const { client, engine, tasks } = attachedSetup();
            engine().items = [MOVIEGOER, TICKET];
            let waitingImport: Promise<unknown> | undefined;
            client.elements.onSelection(() => {
                waitingImport ??= client.importText(storyText("Imported"));
            });

            engine().select(MOVIEGOER.id);

            expect(titleOf(client)).toBe("");
            await tasks.endUserAction();
            await waitingImport;
            expect(titleOf(client)).toBe("Imported");
        });

        it.each([
            [
                "a selection listener",
                (client: CollaborativeClient, engine: InMemoryEngine) => {
                    client.elements.onSelection(() => client.destroy());
                    return engine;
                },
            ],
            [
                "host code the reveal's scroll reaches",
                (client: CollaborativeClient, engine: InMemoryEngine) => {
                    engine.duringRevealScroll = () => client.destroy();
                    return engine;
                },
            ],
        ])(
            "leave the canvas until reveal has returned, when %s destroys the client",
            (_where, destroyDuringReveal) => {
                const { client, engine, tasks } = attachedSetup();
                engine().items = [MOVIEGOER, TICKET];
                destroyDuringReveal(client, engine());

                expect(client.elements.reveal(TICKET.id)).toBe(true);

                expect(engine().destroyCount).toBe(0);
                tasks.runNext();
                expect(engine().destroyCount).toBe(1);
            },
        );
    });

    describe("interaction", () => {
        it("is one object for the client's life, with the contract's methods only, which a host cannot change", async () => {
            const { client } = setup();
            const beforeTheAttach = client.interaction;

            client.attachTo(document.createElement("div"));
            await client.importText(storyText("A"));

            expect(client.interaction).toBe(beforeTheAttach);
            expect(Object.keys(client.interaction).sort()).toEqual([
                "active",
                "onChange",
            ]);
            expect(Object.isFrozen(client.interaction)).toBe(true);
        });

        it("is not active before the client is attached", () => {
            const { client } = setup();

            expect(client.interaction.active()).toBe(false);
        });

        it("follows each gesture on the canvas from its start to its end", () => {
            const { client, engine } = attachedSetup();
            const heard: [boolean, boolean][] = [];
            const { active, onChange } = client.interaction;
            onChange((running) => heard.push([running, active()]));

            engine().reportGesture(true);
            engine().reportGesture(false);

            expect(heard).toEqual([
                [true, true],
                [false, false],
            ]);
        });

        it("tells nothing once the client is destroyed, also the end of the gesture the destroy cancels", () => {
            const { client, engine } = attachedSetup();
            const heard: boolean[] = [];
            client.interaction.onChange((running) => heard.push(running));
            engine().reportGesture(true);

            client.destroy();
            engine().reportGesture(false);

            expect(heard).toEqual([true]);
            expect(client.interaction.active()).toBe(false);
        });

        it("leaves the canvas until the gesture's handler has returned, when a listener destroys the client", () => {
            const { client, engine, tasks } = attachedSetup();
            client.interaction.onChange(() => client.destroy());

            engine().reportGesture(true);

            expect(engine().destroyCount).toBe(0);
            tasks.runNext();
            expect(engine().destroyCount).toBe(1);
        });

        it("makes an import from a listener wait until the user action has finished", async () => {
            const { client, engine, tasks } = attachedSetup();
            let waitingImport: Promise<unknown> | undefined;
            client.interaction.onChange(() => {
                waitingImport ??= client.importText(storyText("Imported"));
            });

            engine().reportGesture(true);

            expect(titleOf(client)).toBe("");
            await tasks.endUserAction();
            await waitingImport;
            expect(titleOf(client)).toBe("Imported");
        });
    });

    describe("content bounds", () => {
        const MOVIEGOER: CanvasItemSnapshot = {
            id: "shape_1001",
            type: "domainStory:actorPerson",
            name: "Moviegoer",
            box: { x: 100, y: 100, width: 75, height: 75 },
        };

        it("are unknown before the client is attached and once it is destroyed, and never throw", () => {
            const { client } = setup();
            expect(client.contentBounds()).toBeUndefined();

            client.attachTo(document.createElement("div"));
            client.destroy();

            expect(client.contentBounds()).toBeUndefined();
        });

        it("are what the canvas draws, its labels included, united with the element boxes", () => {
            const { client, engine } = attachedSetup();
            engine().items = [MOVIEGOER];
            engine().drawnBox = { x: 90, y: 100, width: 95, height: 100 };

            expect(client.contentBounds()).toEqual({
                x: 90,
                y: 100,
                width: 95,
                height: 100,
            });
        });

        it("are the union of the element boxes while the canvas cannot measure", () => {
            const { client, engine } = attachedSetup();
            engine().items = [MOVIEGOER];

            expect(client.contentBounds()).toEqual({
                x: 100,
                y: 100,
                width: 75,
                height: 75,
            });
        });
    });

    describe("extensions", () => {
        const ROBOT = '<svg xmlns="http://www.w3.org/2000/svg"></svg>';
        const METHODS_THAT_CHANGE_THE_STORY: readonly [
            string,
            (extensions: CollaborativeExtensions) => void,
        ][] = [
            [
                "loadIcons",
                (extensions: CollaborativeExtensions) =>
                    extensions.loadIcons({}),
            ],
            [
                "addIcon",
                (extensions: CollaborativeExtensions) =>
                    extensions.addIcon("actor", "Robot", ROBOT),
            ],
            [
                "removeIcon",
                (extensions: CollaborativeExtensions) =>
                    extensions.removeIcon("actor", "Robot"),
            ],
            [
                "setIconOrder",
                (extensions: CollaborativeExtensions) =>
                    extensions.setIconOrder("actor", ["Robot"]),
            ],
            [
                "renameLabels",
                (extensions: CollaborativeExtensions) =>
                    extensions.renameLabels([
                        {
                            category: "workObject",
                            originalLabel: "Ticket",
                            label: "Voucher",
                        },
                    ]),
            ],
        ];

        it("reach the icon set, the label dictionary and the replay of the engine's editor", () => {
            const { client, engine } = attachedSetup();

            client.extensions.addIcon("actor", "Robot", ROBOT);

            expect(engine().iconPort.hasIcon("actor", "Robot")).toBe(true);
            expect(client.extensions.getLabelDictionary()).toEqual({
                activities: [],
                workObjects: [],
            });
            expect(client.extensions.getReplayState().active).toBe(false);
        });

        it("keep working when a host calls a method detached from the object", () => {
            const { client, engine } = attachedSetup();
            const { addIcon } = client.extensions;

            addIcon("workObject", "Robot", ROBOT);

            expect(engine().iconPort.hasIcon("workObject", "Robot")).toBe(true);
        });

        it("cannot be changed by a host", () => {
            const { client } = setup();

            expect(Object.isFrozen(client.extensions)).toBe(true);
        });

        it("hand a PNG export the host's signal as its cancellation", async () => {
            const { client } = attachedSetup();

            await expect(
                client.extensions.exportPNG({ signal: AbortSignal.abort() }),
            ).rejects.toThrow("Export cancelled");
        });

        it("act at once while an import waits, which then replaces the story", async () => {
            const { client, engine, tasks } = attachedSetup();
            let waitingImport: Promise<unknown> | undefined;
            client.onContentChanged(() => {
                waitingImport ??= client.importText(storyText("B"));
                client.extensions.addIcon("actor", "Robot", ROBOT);
            });

            engine().runCommand("A");

            expect(engine().iconPort.hasIcon("actor", "Robot")).toBe(true);
            expect(engine().story.domainStory.title).toBe("A");
            await tasks.endUserAction();
            await waitingImport;
            expect(engine().story.domainStory.title).toBe("B");
        });

        it.each(METHODS_THAT_CHANGE_THE_STORY)(
            "refuse %s while an import runs, as the import's content change would swallow its own",
            async (_name, changeTheStory) => {
                const { client, engine } = attachedSetup();
                const outcomes: unknown[] = [];
                const contentChanges: string[] = [];
                client.onContentChanged(() => contentChanges.push("changed"));
                engine().duringImport = () => {
                    try {
                        changeTheStory(client.extensions);
                        outcomes.push("changed");
                    } catch (error) {
                        outcomes.push(error);
                    }
                };

                await client.importText(storyText("B"));

                expect(outcomes).toEqual([
                    new Error(
                        "The story cannot change through the extensions while an import runs",
                    ),
                ]);
                expect(contentChanges).toEqual([]);
                expect(engine().story.domainStory.title).toBe("B");
            },
        );

        it("let a host read the icon set and the label dictionary, and run a replay or a visual export, while an import runs", async () => {
            const { client, engine } = attachedSetup();
            const outcomes: unknown[] = [];
            engine().duringImport = () => {
                outcomes.push(
                    client.extensions.hasIcon("actor", "Robot"),
                    client.extensions.getLabelDictionary(),
                    client.extensions.startReplay().active,
                );
                void client.extensions.exportSVG().then(
                    () => outcomes.push("exported"),
                    (error: unknown) => outcomes.push(error),
                );
            };

            await client.importText(storyText("B"));
            await Promise.resolve();

            expect(outcomes).toEqual([
                false,
                { activities: [], workObjects: [] },
                false,
                "exported",
            ]);
        });

        it("change the story again once the import has settled", async () => {
            const { client, engine } = attachedSetup();
            engine().duringImport = () => undefined;
            await client.importText(storyText("B"));

            client.extensions.addIcon("actor", "Robot", ROBOT);

            expect(engine().iconPort.hasIcon("actor", "Robot")).toBe(true);
        });

        it("refuse every call before the client is attached, a visual export by rejecting", async () => {
            const { client } = setup();
            const attachFirst = new Error(
                "Attach the client to a host before using its extensions",
            );

            expect(() => client.extensions.getIcons()).toThrow(attachFirst);
            await expect(client.extensions.exportSVG()).rejects.toThrow(
                attachFirst,
            );
        });

        it("refuse every call once the client is destroyed, a visual export by rejecting", async () => {
            const { client } = attachedSetup();
            client.destroy();
            const destroyed = new Error("The client has been destroyed");

            expect(() =>
                client.extensions.addIcon("actor", "Robot", ROBOT),
            ).toThrow(destroyed);
            await expect(client.extensions.exportPNG()).rejects.toThrow(
                destroyed,
            );
        });

        it("refuse a call at once when a listener destroyed the client, while the engine still waits for its teardown", () => {
            const { client, engine } = attachedSetup();
            const outcomes: unknown[] = [];
            client.onContentChanged(() => {
                client.destroy();
                try {
                    client.extensions.getIcons();
                } catch (error) {
                    outcomes.push(error);
                }
            });

            engine().runCommand("A");

            expect(outcomes).toEqual([
                new Error("The client has been destroyed"),
            ]);
            expect(engine().destroyCount).toBe(0);
        });

        it.each(METHODS_THAT_CHANGE_THE_STORY)(
            "refuse %s while the story is read-only",
            (_name, changeTheStory) => {
                const { client, engine } = attachedSetup();
                const icons = engine().iconPort.getIcons();
                client.setReadOnly(true);

                expect(() => changeTheStory(client.extensions)).toThrow(
                    new Error(
                        "The story cannot change through the extensions while it is read-only",
                    ),
                );
                expect(engine().iconPort.getIcons()).toEqual(icons);
            },
        );

        it("change the story again once it is unlocked", () => {
            const { client, engine } = attachedSetup();
            client.setReadOnly(true);
            client.setReadOnly(false);

            client.extensions.addIcon("actor", "Robot", ROBOT);

            expect(engine().iconPort.hasIcon("actor", "Robot")).toBe(true);
        });

        it("let a host read, replay and export a read-only story", async () => {
            const { client } = attachedSetup();
            client.setReadOnly(true);

            expect(client.extensions.hasIcon("actor", "Robot")).toBe(false);
            expect(client.extensions.getLabelDictionary()).toEqual({
                activities: [],
                workObjects: [],
            });
            expect(client.extensions.startReplay().active).toBe(false);
            await expect(client.extensions.exportSVG()).resolves.toBeDefined();
        });
    });

    describe("the read-only story", () => {
        it("is editable until the host locks it, which the engine follows", () => {
            const { client, engine } = attachedSetup();
            expect(client.isReadOnly()).toBe(false);
            expect(engine().readOnly).toBe(false);

            client.setReadOnly(true);
            expect(client.isReadOnly()).toBe(true);
            expect(engine().readOnly).toBe(true);

            client.setReadOnly(false);
            expect(client.isReadOnly()).toBe(false);
            expect(engine().readOnly).toBe(false);
        });

        it("may be locked before the client is attached, and is mounted locked", () => {
            const { client, engines } = setup();
            client.setReadOnly(true);
            expect(engines).toEqual([]);

            client.attachTo(document.createElement("div"));

            expect(engines[0]!.readOnly).toBe(true);
        });

        it("is still replaced by an import", async () => {
            const { client } = attachedSetup();
            client.setReadOnly(true);

            await client.importText(storyText("B"));

            expect(titleOf(client)).toBe("B");
            expect(client.isReadOnly()).toBe(true);
        });

        it("cannot be locked or unlocked once the client is destroyed, but its last state read", () => {
            const { client } = attachedSetup();
            client.setReadOnly(true);
            client.destroy();

            expect(() => client.setReadOnly(false)).toThrow(
                new Error("The client has been destroyed"),
            );
            expect(client.isReadOnly()).toBe(true);
        });

        it("leaves the canvas standing when a listener destroys the client during the lock, until the lock has returned", async () => {
            const { client, engine, tasks } = attachedSetup();
            const destroyCounts: number[] = [];
            engine().duringLock = () => {
                client.destroy();
                destroyCounts.push(engine().destroyCount);
            };

            client.setReadOnly(true);
            destroyCounts.push(engine().destroyCount);
            await tasks.endUserAction();
            destroyCounts.push(engine().destroyCount);

            expect(destroyCounts).toEqual([0, 0, 1]);
        });
    });

    describe("a viewer, whose meta says it is not editable", () => {
        function attachedViewer(): Setup {
            const viewer = setup({ editable: false });
            viewer.client.attachTo(document.createElement("div"));
            return viewer;
        }

        it("is read-only for good, before and after it is attached", () => {
            const viewer = setup({ editable: false });
            expect(viewer.client.isReadOnly()).toBe(true);
            const forGood = new Error(
                "A viewer stays read-only: create an editing client instead",
            );

            expect(() => viewer.client.setReadOnly(false)).toThrow(forGood);
            viewer.client.attachTo(document.createElement("div"));
            expect(() => viewer.client.setReadOnly(false)).toThrow(forGood);
            expect(() => viewer.client.setReadOnly(true)).not.toThrow();

            expect(viewer.client.isReadOnly()).toBe(true);
            expect(viewer.engine().readOnly).toBe(true);
        });

        it("imports, exports and hands on the view and the selection like the editor", async () => {
            const { client, engine } = attachedViewer();
            const selections: string[][] = [];
            client.elements.onSelection((ids) => selections.push(ids));

            await client.importText(storyText("B"));
            engine().items = [MOVIEGOER];
            engine().select(MOVIEGOER.id);

            expect(titleOf(client)).toBe("B");
            expect(client.getViewState()).toEqual(FITTED_VIEWPORT);
            expect(selections).toEqual([[MOVIEGOER.id]]);
        });

        it("refuses the extensions that change the story document", () => {
            const { client } = attachedViewer();

            expect(() => client.extensions.setIconOrder("actor", [])).toThrow(
                "read-only",
            );
        });

        it("reports no gesture and no content change, whatever the canvas or a module does", () => {
            const { client, engine } = attachedViewer();
            const reports: unknown[] = [];
            client.interaction.onChange((active) => reports.push(active));
            client.onContentChanged(() => reports.push("content"));

            engine().reportGesture(true);
            engine().runCommand("changed by a module");

            expect(client.interaction.active()).toBe(false);
            expect(reports).toEqual([]);
        });
    });
});
