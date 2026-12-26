import type EventBus from "diagram-js/lib/core/EventBus";
import type Selection from "diagram-js/lib/features/selection/Selection";
import type { Connection, Element } from "diagram-js/lib/model/Types";

import {
    listen,
    QuietCommandInterceptor,
} from "../../../shared/infrastructure/eventBusListeners";

/**
 * Below the default priority of 1000, so the color picker, which closes when
 * a command executes, has closed before the selection changes.
 */
const AFTER_THE_COLOR_PICKER = 500;

interface ElementsEvent {
    readonly command: string;
    readonly context: { readonly elements: readonly Element[] };
}

/**
 * Takes everything a command is about to remove out of the selection in one
 * step. diagram-js deselects each element as it leaves the canvas, and every
 * listener of `selection.changed` then reads the whole remaining selection,
 * so a removal of many selected elements would take time quadratic in their
 * number (ADR ARC-11).
 */
export class RemovalDeselection extends QuietCommandInterceptor {
    static override $inject: string[] = ["eventBus", "selection"];

    private destroyed = false;

    constructor(
        eventBus: EventBus,
        private readonly selection: Selection,
    ) {
        super(eventBus);

        // A listener that hears the color picker close may import another
        // story, which can replace this editor session within the command.
        listen(eventBus, "diagram.destroy", () => {
            this.destroyed = true;
        });
        // `execute` and not `preExecute`: it also runs on a redo, and the
        // members a removed group keeps (ADR EDT-6) have left it by then, so
        // only connections go along with the elements the command names.
        this.execute(AFTER_THE_COLOR_PICKER, (event) => {
            this.deselectFor("elements.delete", event as ElementsEvent);
        });
        // An undone paste removes what it created, which its drop selected.
        this.revert(AFTER_THE_COLOR_PICKER, (event) => {
            this.deselectFor("elements.create", event as ElementsEvent);
        });
    }

    private deselectFor(
        removal: string,
        { command, context }: ElementsEvent,
    ): void {
        if (this.destroyed || command !== removal) return;
        const leaving = withTheirConnections(context.elements);
        const selected = this.selection.get();
        const staying = selected.filter((element) => !leaving.has(element));
        if (staying.length < selected.length) {
            this.selection.select(staying);
        }
    }
}

/**
 * diagram-js removes the connections of a removed element with it, and the
 * connections of those, such as the annotation link of an activity.
 */
function withTheirConnections(
    elements: readonly Element[],
): ReadonlySet<Element> {
    const leaving = new Set<Element>(elements);
    // A set also visits what is added to it during the walk.
    for (const element of leaving) {
        const { incoming, outgoing } = element as Connection;
        incoming.forEach((connection) => leaving.add(connection));
        outgoing.forEach((connection) => leaving.add(connection));
    }
    return leaving;
}
