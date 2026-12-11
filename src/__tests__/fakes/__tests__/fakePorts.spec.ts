import { describe, expect, it, vi } from "vitest";

import { aStory } from "../../builders/aStory";
import { FakeIconPort } from "../FakeIconPort";
import { FakeColorPickerBridge } from "../FakeColorPickerBridge";
import { FakeModelerPort } from "../FakeModelerPort";
import {
    FakeEditorSessionPort,
    FakeSessionFollower,
    type FakeSessionStep,
} from "../FakeEditorSessionPort";
import { FakeVisualRenderingPort } from "../FakeVisualRenderingPort";
import { RecordingErrorReporter } from "../RecordingErrorReporter";
import { describeEditorSessionPortContract } from "../editorSessionPortContract";
import { HostIconRegistrations } from "../../../iconSet/domain/HostIconRegistrations";

/**
 * Service specs trust these fakes to behave like the real ports, so their
 * semantics are pinned here (ADR API-2, ADR TST-5).
 */
describe("FakeModelerPort", () => {
    it("subscribes a callback once however often it is added, and one removal is enough", () => {
        const port = new FakeModelerPort();
        const callback = vi.fn();

        port.onStoryChanged(callback);
        port.onStoryChanged(callback);
        port.emit("story.changed");
        port.offStoryChanged(callback);
        port.emit("story.changed");

        expect(callback).toHaveBeenCalledOnce();
    });

    it("counts one callback on two events as two subscriptions", () => {
        const port = new FakeModelerPort();
        const callback = vi.fn();

        port.onStoryChanged(callback);
        port.onLabelsChanged(callback);

        expect(port.subscriberCount("story.changed")).toBe(1);
        expect(port.subscriberCount("labels.changed")).toBe(1);
    });

    it("rejects an event name outside the closed set", () => {
        const port = new FakeModelerPort();
        const loosePort = port as unknown as { emit(event: string): void };

        expect(() => loosePort.emit("story.chnged")).toThrow(
            new TypeError("Unknown event: story.chnged"),
        );
    });

    it("delivers nothing after it was destroyed", () => {
        const port = new FakeModelerPort();
        const callback = vi.fn();
        port.onStoryChanged(callback);

        port.destroy();
        port.emit("story.changed");

        expect(callback).not.toHaveBeenCalled();
        expect(port.destroyCalls).toBe(1);
    });

    it("keeps the subscriptions a caller left behind when it is destroyed", () => {
        const port = new FakeModelerPort();
        port.onReplayChanged(vi.fn());

        port.destroy();

        expect(port.subscriberCount("replay.changed")).toBe(1);
    });

    it("rejects a PNG export request key the port does not define", async () => {
        const port = new FakeModelerPort();
        const request = { signal: AbortSignal.abort() } as never;

        await expect(port.exportPNG(request)).rejects.toThrow(
            new TypeError("Unknown PNG export request key: signal"),
        );
    });

    it("keeps the story of a failed import", () => {
        const port = new FakeModelerPort();
        const kept = aStory().titled("kept").actor("alice").toDocument({});
        port.import(kept);
        port.failNext("import", new Error("rejected"));

        expect(() =>
            port.import(aStory().titled("lost").toDocument({})),
        ).toThrow("rejected");
        expect(port.export()).toEqual(kept);
    });

    it("moves the story to the origin when aligning", () => {
        const port = new FakeModelerPort();
        port.import(
            aStory()
                .actor("alice", { at: { x: -50, y: 20 } })
                .workObject("invoice", { at: { x: 150, y: 20 } })
                .activity("alice", "invoice")
                .toDocument({}),
        );

        port.alignToOrigin();

        const [alice, invoice, activity] = port.export().domainStory
            .businessObjects as any[];
        expect([alice.x, alice.y, invoice.x]).toEqual([0, 0, 200]);
        expect(activity.waypoints[0]).toEqual({
            x: 75,
            y: 37.5,
            original: { x: 75, y: 37.5 },
        });
    });
});

describe("FakeColorPickerBridge", () => {
    it("paints the elements of a confirmed request in its modeler's story, closes the request, and reports the change", () => {
        const modeler = new FakeModelerPort();
        modeler.import(aStory().actor("alice").actor("bob").toDocument({}));
        const bridge = new FakeColorPickerBridge(modeler);
        const closed = vi.fn();
        const storyChanged = vi.fn();
        bridge.onColorPickerClosed(closed);
        modeler.onStoryChanged(storyChanged);
        const requestId = bridge.requestColor(["alice"]);

        expect(bridge.confirmPickedColor(requestId, "#123456")).toBe(true);

        const colors = modeler
            .export()
            .domainStory.businessObjects.map(
                (record) => (record as { pickedColor?: string }).pickedColor,
            );
        expect(colors).toEqual(["#123456", undefined]);
        expect(closed).toHaveBeenCalledWith({ requestId });
        expect(storyChanged).toHaveBeenCalledOnce();
        expect(bridge.confirmPickedColor(requestId, "#123456")).toBe(false);
        expect(bridge.cancelColorPicker(requestId)).toBe(false);
    });

    it("delivers no color-picker events once its modeler is destroyed", () => {
        const modeler = new FakeModelerPort();
        const bridge = new FakeColorPickerBridge(modeler);
        const requested = vi.fn();
        bridge.onColorPickerRequested(requested);

        modeler.destroy();
        bridge.requestColor(["alice"]);

        expect(requested).not.toHaveBeenCalled();
        expect(bridge.subscriberCount("colorPicker.requested")).toBe(1);
    });
});

describe("FakeIconPort", () => {
    it("replaces the icon set on load but keeps every artwork in the catalog", () => {
        const port = new FakeIconPort();
        port.loadIcons({ name: "first", actors: { Person: "<svg id='p'/>" } });

        port.loadIcons({ workObjects: { Document: "<svg id='d'/>" } });

        expect(port.getIcons()).toEqual({
            actors: {},
            workObjects: { Document: "<svg id='d'/>" },
        });
        expect(port.getIconConfiguration()).toMatchObject({
            name: "first",
            catalog: { Person: "<svg id='p'/>", Document: "<svg id='d'/>" },
        });
    });

    it("refuses an order that is not an exact permutation", () => {
        const port = new FakeIconPort();
        port.loadIcons({ actors: { A: "<svg/>", B: "<svg/>" } });

        expect(() => port.setIconOrder("actor", ["A"])).toThrow(
            "Icon order for actor must be an exact permutation of the selected names",
        );
        expect(() => port.setIconOrder("actor", ["A", "A"])).toThrow(
            "Icon order for actor contains duplicates",
        );
    });

    it("announces a changed icon set once per subscribed callback", () => {
        const port = new FakeIconPort();
        const callback = vi.fn();
        port.onIconsChanged(callback);
        port.onIconsChanged(callback);

        port.addIcon("actor", "Person", "<svg/>");

        expect(callback).toHaveBeenCalledOnce();
        expect(callback).toHaveBeenCalledWith({
            actors: { Person: "<svg/>" },
            workObjects: {},
        });
    });
});

describe("FakeEditorSessionPort", () => {
    const document = () =>
        aStory()
            .titled("story")
            .actor("alice")
            .workObject("ticket")
            .activity("alice", "ticket", { id: "buys" })
            .toDocument({});
    const drawNew = (port: FakeEditorSessionPort) =>
        port.drawInNewSession({
            story: port.importer(port.active()).prepare(document()),
            hostRegistrations: HostIconRegistrations.none(),
        });

    it("drops and reports a connection whose end is not in the document, without touching a session", () => {
        const port = new FakeEditorSessionPort();
        const damaged = document();
        const input = {
            ...damaged,
            domainStory: {
                ...damaged.domainStory,
                businessObjects: [
                    ...damaged.domainStory.businessObjects,
                    {
                        id: "dangling",
                        type: "domainStory:activity",
                        source: "alice",
                        target: "missing",
                    },
                ],
            },
        };

        const prepared = port.importer(port.active()).prepare(input);

        expect(
            prepared.removedConnections.map((removed) => removed.id),
        ).toEqual(["dangling"]);
        expect(
            [...prepared.elements, ...prepared.connections].map(
                (prepared) => prepared.id,
            ),
        ).toEqual(["alice", "ticket", "buys"]);
        expect(port.active().story).toBeUndefined();
    });

    it("rejects a document that is no story document", () => {
        const port = new FakeEditorSessionPort();

        expect(() => port.importer(port.active()).prepare({} as never)).toThrow(
            "Unrecognized domain story file",
        );
    });

    it("draws a story only into a session that shows nothing yet", () => {
        const port = new FakeEditorSessionPort();
        const importer = port.importer(port.active());
        importer.materialize(importer.prepare(document()));

        expect(() =>
            importer.materialize(importer.prepare(document())),
        ).toThrow("session_1 already shows a story");
    });

    it("adds the document's artwork to the catalog it draws into, over artwork of the same name and with actors first", () => {
        const port = new FakeEditorSessionPort();
        const session = port.active();
        session.iconCatalog.registerByHost("Kept", "<kept/>");
        session.iconCatalog.registerByHost("Person", "<old person/>");
        const importer = port.importer(session);
        const prepared = importer.prepare({
            ...document(),
            iconSet: {
                name: "imported",
                actors: { Person: "<new person/>", Both: "<actor/>" },
                workObjects: { Ticket: "<ticket/>", Both: "<work object/>" },
            },
        });

        importer.materialize(prepared);

        expect(session.iconCatalog.toDictionary().toRecord()).toEqual({
            Kept: "<kept/>",
            Person: "<new person/>",
            Both: "<actor/>",
            Ticket: "<ticket/>",
        });
    });

    it("restores the host's registrations only into a session that shows nothing yet, or nothing since it was cleared", () => {
        const port = new FakeEditorSessionPort();
        const session = port.active();
        session.iconCatalog.registerByHost("Kept", "<kept/>");
        const importer = port.importer(session);
        importer.materialize(importer.prepare(document()));
        const restored = HostIconRegistrations.none().withArtwork(
            "Restored",
            "<restored/>",
        );
        const catalog = port.iconCatalog(session);

        expect(() => catalog.restoreHostRegistrations(restored)).toThrow(
            "session_1 shows a story and cannot take the host's registrations",
        );
        expect(session.iconCatalog.toDictionary().keysArray()).toContain(
            "Kept",
        );

        port.clear(session);
        catalog.restoreHostRegistrations(restored);
        expect(session.iconCatalog.toDictionary().toRecord()).toEqual({
            Restored: "<restored/>",
        });
    });

    it("promotes only a live candidate, and disposes only an inactive session once", () => {
        const port = new FakeEditorSessionPort();
        const first = port.active();
        const candidate = drawNew(port);

        expect(() => port.promote(first)).toThrow(
            "session_1 is not a candidate that can be promoted",
        );
        expect(() => port.dispose(first)).toThrow(
            "session_1 is active and cannot be disposed",
        );
        expect(port.promote(candidate)).toBe(first);
        expect(port.active()).toBe(candidate);
        expect(() => port.promote(candidate)).toThrow(
            "session_2 is not a candidate that can be promoted",
        );

        port.dispose(first);
        expect(first.disposed).toBe(true);
        expect(() => port.dispose(first)).toThrow(
            "session_1 is already disposed",
        );
        const disposedCandidate = drawNew(port);
        port.dispose(disposedCandidate);
        expect(() => port.promote(disposedCandidate)).toThrow(
            "session_3 is not a candidate that can be promoted",
        );
    });

    it("refuses every change to a disposed session", () => {
        const port = new FakeEditorSessionPort();
        const candidate = drawNew(port);
        port.dispose(candidate);
        const importer = port.importer(candidate);

        expect(() =>
            importer.materialize(importer.prepare(document())),
        ).toThrow("session_2 is disposed");
        expect(() =>
            port
                .iconCatalog(candidate)
                .restoreHostRegistrations(HostIconRegistrations.none()),
        ).toThrow("session_2 is disposed");
        expect(() =>
            port.storyState(candidate).restore({ importedVersion: "3.0.0" }),
        ).toThrow("session_2 is disposed");
    });

    it("exports a copy of the story a session shows, or an empty story", () => {
        const port = new FakeEditorSessionPort();
        const session = port.active();

        expect(
            port.exporter(session).createDocument().domainStory.businessObjects,
        ).toEqual([]);

        const importer = port.importer(session);
        importer.materialize(importer.prepare(document()));
        const exported = port.exporter(session).createDocument();
        expect(exported).toEqual(session.story);
        expect(exported).not.toBe(session.story);
    });

    it("records what a session published and which color request it cancelled", () => {
        const port = new FakeEditorSessionPort();
        const session = port.active();
        session.openColorRequest = "request_1";

        port.notifications(session).iconSetChanged();
        port.notifications(session).importCommitted();
        port.notifications(session).importRepaired([{ id: "dangling" }]);
        port.colorPicker(session).cancelActive();

        expect(session.notifications).toEqual([
            { name: "iconSetChanged" },
            { name: "importCommitted" },
            { name: "importRepaired", removedConnectionIds: ["dangling"] },
        ]);
        expect(session.openColorRequest).toBeUndefined();
    });

    it("clears a session only once its interaction is suspended and its gesture cancelled (ADR ARC-8)", () => {
        const port = new FakeEditorSessionPort();
        const session = port.active();
        const importer = port.importer(session);
        importer.materialize(importer.prepare(document()));
        session.heldGesture = true;
        session.openInteraction = {
            interaction: "labelEditor",
            elementId: "alice",
            text: "Alice",
            openedWith: { text: "" },
            selection: undefined,
        };

        expect(() => port.clear(session)).toThrow(
            "session_1 holds a gesture and cannot be cleared",
        );
        session.heldGesture = false;
        expect(() => port.clear(session)).toThrow(
            "session_1 has an open interaction and cannot be cleared",
        );
        port.holdStill(session);
        port.clear(session);
        expect(session.story).toBeUndefined();
    });

    it("refuses to clear or renew a disposed session", () => {
        const port = new FakeEditorSessionPort();
        const candidate = drawNew(port);
        port.dispose(candidate);

        expect(() => port.clear(candidate)).toThrow("session_2 is disposed");
        expect(() => port.renew(candidate)).toThrow(
            "session_2 is not active and cannot be renewed",
        );
        expect(port.renewals).toEqual([]);
    });

    it.each<[FakeSessionStep, (port: FakeEditorSessionPort) => void]>([
        ["clear", (port) => port.clear(port.active())],
        ["renew", (port) => port.renew(port.active())],
    ])("fails an armed %s once, before it changes anything", (step, call) => {
        const port = new FakeEditorSessionPort();
        const session = port.active();
        const importer = port.importer(session);
        importer.materialize(importer.prepare(document()));
        const failure = new Error("injected");
        port.failNext(step, failure);

        expect(() => call(port)).toThrow(failure);

        expect(session.story?.domainStory.title).toBe("story");
        expect(port.renewals).toEqual([]);
    });

    it("fails an armed step once, before it changes anything", () => {
        const port = new FakeEditorSessionPort();
        const failure = new Error("injected");
        port.failNext("restoreStoryState", failure);
        const storyState = port.storyState(port.active());

        expect(() => storyState.restore({ importedVersion: "3.0.0" })).toThrow(
            failure,
        );
        expect(storyState.read()).toEqual({ importedVersion: "" });
        storyState.restore({ importedVersion: "3.0.0" });
        expect(storyState.read()).toEqual({ importedVersion: "3.0.0" });
    });

    it("fails an armed drawing of a new session once, before it makes one", () => {
        const port = new FakeEditorSessionPort();
        const failure = new Error("injected");
        port.failNext("drawInNewSession", failure);

        expect(() => drawNew(port)).toThrow(failure);

        expect(port.sessions).toEqual([port.active()]);
        expect(drawNew(port).story?.domainStory.title).toBe("story");
    });

    it("fails a step armed twice twice, in the order the failures were armed, and then works", () => {
        const port = new FakeEditorSessionPort();
        const first = new Error("first");
        const second = new Error("second");
        port.failNext("restoreStoryState", first);
        port.failNext("restoreStoryState", second);
        const storyState = port.storyState(port.active());
        const state = { importedVersion: "3.0.0" };

        expect(() => storyState.restore(state)).toThrow(first);
        expect(() => storyState.restore(state)).toThrow(second);
        storyState.restore(state);
        expect(storyState.read()).toEqual(state);
    });

    describe("with a hook before the next call of a step", () => {
        it("runs the hook once, at the next call of its step only", () => {
            const port = new FakeEditorSessionPort();
            const session = port.active();
            let runs = 0;
            port.beforeNext("cancelGesture", () => runs++);

            port.storyState(session).read();
            expect(runs).toBe(0);
            port.holdStill(session);
            port.holdStill(session);

            expect(runs).toBe(1);
        });

        it("runs the hook before the step changes anything", () => {
            const port = new FakeEditorSessionPort();
            const session = port.active();
            session.heldGesture = true;
            const seen: boolean[] = [];
            port.beforeNext("cancelGesture", () =>
                seen.push(session.heldGesture),
            );

            port.holdStill(session);

            expect(seen).toEqual([true]);
            expect(session.heldGesture).toBe(false);
        });

        it("still runs the hook when that step is armed to fail", () => {
            const port = new FakeEditorSessionPort();
            const session = port.active();
            const failure = new Error("injected");
            let runs = 0;
            port.failNext("cancelGesture", failure);
            port.beforeNext("cancelGesture", () => runs++);

            expect(port.holdStill(session).failures).toEqual([failure]);

            expect(runs).toBe(1);
        });

        it("lets a failure armed inside the hook hit the next call of its step, not an earlier one", () => {
            const port = new FakeEditorSessionPort();
            const session = port.active();
            const storyState = port.storyState(session);
            const failure = new Error("injected");
            port.beforeNext("cancelGesture", () =>
                port.failNext("restoreStoryState", failure),
            );

            storyState.restore({ importedVersion: "3.0.0" });
            port.holdStill(session);

            expect(() =>
                storyState.restore({ importedVersion: "2.0.0" }),
            ).toThrow(failure);
            expect(storyState.read()).toEqual({ importedVersion: "3.0.0" });
        });
    });

    it("clears a session only while no command runs in it (ADR ARC-8)", () => {
        const port = new FakeEditorSessionPort();
        const session = port.active();
        const importer = port.importer(session);
        importer.materialize(importer.prepare(document()));
        session.commandRunning = true;

        expect(port.holdStill(session).still).toBeUndefined();
        expect(() => port.clear(session)).toThrow(
            "session_1 runs a command and cannot be cleared",
        );
        expect(session.story?.domainStory.title).toBe("story");
    });
});

describeEditorSessionPortContract("FakeEditorSessionPort", () => {
    const port = new FakeEditorSessionPort();
    return {
        port,
        renewalsHeard: () => port.renewals,
        openColorPickerRequest: (session) => {
            session.openColorRequest = "request_actor_alice";
        },
        hasOpenColorPickerRequest: (session) =>
            session.openColorRequest !== undefined,
        sessionsBesideActive: () =>
            port.sessions.filter(
                (session) => session !== port.active() && !session.disposed,
            ).length,
        holdGesture: (session) => {
            session.heldGesture = true;
        },
        holdsGesture: (session) => session.heldGesture,
        whileCommandRuns: (session, during) => {
            session.commandRunning = true;
            try {
                during();
            } finally {
                session.commandRunning = false;
            }
        },
        failNextHoldStep: (_session, step, failure) =>
            port.failNext(step, failure),
        cleanup: () => undefined,
    };
});

describe("FakeSessionFollower", () => {
    it("follows every session it is moved to, and stays put when an armed move fails", () => {
        const port = new FakeEditorSessionPort();
        const first = port.active();
        const second = port.drawInNewSession({
            story: port.importer(first).prepare(aStory().toDocument({})),
            hostRegistrations: HostIconRegistrations.none(),
        });
        const follower = new FakeSessionFollower(first);
        const failure = new Error("injected");

        follower.failNext(failure);
        expect(() => follower.sessionChanged(second)).toThrow(failure);
        expect(follower.following).toBe(first);

        follower.sessionChanged(second);
        expect(follower.following).toBe(second);
        expect(follower.moves).toEqual([second]);
    });
});

describe("RecordingErrorReporter", () => {
    it("keeps every reported error in order", () => {
        const reporter = new RecordingErrorReporter();
        const first = new Error("first");

        reporter.report(first);
        reporter.report("second");

        expect(reporter.reported).toEqual([first, "second"]);
    });
});

describe("FakeVisualRenderingPort", () => {
    function sessionShowing(elementCount: number) {
        const port = new FakeEditorSessionPort();
        const session = port.active();
        let builder = aStory().titled("story");
        for (let index = 0; index < elementCount; index++) {
            builder = builder.actor(`actor_${index}`);
        }
        const importer = port.importer(session);
        importer.materialize(importer.prepare(builder.toDocument({})));
        return { port, session, document: session.story! };
    }

    const signal = () => {
        const callbacks = new Set<() => void>();
        return {
            aborted: false,
            listeners: () => callbacks.size,
            onCancel(callback: () => void) {
                callbacks.add(callback);
                return () => callbacks.delete(callback);
            },
            abort() {
                this.aborted = true;
                [...callbacks].forEach((callback) => callback());
            },
        };
    };

    it("measures 100 pixels per element plus the padding on both sides", () => {
        const { session, document } = sessionShowing(3);
        const rendering = new FakeVisualRenderingPort();

        expect(rendering.renderSvg(session, document, {})).toMatchObject({
            width: 340,
            height: 140,
        });
        expect(
            rendering.renderSvg(session, document, { padding: 0 }),
        ).toMatchObject({ width: 300, height: 100 });
        expect(rendering.rendered.map((entry) => entry.title)).toEqual([
            "story",
            "story",
        ]);
    });

    it("refuses to render a disposed session", () => {
        const { port, document } = sessionShowing(1);
        const candidate = port.drawInNewSession({
            story: port.importer(port.active()).prepare(document),
            hostRegistrations: HostIconRegistrations.none(),
        });
        port.dispose(candidate);

        expect(() =>
            new FakeVisualRenderingPort().renderSvg(candidate, document, {}),
        ).toThrow("session_2 is disposed");
    });

    it("rasterizes only once the spec finishes it, at the requested scale", async () => {
        const rendering = new FakeVisualRenderingPort();
        const cancellation = signal();

        const png = rendering.rasterizePng(
            { svg: "<svg/>", width: 10, height: 5 },
            1.5,
            cancellation,
        );
        expect(rendering.pendingRasters).toBe(1);
        rendering.finishRasters();

        await expect(png).resolves.toMatchObject({ width: 15, height: 8 });
        expect(rendering.pendingRasters).toBe(0);
        expect(cancellation.listeners()).toBe(0);
    });

    it("rejects an armed raster failure instead of throwing, as the async renderer does, and keeps the cancellation it was given", async () => {
        const rendering = new FakeVisualRenderingPort();
        const failure = new Error("no canvas");
        const cancellation = signal();
        rendering.failNext("rasterizePng", failure);

        const png = rendering.rasterizePng(
            { svg: "<svg/>", width: 10, height: 5 },
            1,
            cancellation,
        );

        await expect(png).rejects.toBe(failure);
        expect(rendering.cancellations).toEqual([cancellation]);
        expect(rendering.pendingRasters).toBe(0);
    });

    it("rejects with an AbortError once cancelled, or at once when already cancelled", async () => {
        const rendering = new FakeVisualRenderingPort();
        const svg = { svg: "<svg/>", width: 10, height: 5 };
        const running = signal();
        const cancelled = signal();
        cancelled.abort();

        const pending = rendering.rasterizePng(svg, 1, running);
        running.abort();

        await expect(pending).rejects.toMatchObject({ name: "AbortError" });
        await expect(
            rendering.rasterizePng(svg, 1, cancelled),
        ).rejects.toMatchObject({ name: "AbortError" });
        expect(rendering.pendingRasters).toBe(0);
        expect(running.listeners()).toBe(0);
    });

    it.each([0, -1, Infinity, NaN])("rejects the scale %s", async (scale) => {
        await expect(
            new FakeVisualRenderingPort().rasterizePng(
                { svg: "<svg/>", width: 10, height: 5 },
                scale,
                signal(),
            ),
        ).rejects.toThrow(
            new RangeError("PNG scale must be a positive finite number"),
        );
    });
});
