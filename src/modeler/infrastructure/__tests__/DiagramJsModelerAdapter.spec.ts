import {
    describe,
    it,
    expect,
    beforeEach,
    afterEach,
    vi,
    type Mock,
} from "vitest";

import { createRecordingEventBus } from "./helpers/createRecordingEventBus";

function createMockDiagramServices() {
    const mockEventBus = createRecordingEventBus();

    const mockCanvas = {
        viewbox: vi
            .fn()
            .mockReturnValue({ x: 0, y: 0, width: 100, height: 100 }),
        // `isBackground` keys off the implicit root's id prefix.
        getRootElement: vi
            .fn()
            .mockReturnValue({ id: "__implicitroot_0", children: [] }),
        zoom: vi.fn(),
    };

    const mockAlignToOrigin = {
        align: vi.fn(),
    };
    const mockColorPickerCoordinator = {
        preview: vi.fn(),
        confirm: vi.fn(),
        cancel: vi.fn(),
        cancelActive: vi.fn(),
    };

    const get = vi.fn((serviceName: string) => {
        switch (serviceName) {
            case "eventBus":
                return mockEventBus;
            case "canvas":
                return mockCanvas;
            case "alignToOrigin":
                return mockAlignToOrigin;
            case "domainStoryColorPickerCoordinator":
                return mockColorPickerCoordinator;
            default:
                return {};
        }
    });

    return {
        get,
        destroy: vi.fn(),
        mockEventBus,
        mockCanvas,
        mockAlignToOrigin,
        mockColorPickerCoordinator,
    };
}

let services: ReturnType<typeof createMockDiagramServices>;

// Captured so cases can pin DI config keys the compiler cannot check.
let diagramOptions: Record<string, any>[] = [];
let canvasContainers: HTMLElement[] = [];

// jsdom has no SVG canvas, so `new Diagram(...)` returns a stub injector.
vi.mock("diagram-js", () => ({
    default: vi.fn(function (options: Record<string, any>) {
        diagramOptions.push(options);
        const canvasContainer = document.createElement("div");
        canvasContainer.className = "djs-container";
        options["canvas"].container.appendChild(canvasContainer);
        canvasContainers.push(canvasContainer);
        return {
            get: (name: string) =>
                name === "canvas"
                    ? {
                          ...services.mockCanvas,
                          getContainer: () => canvasContainer,
                      }
                    : services.get(name),
            destroy: () => services.destroy(),
        };
    }),
}));

import { DiagramJsModelerAdapter } from "../DiagramJsModelerAdapter";

const ICON_STYLE_SELECTOR = "[data-egon-icons-css]";

describe("DiagramJsModelerAdapter", () => {
    let adapter: DiagramJsModelerAdapter;
    let container: HTMLElement;

    beforeEach(() => {
        services = createMockDiagramServices();
        diagramOptions = [];
        canvasContainers = [];
        container = document.createElement("div");
        adapter = new DiagramJsModelerAdapter(container, "100%", "100%");
    });

    afterEach(() => {
        vi.clearAllMocks();
        vi.useRealTimers();
    });

    describe("viewport projection", () => {
        it("returns a fresh four-field viewport without leaking the canvas viewbox", () => {
            const internalViewbox = {
                x: 10,
                y: 20,
                width: 300,
                height: 200,
                scale: 2,
                inner: { x: 1, y: 2, width: 3, height: 4 },
                outer: { x: 5, y: 6, width: 7, height: 8 },
            };
            services.mockCanvas.viewbox.mockReturnValue(internalViewbox);

            const viewport = adapter.getViewport();

            expect(JSON.parse(JSON.stringify(viewport))).toEqual({
                x: 10,
                y: 20,
                width: 300,
                height: 200,
            });
            expect(viewport).not.toBe(internalViewbox);

            viewport.x = 999;
            expect(internalViewbox.x).toBe(10);
        });
    });

    describe("alignToOrigin", () => {
        it("should call align() on the alignToOrigin service", () => {
            adapter.alignToOrigin();

            expect(services.mockAlignToOrigin.align).toHaveBeenCalledTimes(1);
        });
    });

    describe("fitToScreen", () => {
        it("should align first, then fit the viewport to the origin", () => {
            adapter.fitToScreen();

            expect(services.mockAlignToOrigin.align).toHaveBeenCalledTimes(1);
            expect(services.mockCanvas.zoom).toHaveBeenCalledWith(
                "fit-viewport",
                { x: 0, y: 0 },
            );
        });

        it("should align before fitting so contents are positive when fit", () => {
            adapter.fitToScreen();

            const alignOrder = (services.mockAlignToOrigin.align as Mock).mock
                .invocationCallOrder[0];
            const zoomOrder = (services.mockCanvas.zoom as Mock).mock
                .invocationCallOrder[0];
            expect(alignOrder).toBeLessThan(zoomOrder);
        });
    });

    describe("color picker bridge", () => {
        it("routes confirmation and cancellation to the coordinator", () => {
            services.mockColorPickerCoordinator.confirm.mockReturnValue(true);
            services.mockColorPickerCoordinator.cancel.mockReturnValue(true);

            expect(adapter.confirmPickedColor("request-1", "#222222")).toBe(
                true,
            );
            expect(adapter.cancelColorPicker("request-1")).toBe(true);
        });

        it("returns false without reaching the coordinator after destroy", () => {
            adapter.destroy();

            expect(adapter.confirmPickedColor("request-1", "#222222")).toBe(
                false,
            );
            expect(adapter.cancelColorPicker("request-1")).toBe(false);
            expect(
                services.mockColorPickerCoordinator.confirm,
            ).not.toHaveBeenCalled();
        });
    });

    describe("host subscriptions (ADR API-2)", () => {
        type Subscribe = (
            adapter: DiagramJsModelerAdapter,
            callback: () => void,
        ) => void;

        it.each<[string, Subscribe, Subscribe, string, unknown]>([
            [
                "story.changed",
                (target, callback) => target.onStoryChanged(callback),
                (target, callback) => target.offStoryChanged(callback),
                "commandStack.changed",
                {},
            ],
            [
                "viewport.changed",
                (target, callback) => target.onViewportChanged(callback),
                (target, callback) => target.offViewportChanged(callback),
                "canvas.viewbox.changed",
                { viewbox: { x: 1, y: 2, width: 3, height: 4 } },
            ],
            [
                "import.repaired",
                (target, callback) => target.onImportRepaired(callback),
                (target, callback) => target.offImportRepaired(callback),
                "dst.import.repaired",
                { removedConnections: [{ id: "connection_1" }] },
            ],
            [
                "colorPicker.requested",
                (target, callback) => target.onColorPickerRequested(callback),
                (target, callback) => target.offColorPickerRequested(callback),
                "dst.colorPicker.requested",
                { requestId: "request-1", elementIds: [], color: "#000000" },
            ],
            [
                "colorPicker.closed",
                (target, callback) => target.onColorPickerClosed(callback),
                (target, callback) => target.offColorPickerClosed(callback),
                "dst.colorPicker.closed",
                { requestId: "request-1" },
            ],
        ])(
            "delivers %s once per subscription and nothing after off()",
            (_hostEvent, subscribe, unsubscribe, editorEvent, payload) => {
                vi.useFakeTimers();
                const callback = vi.fn();
                const fireAndWaitOutTheWindow = () => {
                    services.mockEventBus.fire(editorEvent, payload);
                    vi.runAllTimers();
                };

                subscribe(adapter, callback);
                subscribe(adapter, callback);
                fireAndWaitOutTheWindow();
                expect(callback).toHaveBeenCalledTimes(1);

                unsubscribe(adapter, callback);
                fireAndWaitOutTheWindow();
                expect(callback).toHaveBeenCalledTimes(1);
            },
        );
    });

    describe("destroy", () => {
        it("removes the style node it injected, leaving the container empty", () => {
            expect(container.querySelector(ICON_STYLE_SELECTOR)).not.toBeNull();

            adapter.destroy();

            expect(container.children.length).toBe(0);
        });

        it("destroys the diagram", () => {
            adapter.destroy();

            expect(services.destroy).toHaveBeenCalledTimes(1);
        });
    });

    describe("icon stylesheet wiring", () => {
        it("hands its style node and canvas scope to the icon stylesheet adapter", () => {
            // Pins the DI key; IconCssInjector's `$inject` string is unchecked.
            const config = diagramOptions[0]!["domainStoryIconStyleSheet"];
            expect(config.styleElement).toBe(
                container.querySelector(ICON_STYLE_SELECTOR),
            );
            expect(config.scopeId).toEqual(expect.any(String));
            expect(config.scopeId).not.toBe("");
            expect(
                canvasContainers[0]!.getAttribute("data-egon-icon-scope"),
            ).toBe(config.scopeId);
        });

        it("gives two adapters on one container two separate nodes", () => {
            const second = new DiagramJsModelerAdapter(
                container,
                "100%",
                "100%",
            );

            const nodes = container.querySelectorAll(ICON_STYLE_SELECTOR);
            expect(nodes.length).toBe(2);
            expect(
                diagramOptions[1]!["domainStoryIconStyleSheet"].styleElement,
            ).not.toBe(
                diagramOptions[0]!["domainStoryIconStyleSheet"].styleElement,
            );
            expect(
                diagramOptions[1]!["domainStoryIconStyleSheet"].scopeId,
            ).not.toBe(diagramOptions[0]!["domainStoryIconStyleSheet"].scopeId);
            expect(
                canvasContainers[1]!.getAttribute("data-egon-icon-scope"),
            ).toBe(diagramOptions[1]!["domainStoryIconStyleSheet"].scopeId);

            adapter.destroy();

            expect(container.querySelectorAll(ICON_STYLE_SELECTOR).length).toBe(
                1,
            );
            expect(container.querySelector(ICON_STYLE_SELECTOR)).toBe(
                diagramOptions[1]!["domainStoryIconStyleSheet"].styleElement,
            );

            second.destroy();
        });
    });

    describe("text renderer wiring", () => {
        it("passes the host's typography as the `textRenderer` config key", () => {
            // Pins the DI key; the renderer's `config.textRenderer` is unchecked.
            const textRenderer = { defaultStyle: { fontSize: 18 } };

            const configured = new DiagramJsModelerAdapter(
                container,
                "100%",
                "100%",
                [],
                textRenderer,
            );

            expect(diagramOptions[1]!["textRenderer"]).toBe(textRenderer);

            configured.destroy();
        });

        it("omits the key entirely when the host supplied nothing", () => {
            expect(diagramOptions[0]).not.toHaveProperty("textRenderer");
        });
    });
});
