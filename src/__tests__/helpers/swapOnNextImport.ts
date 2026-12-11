import type CommandStack from "diagram-js/lib/command/CommandStack";

/**
 * Makes the next import into this command stack's session take the swap
 * instead of applying in place (ADR ARC-8). A command that threw never ends
 * its execution in diagram-js, so the import sees a command running; the
 * swap then discards the broken session.
 */
export function swapOnNextImport(commandStack: CommandStack): void {
    commandStack.register("test.swapOnNextImport", {
        execute: () => {
            throw new Error("injected command failure");
        },
        revert: () => [],
    });
    try {
        commandStack.execute("test.swapOnNextImport", {});
    } catch {
        // The failure is the point: it leaves the command running.
    }
}
