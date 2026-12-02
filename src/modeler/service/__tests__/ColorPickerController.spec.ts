import { describe, expect, it, vi } from "vitest";

import { aStory } from "../../../__tests__/builders/aStory";
import { FakeColorPickerBridge } from "../../../__tests__/fakes/FakeColorPickerBridge";
import { RecordingErrorReporter } from "../../../__tests__/fakes/RecordingErrorReporter";
import type {
    ColorPickerHandle,
    ColorPickerProvider,
} from "../ColorPickerProvider";
import { ColorPickerController } from "../ColorPickerController";

function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<T>((done, fail) => {
        resolve = done;
        reject = fail;
    });
    return { promise, resolve, reject };
}

function setup(provider: ColorPickerProvider) {
    const bridge = new FakeColorPickerBridge();
    bridge.modeler.import(aStory().actor("shape_alice").toDocument({}));
    const errors = new RecordingErrorReporter();
    const controller = new ColorPickerController(bridge, provider, errors);
    const closedRequests: string[] = [];
    bridge.onColorPickerClosed(({ requestId }) =>
        closedRequests.push(requestId),
    );
    const pickedColor = () =>
        (
            bridge.modeler
                .export()
                .domainStory.businessObjects.find(
                    (record) =>
                        (record as { id?: string }).id === "shape_alice",
                ) as { pickedColor?: string }
        ).pickedColor;
    const openRequest = () => bridge.requestColor(["shape_alice"]);
    // The modeler closes a request on its own, as an import or another
    // request does (ADR EDT-2).
    const closeFromModeler = (requestId: string) =>
        bridge.cancelColorPicker(requestId);
    return {
        controller,
        bridge,
        errors,
        closedRequests,
        pickedColor,
        openRequest,
        closeFromModeler,
    };
}

async function settle(): Promise<void> {
    await Promise.resolve();
    await Promise.resolve();
}

describe("ColorPickerController", () => {
    it("releases its request listener when the closed listener cannot be installed", () => {
        const bridge = new FakeColorPickerBridge();
        const setupError = new Error("closed listener failed");
        bridge.failNext("onColorPickerClosed", setupError);

        expect(
            () =>
                new ColorPickerController(
                    bridge,
                    vi.fn(),
                    new RecordingErrorReporter(),
                ),
        ).toThrow(setupError);
        expect(bridge.subscriberCount("colorPicker.requested")).toBe(0);
    });

    it.each([
        "#abc",
        "#abcd",
        "#aabbcc",
        "#aabbcc80",
        "rgb(1, 2, 255)",
        "rgba(1, 2, 3, .5)",
    ])("confirms supported provider result %s", async (color) => {
        const choice = deferred<string | null>();
        const dispose = vi.fn();
        const subject = setup(() => ({ result: choice.promise, dispose }));
        const requestId = subject.openRequest();

        choice.resolve(color);
        await settle();

        expect(subject.pickedColor()).toBe(color);
        expect(subject.closedRequests).toEqual([requestId]);
        expect(dispose).toHaveBeenCalledTimes(1);
    });

    it.each([
        null,
        "red",
        " #fff",
        "#12345",
        "rgb(256, 0, 0)",
        "rgba(1, 2, 3, 2)",
    ])("cancels unsupported provider result %s", async (color) => {
        const choice = deferred<string | null>();
        const subject = setup(() => ({
            result: choice.promise,
            dispose: vi.fn(),
        }));
        const requestId = subject.openRequest();

        choice.resolve(color);
        await settle();

        expect(subject.pickedColor()).toBeUndefined();
        expect(subject.closedRequests).toEqual([requestId]);
    });

    it("aborts, disposes exactly once, and ignores a late result after closure", async () => {
        const choice = deferred<string | null>();
        const dispose = vi.fn();
        let signal: AbortSignal | undefined;
        const subject = setup((request) => {
            signal = request.signal;
            return { result: choice.promise, dispose };
        });
        const requestId = subject.openRequest();

        subject.closeFromModeler(requestId);
        subject.bridge.emit("colorPicker.closed", { requestId });
        choice.resolve("#ff0000");
        await settle();

        expect(signal?.aborted).toBe(true);
        expect(dispose).toHaveBeenCalledTimes(1);
        expect(subject.pickedColor()).toBeUndefined();
        expect(subject.errors.reported).toEqual([]);
    });

    it("retires a provider handle before opening a replacement request", () => {
        const calls: string[] = [];
        const subject = setup((request) => ({
            result: new Promise<string | null>(() => undefined),
            dispose: () => calls.push(`dispose:${request.requestId}`),
        }));

        const first = subject.openRequest();
        subject.openRequest();

        expect(calls).toEqual([`dispose:${first}`]);
    });

    it("cleans up a handle returned after reentrant closure", () => {
        const dispose = vi.fn();
        const subject = setup((request) => {
            subject.closeFromModeler(request.requestId);
            return {
                result: new Promise<string | null>(() => undefined),
                dispose,
            };
        });

        subject.openRequest();
        expect(dispose).toHaveBeenCalledTimes(1);
    });

    it("cancels and reports synchronous provider failures", () => {
        const failure = new Error("provider failed");
        const subject = setup(() => {
            throw failure;
        });

        const requestId = subject.openRequest();

        expect(subject.closedRequests).toEqual([requestId]);
        expect(subject.errors.reported).toEqual([failure]);
    });

    it("cancels and reports rejected results while containing disposal errors", async () => {
        const choice = deferred<string | null>();
        const rejection = new Error("result failed");
        const cleanup = new Error("cleanup failed");
        const handle: ColorPickerHandle = {
            result: choice.promise,
            dispose: () => {
                throw cleanup;
            },
        };
        const subject = setup(() => handle);
        const requestId = subject.openRequest();

        choice.reject(rejection);
        await settle();

        expect(subject.closedRequests).toEqual([requestId]);
        expect(subject.pickedColor()).toBeUndefined();
        expect(subject.errors.reported).toEqual([rejection, cleanup]);
    });

    it("destroys provider resources before cancelling and ignores late results", async () => {
        const calls: string[] = [];
        const choice = deferred<string | null>();
        const subject = setup(() => ({
            result: choice.promise,
            dispose: () => calls.push("dispose"),
        }));
        subject.bridge.onColorPickerClosed(() => calls.push("cancel"));
        subject.openRequest();

        subject.controller.destroy();
        choice.resolve("#ff0000");
        await settle();

        expect(calls).toEqual(["dispose", "cancel"]);
        expect(subject.pickedColor()).toBeUndefined();
    });

    describe("against a bridge that fails", () => {
        function withFakeBridge(provider: ColorPickerProvider) {
            const bridge = new FakeColorPickerBridge();
            const errors = new RecordingErrorReporter();
            return { bridge, errors, provider };
        }

        const pendingHandle = (dispose = vi.fn()): ColorPickerHandle => ({
            result: new Promise<string | null>(() => undefined),
            dispose,
        });

        it("reports a request listener that cannot be released while the setup rolls back", () => {
            const { bridge, errors } = withFakeBridge(vi.fn());
            const setupError = new Error("closed listener failed");
            const cleanupError = new Error("request listener stuck");
            bridge.failNext("onColorPickerClosed", setupError);
            bridge.failNext("offColorPickerRequested", cleanupError);

            expect(
                () => new ColorPickerController(bridge, vi.fn(), errors),
            ).toThrow(setupError);
            expect(errors.reported).toEqual([cleanupError]);
        });

        it("reports listeners it cannot release on destroy, still retires the open request, and ignores later requests", () => {
            const dispose = vi.fn();
            const provider = vi.fn(() => pendingHandle(dispose));
            const { bridge, errors } = withFakeBridge(provider);
            const controller = new ColorPickerController(
                bridge,
                provider,
                errors,
            );
            bridge.requestColor(["shape_1"]);
            const requestStuck = new Error("request listener stuck");
            const closedStuck = new Error("closed listener stuck");
            bridge.failNext("offColorPickerRequested", requestStuck);
            bridge.failNext("offColorPickerClosed", closedStuck);

            controller.destroy();
            controller.destroy();
            bridge.requestColor(["shape_2"]);

            expect(errors.reported).toEqual([requestStuck, closedStuck]);
            expect(dispose).toHaveBeenCalledOnce();
            expect(provider).toHaveBeenCalledOnce();
        });

        it.each<[string, unknown]>([
            ["nothing", undefined],
            [
                "an object without a dispose function",
                { result: Promise.resolve(null) },
            ],
            [
                "a result that is no promise",
                { result: "#000000", dispose: vi.fn() },
            ],
        ])(
            "cancels and reports a provider that returns %s",
            (_case, returned) => {
                const provider = (() => returned) as ColorPickerProvider;
                const { bridge, errors } = withFakeBridge(provider);
                new ColorPickerController(bridge, provider, errors);
                const closed = vi.fn();
                bridge.onColorPickerClosed(closed);

                const requestId = bridge.requestColor(["shape_1"]);

                // A handle without a dispose function also fails its disposal,
                // which is reported on its own.
                expect(errors.reported).toContainEqual(
                    new TypeError(
                        "ColorPickerProvider must return a ColorPickerHandle",
                    ),
                );
                expect(closed).toHaveBeenCalledWith({ requestId });
            },
        );

        it("disposes the handle once, without cancelling again, when a provider closes its own request and returns an invalid handle", () => {
            const dispose = vi.fn();
            const bridge = new FakeColorPickerBridge();
            const errors = new RecordingErrorReporter();
            const provider: ColorPickerProvider = (request) => {
                bridge.cancelColorPicker(request.requestId);
                return { dispose } as unknown as ColorPickerHandle;
            };
            new ColorPickerController(bridge, provider, errors);
            const closed = vi.fn();
            bridge.onColorPickerClosed(closed);

            bridge.requestColor(["shape_1"]);

            expect(dispose).toHaveBeenCalledOnce();
            expect(closed).toHaveBeenCalledOnce();
            expect(errors.reported).toEqual([
                new TypeError(
                    "ColorPickerProvider must return a ColorPickerHandle",
                ),
            ]);
        });

        it("reports a provider that closes its own request and then throws, without cancelling again", () => {
            const bridge = new FakeColorPickerBridge();
            const errors = new RecordingErrorReporter();
            const failure = new Error("provider failed after closing");
            const provider: ColorPickerProvider = (request) => {
                bridge.cancelColorPicker(request.requestId);
                throw failure;
            };
            new ColorPickerController(bridge, provider, errors);
            const closed = vi.fn();
            bridge.onColorPickerClosed(closed);

            bridge.requestColor(["shape_1"]);

            expect(closed).toHaveBeenCalledOnce();
            expect(errors.reported).toEqual([failure]);
        });

        it("reports a confirmation the bridge rejects", async () => {
            const provider: ColorPickerProvider = () => ({
                result: Promise.resolve("#ff0000"),
                dispose: vi.fn(),
            });
            const { bridge, errors } = withFakeBridge(provider);
            new ColorPickerController(bridge, provider, errors);
            const failure = new Error("confirmation rejected");
            bridge.failNext("confirmPickedColor", failure);

            bridge.requestColor(["shape_1"]);
            await settle();

            expect(errors.reported).toEqual([failure]);
        });

        it("reports a cancellation the bridge rejects after a provider failed", () => {
            const failure = new Error("provider failed");
            const provider: ColorPickerProvider = () => {
                throw failure;
            };
            const { bridge, errors } = withFakeBridge(provider);
            new ColorPickerController(bridge, provider, errors);
            const cancelFailure = new Error("cancellation rejected");
            bridge.failNext("cancelColorPicker", cancelFailure);

            bridge.requestColor(["shape_1"]);

            expect(errors.reported).toEqual([cancelFailure, failure]);
        });
    });
});
