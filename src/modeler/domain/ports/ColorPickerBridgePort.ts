/** A color-picker request, scoped to one client. */
export interface ColorPickerRequestData {
    requestId: string;
    elementIds: readonly string[];
    color: string;
    anchor: { readonly x: number; readonly y: number };
}

/** Identifies the provider handle that should be retired. */
export interface ColorPickerClosedData {
    requestId: string;
}

/**
 * The internal bridge between the color-picker coordinator of the editor
 * session and the per-client controller that runs a `ColorPickerProvider`
 * (ADR EDT-2). It is not exported from the package entry, so a host test
 * double never implements it (ADR API-1).
 */
export interface ColorPickerBridgePort {
    /** Synchronous; the controller bridges the provider lifecycle with them. */
    onColorPickerRequested(
        callback: (request: ColorPickerRequestData) => void,
    ): void;
    onColorPickerClosed(
        callback: (closed: ColorPickerClosedData) => void,
    ): void;
    offColorPickerRequested(
        callback: (request: ColorPickerRequestData) => void,
    ): void;
    offColorPickerClosed(
        callback: (closed: ColorPickerClosedData) => void,
    ): void;

    /** False when the request is no longer open, so the color is not applied. */
    confirmPickedColor(requestId: string, color: string): boolean;
    cancelColorPicker(requestId: string): boolean;
}
