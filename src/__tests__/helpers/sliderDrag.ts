/**
 * Mouse and touch drags across a react-colorful slider, from synthetic DOM
 * events sent where react-colorful listens: the press on the slider, the
 * move and the release on the window. Positions are fractions of the
 * slider's box, so a fraction outside 0..1 drags past its edge.
 */

/** A point inside a slider, as fractions of its width and height. */
export interface SliderPosition {
    left: number;
    top: number;
}

function point(
    element: HTMLElement,
    { left, top }: SliderPosition,
): { x: number; y: number } {
    const rect = element.getBoundingClientRect();
    return {
        x: rect.left + rect.width * left,
        y: rect.top + rect.height * top,
    };
}

export function mouseDrag(
    element: HTMLElement,
    from: SliderPosition,
    to: SliderPosition,
): void {
    const start = point(element, from);
    const end = point(element, to);
    element.dispatchEvent(
        new MouseEvent("mousedown", {
            bubbles: true,
            buttons: 1,
            cancelable: true,
            clientX: start.x,
            clientY: start.y,
        }),
    );
    window.dispatchEvent(
        new MouseEvent("mousemove", {
            bubbles: true,
            buttons: 1,
            cancelable: true,
            clientX: end.x,
            clientY: end.y,
        }),
    );
    window.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
}

export function touchDrag(
    element: HTMLElement,
    from: SliderPosition,
    to: SliderPosition,
): void {
    const touch = (coordinates: { x: number; y: number }) =>
        new Touch({
            identifier: 1,
            target: element,
            clientX: coordinates.x,
            clientY: coordinates.y,
            pageX: coordinates.x,
            pageY: coordinates.y,
        });
    const start = touch(point(element, from));
    // Preact keeps the prop's casing when desktop Chromium does not expose
    // ontouchstart; touch-capable browsers register the lowercase DOM event.
    const startEvent = "ontouchstart" in element ? "touchstart" : "TouchStart";
    element.dispatchEvent(
        new TouchEvent(startEvent, {
            bubbles: true,
            cancelable: true,
            changedTouches: [start],
            targetTouches: [start],
            touches: [start],
        }),
    );
    const end = touch(point(element, to));
    window.dispatchEvent(
        new TouchEvent("touchmove", {
            bubbles: true,
            cancelable: true,
            changedTouches: [end],
            targetTouches: [end],
            touches: [end],
        }),
    );
    window.dispatchEvent(
        new TouchEvent("touchend", {
            bubbles: true,
            cancelable: true,
            changedTouches: [end],
            targetTouches: [],
            touches: [],
        }),
    );
}
