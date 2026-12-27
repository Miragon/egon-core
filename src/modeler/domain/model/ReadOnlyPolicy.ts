/**
 * What the user can do with a read-only domain story (ADR EDT-11): select,
 * run the lasso, pan, zoom and copy. The editor's features are named as the
 * canvas names them, and what is not named here is refused, so a new action,
 * entry, rule, tool or key, an extension module's too, never slips through a
 * lock it was not written for.
 */

/**
 * What the canvas asks for by name:
 * - `editorAction`: an action a key or a control triggers;
 * - `paletteEntry`: an entry of the palette, by its id;
 * - `modelingRule`: a rule that is asked before a change of the story;
 * - `tool`: what the pointer drags, places or waits with, by its prefix.
 */
export type CanvasFeature =
    "editorAction" | "paletteEntry" | "modelingRule" | "tool";

const ALLOWED: Readonly<Record<CanvasFeature, readonly string[]>> =
    Object.freeze({
        editorAction: [
            "selectElements",
            "lassoTool",
            "handTool",
            "copy",
            "stepZoom",
            "zoom",
            "moveCanvas",
        ],
        paletteEntry: ["lasso-tool"],
        modelingRule: ["element.copy"],
        tool: ["lasso.selection", "lasso", "hand", "hand.move"],
    });

export function allowsWhileReadOnly(
    feature: CanvasFeature,
    name: string,
): boolean {
    return ALLOWED[feature].includes(name);
}

/** A pressed key, as the canvas reads keyboards of any layout. */
export interface KeyPress {
    isOneOf(names: readonly string[]): boolean;
    /** Cmd or Ctrl. */
    readonly command: boolean;
    readonly shift: boolean;
    readonly alt: boolean;
}

/** Tools, and Escape, which only takes something back. */
const PLAIN_KEYS: readonly string[] = ["l", "L", "h", "H", "Space", "Escape"];
/** Copy and select all. */
const COMMAND_KEYS: readonly string[] = ["c", "C", "a", "A"];
/** Zoom and pan; `+` needs Shift on many layouts, and Shift pans faster. */
const VIEW_KEYS: readonly string[] = [
    "+",
    "=",
    "-",
    "0",
    "ArrowLeft",
    "ArrowRight",
    "ArrowUp",
    "ArrowDown",
];

export function allowsKeyWhileReadOnly(press: KeyPress): boolean {
    if (press.alt) {
        return false;
    }
    if (!press.command) {
        return !press.shift && press.isOneOf(PLAIN_KEYS);
    }
    return (
        press.isOneOf(VIEW_KEYS) ||
        (!press.shift && press.isOneOf(COMMAND_KEYS))
    );
}
