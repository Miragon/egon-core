import { CommandContext } from "diagram-js/lib/command/CommandStack";
import ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import EventBus from "diagram-js/lib/core/EventBus";
import { Element } from "diagram-js/lib/model/Types";

import { SequenceNumberChange } from "../../../story/domain/activitySequence";
import { fireBusEvent } from "../../../shared/infrastructure/eventBusListeners";

/** What `apply` leaves on the command context for `revert`. */
interface SequenceNumberWrite {
    sequenceNumberChanges?: readonly SequenceNumberChange[];
    sequenceNumberSubject?: Element;
    sequenceNumberElements?: readonly Element[];
}

/**
 * Applies and reverts the sequence number changes `ActivitySequence` decides,
 * inside the command that asked for them, so undo and redo stay with
 * diagram-js (ADR ARC-7). Stateless: everything it needs to revert lives on
 * the command context (ADR ARC-5).
 */
export class SequenceNumberWriter {
    static $inject: string[] = ["elementRegistry", "eventBus"];

    constructor(
        private readonly elementRegistry: ElementRegistry,
        private readonly eventBus: EventBus,
    ) {}

    /**
     * Decides on the first execute only: diagram-js redo re-runs execute but
     * never preExecute, and the state after an undo equals the state the first
     * execute saw, so the first decision is the one to apply again.
     */
    apply(
        context: CommandContext,
        subject: Element,
        decide: () => readonly SequenceNumberChange[],
    ): void {
        const write = context as SequenceNumberWrite;
        const changes = (write.sequenceNumberChanges ??= decide());
        // The registry holds the subject too, on redo as well: its command
        // has put it on the canvas before `apply` runs.
        const elements = changes.map(
            (change) => this.elementRegistry.get(change.activityId) as Element,
        );
        write.sequenceNumberSubject = subject;
        write.sequenceNumberElements = elements;

        changes.forEach((change, index) => {
            elements[index].businessObject.number = change.after;
        });
        this.announce(elements, subject);
    }

    /**
     * Uses the elements `apply` stored, because an undone create has already
     * taken its connection out of the registry. A missing field is deleted
     * again: undo must not add a `"number": null` to a record from an older
     * story document.
     */
    revert(context: CommandContext): void {
        const write = context as SequenceNumberWrite;
        const changes = write.sequenceNumberChanges ?? [];
        const elements = write.sequenceNumberElements ?? [];

        for (let index = changes.length - 1; index >= 0; index--) {
            const businessObject = elements[index].businessObject;
            const before = changes[index].before;
            if (before === undefined) {
                delete businessObject.number;
            } else {
                businessObject.number = before;
            }
        }
        this.announce(elements, write.sequenceNumberSubject);
    }

    /** The subject is redrawn by the command that changed it. */
    private announce(
        elements: readonly Element[],
        subject: Element | undefined,
    ): void {
        new Set(elements).forEach((element) => {
            if (element !== subject) {
                fireBusEvent(this.eventBus, "element.changed", { element });
            }
        });
    }
}
