import { describe, expect, it } from "vitest";

import { CollaborativeClient } from "../CollaborativeClient";
import type { CollaborativeEnginePort } from "../../domain/ports/CollaborativeEnginePort";
import type { DomainStoryDocument } from "../../../story/domain/DomainStoryDocument";
import type { ViewportData } from "../../domain/model/Viewport";
import type { FreeAreaInsets } from "../../domain/model/FreeArea";
import { aStory } from "../../../__tests__/builders/aStory";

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

/** Holds one story; an import replaces it whole, as the real engine does. */
class InMemoryEngine implements CollaborativeEnginePort {
    readonly host: Element;
    story: DomainStoryDocument = storyDocument("");
    viewport: ViewportData = { ...INITIAL_VIEWPORT };
    destroyCount = 0;
    removedConnectionIds: string[] = [];
    importedVersion = "4.0.0";
    rejectNextImport = false;
    changeDuringImport = false;
    /** The free-area insets of every fit, `undefined` for a fit without. */
    readonly fits: (FreeAreaInsets | undefined)[] = [];
    /** Holds each fit back, as a canvas without a size does, until `runWaitingFit()`. */
    fitsWait = false;
    private waitingFit?: () => void;
    private readonly storyListeners = new Set<() => void>();

    constructor(host: Element) {
        this.host = host;
    }

    import(document: unknown) {
        if (this.rejectNextImport) {
            throw new Error("rejected by the engine");
        }
        if (this.changeDuringImport) {
            this.emitStoryChanged();
        }
        this.story = document as DomainStoryDocument;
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

    destroy(): void {
        this.destroyCount += 1;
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
        [...this.storyListeners].forEach((listener) => listener());
    }
}

interface Setup {
    client: CollaborativeClient;
    engines: InMemoryEngine[];
    reportedErrors: unknown[];
    engine(): InMemoryEngine;
}

interface SetupOptions {
    fitOnImport?: boolean;
    freeAreaInsets?: () => unknown;
}

function setup(options: SetupOptions = {}): Setup {
    const engines: InMemoryEngine[] = [];
    const reportedErrors: unknown[] = [];
    const client = new CollaborativeClient({
        meta: META,
        fitOnImport: options.fitOnImport ?? true,
        freeAreaInsets: options.freeAreaInsets,
        mountEngine: (host) => {
            const engine = new InMemoryEngine(host);
            engines.push(engine);
            return engine;
        },
        reportError: (error) => reportedErrors.push(error),
    });
    return {
        client,
        engines,
        reportedErrors,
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
                new Error("The text is not a story document: it is not JSON"),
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

        it("has no view state after it was destroyed", () => {
            const { client } = attachedSetup();
            client.destroy();

            expect(client.getViewState()).toBeUndefined();
        });
    });
});
