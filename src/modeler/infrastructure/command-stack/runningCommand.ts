import type CommandStack from "diagram-js/lib/command/CommandStack";

/** The part of diagram-js's private execution state this reader relies on. */
interface CommandExecution {
    readonly _currentExecution?: { readonly actions?: unknown };
}

/**
 * Whether a command, an undo or a redo runs on the command stack right now,
 * as a listener inside it sees it (ADR ARC-8).
 *
 * Read from diagram-js's execution state, because the public
 * `commandStack.*` events do not bracket a command: a command's own start
 * event reaches its listeners before the generic one, and a listener that
 * returns a value stops the generic end event. `runningCommand.browser.spec`
 * pins both. A command that threw stays running, since diagram-js never
 * ends its execution; the swap an import then takes discards that broken
 * command stack too. A stack whose state cannot be read counts as running
 * for the same reason: the swap is what imports did before.
 */
export function isCommandRunning(commandStack: CommandStack): boolean {
    const actions = (commandStack as unknown as CommandExecution)
        ._currentExecution?.actions;
    return !Array.isArray(actions) || actions.length > 0;
}
