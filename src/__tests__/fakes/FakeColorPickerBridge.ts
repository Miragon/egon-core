import type {
    ColorPickerBridgePort,
    ColorPickerClosedData,
    ColorPickerRequestData,
} from "../../modeler/domain/ports/ColorPickerBridgePort";
import { FakeModelerPort } from "./FakeModelerPort";
import { InjectedFailures, Subscriptions } from "./Subscriptions";

type FakeColorPickerEvents = {
    "colorPicker.requested": (request: ColorPickerRequestData) => void;
    "colorPicker.closed": (closed: ColorPickerClosedData) => void;
};

export type FakeColorPickerEventName = keyof FakeColorPickerEvents;

/**
 * An in-memory `ColorPickerBridgePort` over the story of a `FakeModelerPort`,
 * as the diagram-js adapter bridges the picker of its own editor session
 * (ADR EDT-2):
 * - a spec opens a request with `requestColor`, as a user clicking the color
 *   action would;
 * - confirming paints the request's elements in the modeler's story and
 *   closes the request; cancelling only closes it;
 * - subscriptions follow ADR API-2, and nothing is delivered once the modeler
 *   is destroyed.
 */
export class FakeColorPickerBridge implements ColorPickerBridgePort {
    private readonly subscriptions = new Subscriptions<FakeColorPickerEvents>([
        "colorPicker.requested",
        "colorPicker.closed",
    ]);
    private readonly failures = new InjectedFailures<
        keyof ColorPickerBridgePort
    >();
    private readonly openRequests = new Map<string, readonly string[]>();
    private requestCount = 0;

    constructor(readonly modeler: FakeModelerPort = new FakeModelerPort()) {}

    // --- Spec controls ---

    /** The next call of `method` throws `error`, once. */
    failNext(method: keyof ColorPickerBridgePort, error: unknown): void {
        this.failures.failNext(method, error);
    }

    /** What the color-picker coordinator would deliver; unknown names throw. */
    emit<Name extends FakeColorPickerEventName>(
        event: Name,
        ...payload: Parameters<FakeColorPickerEvents[Name]>
    ): void {
        if (this.modeler.destroyed) return;
        this.subscriptions.emit(event, ...payload);
    }

    subscriberCount(event: FakeColorPickerEventName): number {
        return this.subscriptions.count(event);
    }

    /** A user opens the color picker on these elements; returns the request id. */
    requestColor(
        elementIds: readonly string[],
        color = "#000000",
        anchor = { x: 0, y: 0 },
    ): string {
        this.requestCount++;
        const requestId = `color_request_${this.requestCount}`;
        this.openRequests.set(requestId, [...elementIds]);
        this.emit("colorPicker.requested", {
            requestId,
            elementIds: [...elementIds],
            color,
            anchor,
        });
        return requestId;
    }

    // --- Port ---

    onColorPickerRequested(
        callback: (request: ColorPickerRequestData) => void,
    ): void {
        this.failures.throwIfArmed("onColorPickerRequested");
        this.subscriptions.add("colorPicker.requested", callback);
    }

    onColorPickerClosed(
        callback: (closed: ColorPickerClosedData) => void,
    ): void {
        this.failures.throwIfArmed("onColorPickerClosed");
        this.subscriptions.add("colorPicker.closed", callback);
    }

    offColorPickerRequested(
        callback: (request: ColorPickerRequestData) => void,
    ): void {
        this.failures.throwIfArmed("offColorPickerRequested");
        this.subscriptions.remove("colorPicker.requested", callback);
    }

    offColorPickerClosed(
        callback: (closed: ColorPickerClosedData) => void,
    ): void {
        this.failures.throwIfArmed("offColorPickerClosed");
        this.subscriptions.remove("colorPicker.closed", callback);
    }

    /** Paints the request's elements; false for a request that is not open. */
    confirmPickedColor(requestId: string, color: string): boolean {
        this.failures.throwIfArmed("confirmPickedColor");
        const elementIds = this.openRequests.get(requestId);
        if (!elementIds) return false;
        this.close(requestId);
        this.modeler.paint(elementIds, color);
        return true;
    }

    cancelColorPicker(requestId: string): boolean {
        this.failures.throwIfArmed("cancelColorPicker");
        if (!this.openRequests.has(requestId)) return false;
        this.close(requestId);
        return true;
    }

    private close(requestId: string): void {
        this.openRequests.delete(requestId);
        this.emit("colorPicker.closed", { requestId });
    }
}
