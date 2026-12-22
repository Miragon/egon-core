/**
 * Which events of a diagram-js event bus the core relies on (ADR ARC-10).
 *
 * A completing event is a fact the core keeps state from: it must reach
 * every listener, whatever a listener before it returns or calls. Every
 * other event stays stoppable: the questions and intermediate events that
 * diagram-js, the core or a host stop on purpose, such as `canExecute`,
 * `error`, the steps of a drag before its end, `create.*`, `copyPaste.*`
 * and `render.*`.
 */

/** The start of a new document and the end of an editor session. */
export const COMPLETING_LIFECYCLE_EVENTS = [
    "diagram.clear",
    "diagram.destroy",
] as const;

/** Changes to elements and to their graphics. */
export const COMPLETING_ELEMENT_EVENTS = [
    "elements.changed",
    "element.changed",
    "shape.changed",
    "connection.changed",
    "root.changed",
    "shape.added",
    "shape.remove",
    "shape.removed",
    "connection.added",
    "connection.remove",
    "connection.removed",
] as const;

/** The command stack's own signal that its history changed. */
export const COMPLETING_COMMAND_STACK_EVENTS = [
    "commandStack.changed",
] as const;

/**
 * Every command hook but `canExecute`, which asks a question: fired as
 * `commandStack.<hook>` and as `commandStack.<command>.<hook>`.
 */
export const COMPLETING_COMMAND_HOOKS = [
    "preExecute",
    "preExecuted",
    "execute",
    "executed",
    "postExecute",
    "postExecuted",
    "revert",
    "reverted",
] as const;

/** Changes to what the user sees and has selected. */
export const COMPLETING_VIEW_EVENTS = [
    "canvas.viewbox.changed",
    "canvas.resized",
    "selection.changed",
] as const;

/**
 * The end of a gesture, a pan, the label editor or the context pad, and the
 * label editor's lifecycle, at which the core resets what it kept.
 */
export const COMPLETING_ENDING_EVENTS = [
    "drag.ended",
    "drag.canceled",
    "drag.cleanup",
    "hand.move.cleanup",
    "bendpoint.move.cleanup",
    "directEditing.activate",
    "directEditing.complete",
    "directEditing.cancel",
    "directEditing.deactivate",
    "contextPad.close",
] as const;

/** A naming convention: every signal the core fires starts with it. */
export const CORE_SIGNAL_PREFIX = "dst.";

const COMMAND_STACK_PREFIX = "commandStack.";

const COMPLETING_NAMES: readonly string[] = [
    ...COMPLETING_LIFECYCLE_EVENTS,
    ...COMPLETING_ELEMENT_EVENTS,
    ...COMPLETING_COMMAND_STACK_EVENTS,
    ...COMPLETING_VIEW_EVENTS,
    ...COMPLETING_ENDING_EVENTS,
];

const COMPLETING_HOOKS: readonly string[] = COMPLETING_COMMAND_HOOKS;

/** Whether an event of this name must reach every one of its listeners. */
export function isCompletingEvent(name: string): boolean {
    return (
        COMPLETING_NAMES.includes(name) ||
        name.startsWith(CORE_SIGNAL_PREFIX) ||
        isCompletingCommandHook(name)
    );
}

function isCompletingCommandHook(name: string): boolean {
    if (!name.startsWith(COMMAND_STACK_PREFIX)) {
        return false;
    }
    const hook = name.slice(name.lastIndexOf(".") + 1);
    return COMPLETING_HOOKS.includes(hook);
}
