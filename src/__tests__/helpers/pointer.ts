/**
 * Held pointer presses and placements from synthetic DOM events, which drive diagram-js's
 * own pointer handling the way a user's input does. Each event goes where
 * the browser delivers it and diagram-js listens for it: `mousedown` and
 * `mouseover` on the element under the pointer (InteractionEvents, the
 * palette, the context pad, the resize handles), `mousemove`, `mouseup` and
 * `keyup` on the document (Dragging, MoveCanvas). A synthetic press does not
 * move the focus, so `pressOn` moves it as a real one does: MoveCanvas pans
 * only a focused canvas.
 */
import type { ClientPoint } from "./canvasEvent";

export { clientPointOf, type ClientPoint } from "./canvasEvent";

/** The modifier keys a pointer event carries. */
export interface PointerModifiers {
    ctrlKey?: boolean;
    metaKey?: boolean;
    shiftKey?: boolean;
    altKey?: boolean;
}

/** A pointer whose drag or placement runs until the spec releases it. */
export interface HeldPointer {
    /**
     * Moves the pointer to `at`. diagram-js takes the hover of a drag from
     * `mouseover`, never from `mousemove`, so a drop that needs a target,
     * such as a create, names the graphics it lands on as `over`.
     */
    moveTo(at: ClientPoint, over?: Element): void;
    /**
     * Drops where the pointer was last moved to: the release of a press, or
     * the click that places what a clicked entry's preview shows.
     */
    release(): void;
}

export function centreOf(element: Element): ClientPoint {
    const rect = element.getBoundingClientRect();
    return {
        clientX: rect.left + rect.width / 2,
        clientY: rect.top + rect.height / 2,
    };
}

/** A press on `target` that stays down until the spec releases it. */
export function pressOn(
    target: Element,
    at: ClientPoint = centreOf(target),
    modifiers: PointerModifiers = {},
): HeldPointer {
    focusAsAPressDoes(target);
    target.dispatchEvent(mouseEvent("mousedown", at, modifiers, true));
    return heldAt(at, modifiers, true);
}

/**
 * A click on `target`, such as a palette or context-pad entry, whose
 * preview then follows the pointer until the spec places it.
 */
export function clickOn(
    target: Element,
    at: ClientPoint = centreOf(target),
): HeldPointer {
    target.dispatchEvent(mouseEvent("mousedown", at, {}, true));
    target.dispatchEvent(mouseEvent("mouseup", at, {}, false));
    target.dispatchEvent(mouseEvent("click", at, {}, false));
    return heldAt(at, {}, false);
}

/**
 * A click no pointer made: Enter or Space on a focused control, or the
 * activation of a screen reader or a switch device.
 */
export function clickWithoutPointer(target: Element): void {
    target.dispatchEvent(
        new MouseEvent("click", {
            detail: 0,
            bubbles: true,
            cancelable: true,
            view: window,
        }),
    );
}

/** Escape, released on the page, the way diagram-js cancels a drag. */
export function pressEscape(): void {
    document.dispatchEvent(
        new KeyboardEvent("keyup", {
            key: "Escape",
            bubbles: true,
            cancelable: true,
        }),
    );
}

/** The modifier diagram-js calls primary: Cmd on a Mac, Ctrl elsewhere. */
export function primaryModifier(): PointerModifiers {
    return /mac/i.test(navigator.platform)
        ? { metaKey: true }
        : { ctrlKey: true };
}

function heldAt(
    start: ClientPoint,
    modifiers: PointerModifiers,
    pressed: boolean,
): HeldPointer {
    let current = start;
    return {
        moveTo(at, over) {
            current = at;
            over?.dispatchEvent(
                mouseEvent("mouseover", at, modifiers, pressed),
            );
            document.dispatchEvent(
                mouseEvent("mousemove", at, modifiers, pressed),
            );
        },
        release() {
            if (!pressed) {
                document.dispatchEvent(
                    mouseEvent("mousedown", current, modifiers, true),
                );
            }
            document.dispatchEvent(
                mouseEvent("mouseup", current, modifiers, false),
            );
        },
    };
}

function focusAsAPressDoes(target: Element): void {
    const focusable = target.closest<HTMLElement | SVGElement>("[tabindex]");
    focusable?.focus({ preventScroll: true });
}

function mouseEvent(
    type: string,
    at: ClientPoint,
    modifiers: PointerModifiers,
    buttonDown: boolean,
): MouseEvent {
    return new MouseEvent(type, {
        ...at,
        ...modifiers,
        // How often a pointer clicked; a click without one carries 0.
        detail: 1,
        button: 0,
        buttons: buttonDown ? 1 : 0,
        bubbles: true,
        cancelable: true,
        view: window,
    });
}
