import type Canvas from "diagram-js/lib/core/Canvas";

/** The one method of diagram-js's canvas that changes the view. */
interface ViewChangingCanvas {
    _changeViewbox(changeView: (this: unknown) => void): void;
}

/**
 * Hands every change of this canvas's view to `run`, which must call it once.
 * Zoom, scroll, fit and viewbox, from whichever module, each reach the view
 * through this one method, once per change, and a read never does, so no list
 * of diagram-js's methods has to grow with it.
 *
 * The bus's `canvas.viewbox.changing` and `canvas.viewbox.changed` would not
 * do: a listener before can stop the first, and a change that fails fires no
 * second. It overrides the method on this canvas object only, never on
 * diagram-js's prototype (ADR ARC-5).
 */
export function aroundEachViewChange(
    canvas: Canvas,
    run: (viewChange: () => void) => void,
): void {
    const viewChanging = canvas as unknown as ViewChangingCanvas;
    const changeViewbox = viewChanging._changeViewbox.bind(canvas);
    viewChanging._changeViewbox = (changeView) => {
        run(() => changeViewbox(changeView));
    };
}
