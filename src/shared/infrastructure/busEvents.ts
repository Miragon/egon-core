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
    "element.marker.update",
    "element.updateId",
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

/**
 * An import's start and end, fired by the core under the names bpmn-js gave
 * them, because that is what code written for diagram-js listens to.
 */
export const COMPLETING_IMPORT_EVENTS = [
    "import.render.start",
    "import.done",
] as const;

/**
 * A naming convention: every signal the core fires, but the two of an
 * import's lifecycle, starts with it.
 */
export const CORE_SIGNAL_PREFIX = "dst.";

/**
 * The stoppable events the core listens to or asks with: questions and the
 * steps of a gesture, a pan, a paste or the label editor before their end,
 * which diagram-js, the core or a host stop on purpose.
 */
export const STOPPABLE_EVENTS = [
    "error",
    "element.mousedown",
    "element.dblclick",
    "element.hover",
    "element.out",
    "element.mousemove",
    "editorActions.allowed",
    "contextPad.open.allowed",
    "directEditing.activate.allowed",
    "popupMenu.open.allowed",
    "popupMenu.open",
    "activityPopup.open.allowed",
    "keyboard.keydown",
    "create.end",
    "drag.init",
    "drag.start",
    "drag.move",
    "drag.cancel",
    "drag.end",
    "hand.move.init",
    "hand.move.move",
    "bendpoint.move.start",
    "directEditing.resize",
    "copyPaste.copyElement",
    "copyPaste.createTree",
    "copyPaste.pasteElements",
    "copyPaste.pasteElement",
] as const;

const COMMAND_STACK_PREFIX = "commandStack.";

const COMPLETING_NAMES: readonly string[] = [
    ...COMPLETING_LIFECYCLE_EVENTS,
    ...COMPLETING_ELEMENT_EVENTS,
    ...COMPLETING_COMMAND_STACK_EVENTS,
    ...COMPLETING_VIEW_EVENTS,
    ...COMPLETING_ENDING_EVENTS,
    ...COMPLETING_IMPORT_EVENTS,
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

/** A command hook whose event completes. */
export type CommandHook = (typeof COMPLETING_COMMAND_HOOKS)[number];

type ExactCompletingEventName =
    | (typeof COMPLETING_LIFECYCLE_EVENTS)[number]
    | (typeof COMPLETING_ELEMENT_EVENTS)[number]
    | (typeof COMPLETING_COMMAND_STACK_EVENTS)[number]
    | (typeof COMPLETING_VIEW_EVENTS)[number]
    | (typeof COMPLETING_ENDING_EVENTS)[number]
    | (typeof COMPLETING_IMPORT_EVENTS)[number];

type ExactStoppableEventName = (typeof STOPPABLE_EVENTS)[number];

/** A name whose event reaches every one of its listeners. */
export type CompletingEventName =
    | ExactCompletingEventName
    | `commandStack.${CommandHook}`
    | `commandStack.${string}.${CommandHook}`
    | `${typeof CORE_SIGNAL_PREFIX}${string}`;

/** A name whose event a listener may stop. */
export type StoppableEventName =
    | ExactStoppableEventName
    | "commandStack.canExecute"
    | `commandStack.${string}.canExecute`;

/**
 * Every name the core listens to or fires, each classified by the criterion
 * of ADR ARC-10. A name in neither list does not compile, so a new one is
 * classified before it is used.
 */
export type BusEventName = CompletingEventName | StoppableEventName;

/** Compiles only while `Claim` is `true`. */
type Holds<Claim extends true> = Claim;

type None<Names> = [Names] extends [never] ? true : false;

/** No name is in both lists. */
export type ExactListsAreDisjoint = Holds<
    None<Extract<ExactCompletingEventName, ExactStoppableEventName>>
>;

/** A `canExecute` asks a question, so no completing name ends in it. */
export type NoCanExecuteCompletes = Holds<
    None<Extract<CompletingEventName, `${string}.canExecute`>>
>;
