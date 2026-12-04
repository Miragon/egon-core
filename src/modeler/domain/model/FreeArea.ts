import type { ViewportData } from "./Viewport";

/** px a host's chrome covers along each edge of the canvas container. */
interface FreeAreaInsetsData {
    top: number;
    right: number;
    bottom: number;
    left: number;
}

/** A size in screen px. */
export interface AreaSize {
    width: number;
    height: number;
}

/** A box in diagram coordinates. */
export interface ContentBoundsData {
    x: number;
    y: number;
    width: number;
    height: number;
}

type InsetSide = keyof FreeAreaInsetsData;

/**
 * The insets a host's chrome covers, each a finite, non-negative number of
 * px. Only `read` makes one, so the fit never sees an inset that breaks this.
 */
export class FreeAreaInsets implements FreeAreaInsetsData {
    private constructor(
        readonly top: number,
        readonly right: number,
        readonly bottom: number,
        readonly left: number,
    ) {
        Object.freeze(this);
    }

    /**
     * Reads the insets an untyped host hands over. A side that is not a
     * finite, non-negative number counts as no inset, so a bad value from
     * the host never makes the fit throw after an import has committed.
     */
    static read(value: unknown): FreeAreaInsets {
        // A primitive has none of the four sides, so it reads as no insets.
        const record = (value ?? {}) as Partial<Record<InsetSide, unknown>>;
        return new FreeAreaInsets(
            insetOrZero(record.top),
            insetOrZero(record.right),
            insetOrZero(record.bottom),
            insetOrZero(record.left),
        );
    }
}

function insetOrZero(value: unknown): number {
    return Number.isFinite(value) ? Math.max(0, value as number) : 0;
}

/**
 * A container without width or height, such as a hidden one, has nothing to
 * fit into: any fit would divide by its zero size.
 */
export function canFitInto(container: AreaSize): boolean {
    return container.width > 0 && container.height > 0;
}

/**
 * The viewbox that shows the content centred in the free rectangle the
 * insets leave in the container, scaled down to fit but never zoomed in, as
 * diagram-js's own `fit-viewport` does for the whole container. Insets that
 * leave no free width or height count as none: the content still fits into
 * the whole container. A container without width or height has no fit.
 */
export function fitIntoFreeArea(
    container: AreaSize,
    insets: FreeAreaInsets,
    content: ContentBoundsData,
): ViewportData | undefined {
    if (!canFitInto(container)) {
        return undefined;
    }
    const free = freeRectangle(container, insets);
    const scale = Math.min(
        1,
        free.width / content.width,
        free.height / content.height,
    );
    const freeCenterX = free.x + free.width / 2;
    const freeCenterY = free.y + free.height / 2;
    return {
        x: content.x + content.width / 2 - freeCenterX / scale,
        y: content.y + content.height / 2 - freeCenterY / scale,
        width: container.width / scale,
        height: container.height / scale,
    };
}

/** A rectangle in screen px from the container's top left corner. */
interface ScreenRectangle {
    x: number;
    y: number;
    width: number;
    height: number;
}

function freeRectangle(
    container: AreaSize,
    insets: FreeAreaInsets,
): ScreenRectangle {
    const width = container.width - insets.left - insets.right;
    const height = container.height - insets.top - insets.bottom;
    if (width <= 0 || height <= 0) {
        return { x: 0, y: 0, ...container };
    }
    return { x: insets.left, y: insets.top, width, height };
}
