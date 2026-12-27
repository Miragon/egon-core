import { Viewport, type ViewportData } from "./Viewport";

/** What the canvas must do now, so it shows the view the keeper holds. */
export type ViewportDecision =
    | ShownView
    | {
          readonly kind: "fit";
          /** What to do instead when the story is too large for a fit. */
          readonly otherwise: ShownView;
      };

/** Which view the canvas must show, if it must show another one at all. */
type ShownView =
    | { readonly kind: "none" }
    | { readonly kind: "show"; readonly viewport: ViewportData };

const NOTHING: ShownView = Object.freeze({ kind: "none" });

/**
 * The size a canvas is laid out at while its container has none. A host that
 * reads the view of a canvas that never had a size gets the view from the
 * origin at scale 1 in a canvas this large.
 */
export const FALLBACK_CANVAS_SIZE: {
    readonly width: number;
    readonly height: number;
} = Object.freeze({ width: 1024, height: 768 });

/**
 * The view of one editor session's canvas, also while the canvas has no size
 * because its container is hidden or not in the document. A canvas without a
 * size cannot show a view: its zoom would come out as zero or not finite. So
 * the keeper never lets such a view through. It keeps the last good view and
 * decides what to show once the canvas has a size again.
 *
 * A canvas counts as without a size until it reports one. Nothing is kept
 * until the canvas reports a size, a viewport is requested or the user
 * navigates, so a session that never showed anything hands no view on.
 */
export class ViewportKeeper {
    private kept: Viewport | undefined;
    private waiting: "nothing" | "view" | "fit" = "nothing";
    private sized = false;

    /**
     * The canvas changed size. `measured` is the box it shows now, or
     * `undefined` when it has no size.
     */
    canvasResized(measured: ViewportData | undefined): ViewportDecision {
        if (!isShowable(measured)) {
            this.sized = false;
            if (this.waiting === "nothing" && this.kept) this.waiting = "view";
            return NOTHING;
        }
        this.sized = true;
        const waiting = this.waiting;
        this.waiting = "nothing";
        if (waiting === "fit") {
            const otherwise = this.kept ? show(this.kept) : NOTHING;
            this.kept ??= Viewport.fromPlainObject(measured);
            return { kind: "fit", otherwise };
        }
        if (waiting === "view" && this.kept) return show(this.kept);
        // The canvas keeps its zoom and position on a resize, so the box it
        // shows now is the view.
        this.kept = Viewport.fromPlainObject(measured);
        return NOTHING;
    }

    /** The user scrolled or zoomed, or a fit was shown. */
    canvasNavigated(measured: ViewportData | undefined): void {
        if (this.sized && isShowable(measured)) {
            this.kept = Viewport.fromPlainObject(measured);
        }
    }

    /** Throws a `TypeError` for a viewport without an area. */
    request(viewport: ViewportData): ViewportDecision {
        if (!Viewport.isShowable(viewport)) {
            throw new TypeError(
                "A viewport is { x, y, width, height } with finite numbers and a positive width and height",
            );
        }
        this.kept = Viewport.fromPlainObject(viewport);
        if (!this.sized) {
            this.waiting = "view";
            return NOTHING;
        }
        this.waiting = "nothing";
        return show(this.kept);
    }

    /**
     * Fits the whole story into the canvas, now or once it has a size. A
     * story too large for a fit leaves the canvas at the view it shows, or
     * was to show while it had no size.
     */
    requestFit(): ViewportDecision {
        if (!this.sized) {
            this.waiting = "fit";
            return NOTHING;
        }
        this.waiting = "nothing";
        return { kind: "fit", otherwise: NOTHING };
    }

    /**
     * The view the canvas shows while it has a size, otherwise the view kept
     * for it. `undefined`: the canvas has no size and nothing is kept.
     */
    current(measured: ViewportData | undefined): ViewportData | undefined {
        if (this.sized && isShowable(measured)) {
            return Viewport.fromPlainObject(measured).toPlainObject();
        }
        return this.kept?.toPlainObject();
    }

    /**
     * What a host reads: `current`, or while nothing is kept the view a
     * canvas that never had a size starts with in a canvas of
     * `FALLBACK_CANVAS_SIZE`. That is a placeholder: shown in a canvas of
     * another size, it is not at scale 1.
     */
    currentForHost(measured: ViewportData | undefined): ViewportData {
        return (
            this.current(measured) ?? { x: 0, y: 0, ...FALLBACK_CANVAS_SIZE }
        );
    }
}

function isShowable(
    measured: ViewportData | undefined,
): measured is ViewportData {
    return measured !== undefined && Viewport.isShowable(measured);
}

function show(viewport: Viewport): ShownView {
    return { kind: "show", viewport: viewport.toPlainObject() };
}
