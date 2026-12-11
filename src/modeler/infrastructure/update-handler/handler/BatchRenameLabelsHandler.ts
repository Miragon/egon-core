import type { CommandContext } from "diagram-js/lib/command/CommandStack";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type { Element } from "diagram-js/lib/model/Types";

import type { LabelChange } from "../../../../labelDictionary/domain/labeledElement";
import { DomainStoryModeling } from "../../modeling/DomainStoryModeling";

/** Groups existing label-update commands into one undo/redo action. */
export class BatchRenameLabelsHandler {
    static $inject: string[] = ["modeling", "elementRegistry"];

    constructor(
        private readonly modeling: DomainStoryModeling,
        private readonly elementRegistry: ElementRegistry,
    ) {}

    preExecute(context: CommandContext): void {
        // Every id resolves before the first write, so an unknown one changes
        // no label: diagram-js does not undo what preExecute already wrote.
        const updates = (context.changes as readonly LabelChange[]).map(
            ({ elementId, label }) => ({
                element: this.elementOf(elementId),
                label,
            }),
        );
        for (const { element, label } of updates) {
            this.modeling.updateLabel(element, label);
        }
    }

    execute(): never[] {
        return [];
    }

    revert(): never[] {
        return [];
    }

    private elementOf(elementId: string): Element {
        const element = this.elementRegistry.get(elementId) as
            Element | undefined;
        if (!element) {
            throw new Error(`No element ${elementId} to rename`);
        }
        return element;
    }
}
