/** Immutable value object for the visible area of the canvas. */
export class Viewport {
    constructor(
        readonly x: number,
        readonly y: number,
        readonly width: number,
        readonly height: number,
    ) {
        Object.freeze(this);
    }

    equals(other: Viewport): boolean {
        return (
            this.x === other.x &&
            this.y === other.y &&
            this.width === other.width &&
            this.height === other.height
        );
    }

    toPlainObject(): ViewportData {
        return { x: this.x, y: this.y, width: this.width, height: this.height };
    }

    static fromPlainObject(data: ViewportData): Viewport {
        return new Viewport(data.x, data.y, data.width, data.height);
    }

    /**
     * Reads the opaque view state a collaborative-modeler host hands back. It
     * is what `toPlainObject()` gave, possibly with the extra fields of a
     * diagram-js viewbox, so anything else is a host error.
     */
    static fromViewState(state: unknown): Viewport {
        const record = (state ?? {}) as Partial<
            Record<keyof ViewportData, unknown>
        >;
        if (!Viewport.isShowable(record)) {
            throw new TypeError(
                "A view state is { x, y, width, height } with finite numbers and a positive width and height",
            );
        }
        return new Viewport(record.x, record.y, record.width, record.height);
    }

    /**
     * Whether a canvas can show this box: a finite position and a positive,
     * finite size. A box without an area would give the canvas a zero or
     * non-finite zoom.
     */
    static isShowable(
        record: Partial<Record<keyof ViewportData, unknown>>,
    ): record is ViewportData {
        const { x, y, width, height } = record;
        return (
            isFiniteNumber(x) &&
            isFiniteNumber(y) &&
            isFiniteNumber(width) &&
            isFiniteNumber(height) &&
            width > 0 &&
            height > 0
        );
    }
}

function isFiniteNumber(value: unknown): value is number {
    return Number.isFinite(value);
}

/**
 * Adapter outputs are fresh objects with exactly these four fields, even when
 * the canvas viewbox has more.
 */
export interface ViewportData {
    x: number;
    y: number;
    width: number;
    height: number;
}
