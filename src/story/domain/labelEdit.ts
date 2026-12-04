/** Where an element with an edit box lies, in canvas units. */
export interface LabelBox {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}

/** What an element shows now: its label and its box. */
export interface LabelState {
    readonly label: string;
    readonly box: LabelBox;
}

/** What the user confirms; a box only where the edit box sizes the element. */
export interface LabelEdit {
    readonly label: string;
    readonly box?: LabelBox;
}

/**
 * Whether confirming `edit` changes the element. Confirming an element
 * unchanged adds no undo step (ADR EDT-5). The browser lays the edit box out
 * in fractional pixels, so a box less than one unit off is the same box.
 */
export function changesLabel(current: LabelState, edit: LabelEdit): boolean {
    return (
        current.label !== edit.label ||
        (edit.box !== undefined && !isSameBox(current.box, edit.box))
    );
}

function isSameBox(current: LabelBox, edited: LabelBox): boolean {
    return (
        Math.abs(current.x - edited.x) < 1 &&
        Math.abs(current.y - edited.y) < 1 &&
        Math.abs(current.width - edited.width) < 1 &&
        Math.abs(current.height - edited.height) < 1
    );
}
