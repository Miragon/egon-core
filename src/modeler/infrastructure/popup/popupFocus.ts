import type {
    ActivityPopupFocus,
    TextSelection,
} from "../../domain/ports/EditorSessionPort";

const FIELD_OF_INPUT: Readonly<
    Record<string, ActivityPopupFocus["field"] | undefined>
> = Object.freeze({
    label: "label",
    index: "sequenceNumber",
    parallelActivities: "allowsParallelActivities",
});

const INPUT_OF_FIELD: Readonly<Record<ActivityPopupFocus["field"], string>> =
    Object.freeze({
        label: "label",
        sequenceNumber: "index",
        allowsParallelActivities: "parallelActivities",
    });

/** Which field of an activity popup has the focus, `undefined` for none. */
export function readPopupFocus(
    popupElement: HTMLElement,
): ActivityPopupFocus | undefined {
    const focused = Array.from(
        popupElement.querySelectorAll<HTMLInputElement>("input"),
    ).find((input) => input === popupElement.ownerDocument.activeElement);
    if (!focused) {
        return undefined;
    }
    return {
        field: FIELD_OF_INPUT[focused.name]!,
        selection: readInputSelection(focused),
    };
}

/** `undefined` for an input without selectable text, such as a number input. */
function readInputSelection(
    input: HTMLInputElement,
): TextSelection | undefined {
    const { selectionStart, selectionEnd, selectionDirection } = input;
    if (selectionStart === null) {
        return undefined;
    }
    return selectionDirection === "backward"
        ? { anchor: selectionEnd!, focus: selectionStart }
        : { anchor: selectionStart, focus: selectionEnd! };
}

/** Gives the focus back to the field that had it, with its caret or selection. */
export function restorePopupFocus(
    popupElement: HTMLElement,
    focus: ActivityPopupFocus,
): void {
    const input = popupElement.querySelector<HTMLInputElement>(
        `input[name="${INPUT_OF_FIELD[focus.field]}"]`,
    )!;
    // The browser would scroll the canvas element and the host's page to a
    // popup that reopens outside the view, and the canvas would then lie
    // beside the view diagram-js reckons with.
    input.focus({ preventScroll: true });
    if (focus.selection) {
        const end = input.value.length;
        const anchor = Math.min(focus.selection.anchor, end);
        const caret = Math.min(focus.selection.focus, end);
        input.setSelectionRange(
            Math.min(anchor, caret),
            Math.max(anchor, caret),
            caret < anchor ? "backward" : "forward",
        );
    }
}
