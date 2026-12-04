import type CommandStack from "diagram-js/lib/command/CommandStack";
import type { CommandContext } from "diagram-js/lib/command/CommandStack";
import type { Element } from "diagram-js/lib/model/Types";

/** One element of a recolor and the color it gets. */
export interface ElementRecoloring {
    readonly element: Element;
    readonly newColor: string;
}

/**
 * Groups the per-element color changes of one recolor into one undo step
 * (ADR EDT-5), as `labels.renameBatch` does for renames (ADR EDT-3).
 */
export class BatchColorChangeHandler {
    static $inject: string[] = ["commandStack"];

    constructor(private readonly commandStack: CommandStack) {}

    preExecute(context: CommandContext): void {
        for (const { element, newColor } of context[
            "recolorings"
        ] as readonly ElementRecoloring[]) {
            this.commandStack.execute("element.colorChange", {
                businessObject: element.businessObject,
                newColor,
                element,
            });
        }
    }

    execute(): never[] {
        return [];
    }

    revert(): never[] {
        return [];
    }
}
