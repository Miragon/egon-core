import type CommandStack from "diagram-js/lib/command/CommandStack";

import type { LabelChange } from "../../../labelDictionary/domain/labeledElement";
import type { LabelRenamePort } from "../../../labelDictionary/domain/ports/LabelRenamePort";

/** `labels.renameBatch` is the one undo step a rename becomes (ADR EDT-3). */
export class CommandStackLabelRenamer implements LabelRenamePort {
    static $inject: string[] = ["commandStack"];

    constructor(private readonly commandStack: CommandStack) {}

    rename(changes: readonly LabelChange[]): void {
        this.commandStack.execute("labels.renameBatch", { changes });
    }
}
