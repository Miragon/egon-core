import { describe, expect, it } from "vitest";

import { aStory } from "../../../__tests__/builders/aStory";
import { FakeEditorSessionPort } from "../../../__tests__/fakes/FakeEditorSessionPort";
import { FakeVisualRenderingPort } from "../../../__tests__/fakes/FakeVisualRenderingPort";
import { HostIconRegistrations } from "../../../iconSet/domain/HostIconRegistrations";
import type { CancellationSignal } from "../../domain/export/VisualExport";
import { VisualExportService } from "../VisualExportService";

function story(title: string) {
    return aStory()
        .titled(title)
        .actor("shape_alice", { icon: "Person" })
        .workObject("shape_ticket", { icon: "Ticket" })
        .activity("shape_alice", "shape_ticket", { id: "connection_buys" })
        .toDocument({ name: title, actors: { Person: "<svg/>" } });
}

/** A host's abort signal, as `EgonClient` adapts it for the port. */
class HostSignal implements CancellationSignal {
    aborted = false;
    private readonly callbacks = new Set<() => void>();

    get listeners(): number {
        return this.callbacks.size;
    }

    onCancel(callback: () => void): () => void {
        this.callbacks.add(callback);
        return () => this.callbacks.delete(callback);
    }

    abort(): void {
        this.aborted = true;
        [...this.callbacks].forEach((callback) => callback());
    }
}

function setup() {
    const sessions = new FakeEditorSessionPort();
    const live = sessions.active();
    sessions.drawInPlace(sessions.holdStill(live).still!, {
        story: sessions.importer(live).prepare(story("live story")),
        hostRegistrations: HostIconRegistrations.none(),
    });
    live.iconCatalog.registerByHost("Kept", "<kept/>");
    const rendering = new FakeVisualRenderingPort();
    const exports = new VisualExportService(sessions, rendering);
    const captures = () =>
        sessions.sessions.filter((session) => session !== live);
    return { sessions, live, rendering, exports, captures };
}

describe("VisualExportService", () => {
    describe("SVG", () => {
        it("renders the live story from a captured session, which it disposes afterwards", async () => {
            const { live, rendering, exports, captures } = setup();

            const svg = await exports.exportSVG({ includeTitle: true });

            expect(svg).toEqual({
                svg: '<svg data-session="session_2"></svg>',
                width: 340,
                height: 140,
            });
            const [capture] = captures();
            expect(rendering.rendered).toEqual([
                {
                    session: capture,
                    title: "live story",
                    options: { includeTitle: true },
                },
            ]);
            expect(capture!.story).toEqual(live.story);
            expect(capture!.iconCatalog.toDictionary().toRecord()).toEqual({
                Kept: "<kept/>",
                Person: "<svg/>",
            });
            expect(capture!.disposed).toBe(true);
            expect(live.disposed).toBe(false);
        });

        it("disposes the captured session when rendering fails", async () => {
            const { rendering, exports, captures } = setup();
            const failure = new Error("could not measure");
            rendering.failNext("renderSvg", failure);

            await expect(exports.exportSVG()).rejects.toBe(failure);

            expect(captures().map((session) => session.disposed)).toEqual([
                true,
            ]);
        });

        it("rejects, rendering nothing, when the story cannot be drawn into a session of its own", async () => {
            const { sessions, rendering, exports, captures } = setup();
            const failure = new Error("could not draw");
            sessions.failNext("drawInNewSession", failure);

            await expect(exports.exportSVG()).rejects.toBe(failure);

            expect(captures()).toEqual([]);
            expect(rendering.rendered).toEqual([]);
        });

        it("rejects once destroyed, without capturing", async () => {
            const { exports, captures } = setup();

            exports.destroy();

            await expect(exports.exportSVG()).rejects.toThrow(
                "EgonClient has been destroyed",
            );
            expect(captures()).toEqual([]);
        });
    });

    describe("PNG", () => {
        it("rasterizes a white, document-free SVG of the live story at the requested scale", async () => {
            const { rendering, exports, captures } = setup();

            const png = exports.exportPNG({
                scale: 2,
                padding: 10,
                includeDescription: true,
            });
            rendering.finishRasters();

            await expect(png).resolves.toEqual({
                bytes: Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]),
                width: 640,
                height: 240,
            });
            expect(rendering.rendered[0]!.options).toEqual({
                padding: 10,
                background: "white",
                includeTitle: undefined,
                includeDescription: true,
                embedDocument: false,
            });
            expect(captures()[0]!.disposed).toBe(true);
        });

        it("keeps a background the host chose", async () => {
            const { rendering, exports } = setup();

            const png = exports.exportPNG({ background: "transparent" });
            rendering.finishRasters();
            await png;

            expect(rendering.rendered[0]!.options.background).toBe(
                "transparent",
            );
        });

        it("rejects at once when the host's signal is already aborted, without capturing", async () => {
            const { exports, captures } = setup();
            const signal = new HostSignal();
            signal.abort();

            await expect(
                exports.exportPNG({ cancellation: signal }),
            ).rejects.toMatchObject({
                name: "AbortError",
                message: "The operation was aborted",
            });
            expect(captures()).toEqual([]);
            expect(signal.listeners).toBe(0);
        });

        it("rejects with an AbortError and disposes the capture when the host aborts during rasterizing", async () => {
            const { rendering, exports, captures } = setup();
            const signal = new HostSignal();

            const png = exports.exportPNG({ cancellation: signal });
            signal.abort();

            await expect(png).rejects.toMatchObject({ name: "AbortError" });
            expect(rendering.pendingRasters).toBe(0);
            expect(captures()[0]!.disposed).toBe(true);
            expect(signal.listeners).toBe(0);
        });

        it("cancels every pending export when the work it belongs to is invalidated", async () => {
            const { rendering, exports, captures } = setup();
            const first = exports.exportPNG();
            const second = exports.exportPNG();

            exports.abortPending();

            await expect(first).rejects.toMatchObject({ name: "AbortError" });
            await expect(second).rejects.toMatchObject({ name: "AbortError" });
            expect(rendering.pendingRasters).toBe(0);
            expect(captures().every((session) => session.disposed)).toBe(true);
        });

        it("cancels pending exports when destroyed", async () => {
            const { exports } = setup();
            const png = exports.exportPNG();

            exports.destroy();

            await expect(png).rejects.toMatchObject({ name: "AbortError" });
        });

        it("forgets an export that finished, so invalidating work no longer cancels it", async () => {
            const { rendering, exports } = setup();
            const signal = new HostSignal();
            const png = exports.exportPNG({ cancellation: signal });
            rendering.finishRasters();
            await png;

            exports.abortPending();

            expect(rendering.cancellations[0]!.aborted).toBe(false);
            expect(signal.listeners).toBe(0);
        });

        it("rejects and releases the host's signal when the capture fails", async () => {
            const { sessions, exports } = setup();
            const failure = new Error("could not capture");
            sessions.failNext("drawInNewSession", failure);
            const signal = new HostSignal();

            await expect(
                exports.exportPNG({ cancellation: signal }),
            ).rejects.toBe(failure);
            expect(signal.listeners).toBe(0);
        });

        it("rejects, disposes the capture and releases the host's signal when rendering fails", async () => {
            const { rendering, exports, captures } = setup();
            const failure = new Error("could not measure");
            rendering.failNext("renderSvg", failure);
            const signal = new HostSignal();

            await expect(
                exports.exportPNG({ cancellation: signal }),
            ).rejects.toBe(failure);
            expect(captures()[0]!.disposed).toBe(true);
            expect(signal.listeners).toBe(0);
        });

        it("rejects, disposes the capture, releases the host's signal and forgets the export when rasterizing rejects", async () => {
            const { rendering, exports, captures } = setup();
            const failure = new Error("no canvas");
            rendering.failNext("rasterizePng", failure);
            const signal = new HostSignal();

            await expect(
                exports.exportPNG({ cancellation: signal }),
            ).rejects.toBe(failure);
            exports.abortPending();

            expect(captures()[0]!.disposed).toBe(true);
            expect(signal.listeners).toBe(0);
            expect(rendering.cancellations[0]!.aborted).toBe(false);
        });

        it("rejects a scale the renderer refuses and disposes the capture", async () => {
            const { exports, captures } = setup();

            await expect(exports.exportPNG({ scale: 0 })).rejects.toThrow(
                RangeError,
            );
            expect(captures()[0]!.disposed).toBe(true);
        });

        it("rejects once destroyed", async () => {
            const { exports } = setup();
            exports.destroy();

            await expect(exports.exportPNG()).rejects.toThrow(
                "EgonClient has been destroyed",
            );
        });
    });
});
