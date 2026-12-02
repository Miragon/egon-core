import { describe, expect, it, vi } from "vitest";

import { aStory } from "../../../__tests__/builders/aStory";
import { FakeModelerPort } from "../../../__tests__/fakes/FakeModelerPort";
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
    const port = new FakeModelerPort();
    port.import(aStory().actor("shape_alice").toDocument({}));
    const errors = new RecordingErrorReporter();
    const controller = new ColorPickerController(port, provider, errors);
    const closedRequests: string[] = [];
    port.onColorPickerClosed(({ requestId }) => closedRequests.push(requestId));
    const pickedColor = () =>
        (
            port
                .export()
                .domainStory.businessObjects.find(
                    (record) =>
                        (record as { id?: string }).id === "shape_alice",
                ) as { pickedColor?: string }
        ).pickedColor;
    const openRequest = () => port.requestColor(["shape_alice"]);
    // The modeler closes a request on its own, as an import or another
    // request does (ADR EDT-2).
    const closeFromModeler = (requestId: string) =>
        port.cancelColorPicker(requestId);
    return {
        controller,
        port,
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
        const port = new FakeModelerPort();
        const setupError = new Error("closed listener failed");
        port.failNext("onColorPickerClosed", setupError);

        expect(
            () =>
                new ColorPickerController(
                    port,
                    vi.fn(),
                    new RecordingErrorReporter(),
                ),
        ).toThrow(setupError);
        expect(port.subscriberCount("colorPicker.requested")).toBe(0);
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
        subject.port.emit("colorPicker.closed", { requestId });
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
        subject.port.onColorPickerClosed(() => calls.push("cancel"));
        subject.openRequest();

        subject.controller.destroy();
        choice.resolve("#ff0000");
        await settle();

        expect(calls).toEqual(["dispose", "cancel"]);
        expect(subject.pickedColor()).toBeUndefined();
    });

    describe("against a port that fails", () => {
        function withFakePort(provider: ColorPickerProvider) {
            const port = new FakeModelerPort();
            const errors = new RecordingErrorReporter();
            return { port, errors, provider };
        }

        const pendingHandle = (dispose = vi.fn()): ColorPickerHandle => ({
            result: new Promise<string | null>(() => undefined),
            dispose,
        });

        it("reports a request listener that cannot be released while the setup rolls back", () => {
            const { port, errors } = withFakePort(vi.fn());
            const setupError = new Error("closed listener failed");
            const cleanupError = new Error("request listener stuck");
            port.failNext("onColorPickerClosed", setupError);
            port.failNext("offColorPickerRequested", cleanupError);

            expect(
                () => new ColorPickerController(port, vi.fn(), errors),
            ).toThrow(setupError);
            expect(errors.reported).toEqual([cleanupError]);
        });

        it("reports listeners it cannot release on destroy, still retires the open request, and ignores later requests", () => {
            const dispose = vi.fn();
            const provider = vi.fn(() => pendingHandle(dispose));
            const { port, errors } = withFakePort(provider);
            const controller = new ColorPickerController(
                port,
                provider,
                errors,
            );
            port.requestColor(["shape_1"]);
            const requestStuck = new Error("request listener stuck");
            const closedStuck = new Error("closed listener stuck");
            port.failNext("offColorPickerRequested", requestStuck);
            port.failNext("offColorPickerClosed", closedStuck);

            controller.destroy();
            controller.destroy();
            port.requestColor(["shape_2"]);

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
                const { port, errors } = withFakePort(provider);
                new ColorPickerController(port, provider, errors);
                const closed = vi.fn();
                port.onColorPickerClosed(closed);

                const requestId = port.requestColor(["shape_1"]);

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
            const port = new FakeModelerPort();
            const errors = new RecordingErrorReporter();
            const provider: ColorPickerProvider = (request) => {
                port.cancelColorPicker(request.requestId);
                return { dispose } as unknown as ColorPickerHandle;
            };
            new ColorPickerController(port, provider, errors);
            const closed = vi.fn();
            port.onColorPickerClosed(closed);

            port.requestColor(["shape_1"]);

            expect(dispose).toHaveBeenCalledOnce();
            expect(closed).toHaveBeenCalledOnce();
            expect(errors.reported).toEqual([
                new TypeError(
                    "ColorPickerProvider must return a ColorPickerHandle",
                ),
            ]);
        });

        it("reports a provider that closes its own request and then throws, without cancelling again", () => {
            const port = new FakeModelerPort();
            const errors = new RecordingErrorReporter();
            const failure = new Error("provider failed after closing");
            const provider: ColorPickerProvider = (request) => {
                port.cancelColorPicker(request.requestId);
                throw failure;
            };
            new ColorPickerController(port, provider, errors);
            const closed = vi.fn();
            port.onColorPickerClosed(closed);

            port.requestColor(["shape_1"]);

            expect(closed).toHaveBeenCalledOnce();
            expect(errors.reported).toEqual([failure]);
        });

        it("reports a confirmation the port rejects", async () => {
            const provider: ColorPickerProvider = () => ({
                result: Promise.resolve("#ff0000"),
                dispose: vi.fn(),
            });
            const { port, errors } = withFakePort(provider);
            new ColorPickerController(port, provider, errors);
            const failure = new Error("confirmation rejected");
            port.failNext("confirmPickedColor", failure);

            port.requestColor(["shape_1"]);
            await settle();

            expect(errors.reported).toEqual([failure]);
        });

        it("reports a cancellation the port rejects after a provider failed", () => {
            const failure = new Error("provider failed");
            const provider: ColorPickerProvider = () => {
                throw failure;
            };
            const { port, errors } = withFakePort(provider);
            new ColorPickerController(port, provider, errors);
            const cancelFailure = new Error("cancellation rejected");
            port.failNext("cancelColorPicker", cancelFailure);

            port.requestColor(["shape_1"]);

            expect(errors.reported).toEqual([cancelFailure, failure]);
        });
    });
});
