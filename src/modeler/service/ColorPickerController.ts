import type {
    ColorPickerBridgePort,
    ColorPickerRequestData,
    ErrorReporter,
} from "../domain/ports";
import type {
    ColorPickerHandle,
    ColorPickerProvider,
} from "./ColorPickerProvider";
import { isSupportedColor } from "../../shared/domain/colorConverter";

interface ActiveProviderRequest {
    readonly requestId: string;
    readonly abortController: AbortController;
    handle?: ColorPickerHandle;
    disposed: boolean;
}

/** Owns one provider lifecycle and bridges its final result to the coordinator. */
export class ColorPickerController {
    private active?: ActiveProviderRequest;
    private destroyed = false;

    constructor(
        private readonly bridge: ColorPickerBridgePort,
        private readonly provider: ColorPickerProvider,
        private readonly errors: ErrorReporter,
    ) {
        bridge.onColorPickerRequested(this.onRequested);
        try {
            bridge.onColorPickerClosed(this.onClosed);
        } catch (error) {
            try {
                bridge.offColorPickerRequested(this.onRequested);
            } catch (cleanupError) {
                this.errors.report(cleanupError);
            }
            throw error;
        }
    }

    /** Dispose provider resources before the session behind the bridge is torn down. */
    destroy(): void {
        if (this.destroyed) return;
        this.destroyed = true;
        try {
            this.bridge.offColorPickerRequested(this.onRequested);
        } catch (error) {
            this.errors.report(error);
        }
        try {
            this.bridge.offColorPickerClosed(this.onClosed);
        } catch (error) {
            this.errors.report(error);
        }

        const request = this.active;
        if (!request) return;
        this.retire(request);
        this.cancelCoordinator(request.requestId);
    }

    private readonly onRequested = (request: ColorPickerRequestData): void => {
        if (this.destroyed) return;

        // Defensive against a bridge that publishes a new request before
        // closing the previous one; the diagram coordinator closes it first.
        if (this.active) this.retire(this.active);

        const active: ActiveProviderRequest = {
            requestId: request.requestId,
            abortController: new AbortController(),
            disposed: false,
        };
        this.active = active;

        let handle: ColorPickerHandle;
        try {
            handle = this.provider({
                requestId: request.requestId,
                elementIds: [...request.elementIds],
                color: request.color,
                anchor: { ...request.anchor },
                signal: active.abortController.signal,
            });
            active.handle = handle;
            if (
                !handle ||
                typeof handle.dispose !== "function" ||
                !handle.result ||
                typeof handle.result.then !== "function"
            ) {
                throw new TypeError(
                    "ColorPickerProvider must return a ColorPickerHandle",
                );
            }
        } catch (error) {
            // A provider may reentrantly close this request while opening. Only
            // cancel the coordinator if this is still the current request.
            if (this.active === active) {
                this.retire(active);
                this.cancelCoordinator(active.requestId);
            } else if (active.handle) {
                this.disposeHandle(active);
            }
            this.errors.report(error);
            return;
        }

        // A synchronous provider can trigger request invalidation before it
        // returns its handle. It still owns that handle exactly once.
        if (this.active !== active) {
            this.disposeHandle(active);
            return;
        }

        Promise.resolve(handle.result).then(
            (result) => this.settle(active, result),
            (error) => {
                this.errors.report(error);
                this.settle(active, null);
            },
        );
    };

    private readonly onClosed = ({
        requestId,
    }: {
        requestId: string;
    }): void => {
        if (this.active?.requestId === requestId) {
            this.retire(this.active);
        }
    };

    private settle(
        request: ActiveProviderRequest,
        result: string | null,
    ): void {
        if (this.destroyed || this.active !== request) return;

        const shouldConfirm =
            typeof result === "string" && isSupportedColor(result);
        this.retire(request);

        try {
            if (shouldConfirm) {
                this.bridge.confirmPickedColor(request.requestId, result);
            } else {
                this.bridge.cancelColorPicker(request.requestId);
            }
        } catch (error) {
            this.errors.report(error);
        }
    }

    private retire(request: ActiveProviderRequest): void {
        if (this.active === request) this.active = undefined;
        if (!request.abortController.signal.aborted) {
            try {
                request.abortController.abort();
            } catch (error) {
                this.errors.report(error);
            }
        }
        this.disposeHandle(request);
    }

    private disposeHandle(request: ActiveProviderRequest): void {
        if (request.disposed || !request.handle) return;
        request.disposed = true;
        try {
            request.handle.dispose();
        } catch (error) {
            this.errors.report(error);
        }
    }

    private cancelCoordinator(requestId: string): void {
        try {
            this.bridge.cancelColorPicker(requestId);
        } catch (error) {
            this.errors.report(error);
        }
    }
}
