import type Canvas from "diagram-js/lib/core/Canvas";
import type EventBus from "diagram-js/lib/core/EventBus";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type { Connection, Element } from "diagram-js/lib/model/Types";

import type {
    SessionInteraction,
    SuspendedInteraction,
} from "../../domain/ports/EditorSessionPort";
import {
    interactionFor,
    type ElementInteraction,
} from "../../../story/domain/interactionPolicy";
import { getBusinessObject } from "../../../shared/infrastructure/util";
import type { DomainStoryLabelEditingProvider } from "../labeling/DomainStoryLabelEditingProvider";
import type { DomainStoryPopupService } from "../popup/DomainStoryPopupService";
import { listen } from "../../../shared/infrastructure/eventBusListeners";
import type { UserViewInput } from "./UserViewInput";
import { aroundEachViewChange } from "./viewChanges";

/** Below diagram-js's own `create.end`, so the created element exists. */
const AFTER_THE_CREATE = 500;

/**
 * A listener that hears a reopening may change the view itself, such as one
 * that keeps the edited element in the view: the interaction follows that
 * change too, by a second reopening. A third would let a listener that moves
 * the view each time go on without end.
 */
const MOST_NESTED_REOPENINGS = 2;

/**
 * The interaction the user has open in one editor session, the label editor
 * or the activity popup: which one an element opens (ADR EDT-8), and what a
 * change of the view does to it (ADR EDT-7).
 */
export class DomainStoryInteractions implements SessionInteraction {
    static $inject: string[] = [
        "eventBus",
        "elementRegistry",
        "domainStoryLabelEditingProvider",
        "domainStoryNumberingUi",
        "canvas",
        "domainStoryUserViewInput",
    ];

    private nestedReopenings = 0;

    constructor(
        eventBus: EventBus,
        private readonly elementRegistry: ElementRegistry,
        private readonly labelEditor: DomainStoryLabelEditingProvider,
        private readonly activityPopup: DomainStoryPopupService,
        canvas: Canvas,
        userViewInput: UserViewInput,
    ) {
        aroundEachViewChange(canvas, (viewChange) => {
            if (userViewInput.isBeingHandled()) {
                // The user leaves the label they edit; the popup is a form
                // that waits for its confirmation.
                this.labelEditor.commit();
                viewChange();
            } else {
                this.keepOpenThrough(viewChange);
            }
        });

        listen(eventBus, "element.dblclick", (event: { element: Element }) => {
            this.open(event.element);
        });

        listen(
            eventBus,
            "create.end",
            (event: {
                shape: Element;
                context: {
                    canExecute: unknown;
                    hints?: { createElementsBehavior?: boolean };
                };
            }) => {
                const { canExecute, hints } = event.context;
                // A paste (`createElementsBehavior: false`) is already labelled.
                if (!canExecute || hints?.createElementsBehavior === false) {
                    return;
                }
                this.open(event.shape);
            },
            AFTER_THE_CREATE,
        );
    }

    /** Opens the interaction in which the user edits `element`, if any. */
    open(element: Element): void {
        const interaction = this.interactionOf(element);
        switch (interaction) {
            case "labelEditor":
                this.labelEditor.open(element);
                return;
            case "activityPopup":
                this.activityPopup.open(element as Connection);
                return;
            case "none":
                return;
        }
    }

    /**
     * Commits the open label editor, as a pointer's press does. The activity
     * popup confirms itself on every click outside it.
     */
    commit(): void {
        this.labelEditor.commit();
    }

    suspend(): SuspendedInteraction | undefined {
        return this.labelEditor.suspend() ?? this.activityPopup.suspend();
    }

    /**
     * Reopens a suspended interaction on the element with its id, when that
     * element still opens the same interaction; otherwise it stays closed.
     */
    resume(interaction: SuspendedInteraction): void {
        const element = this.elementRegistry.get(interaction.elementId) as
            Element | undefined;
        if (
            !element ||
            this.interactionOf(element) !== interaction.interaction
        ) {
            return;
        }
        if (interaction.interaction === "labelEditor") {
            this.labelEditor.resume(element, interaction);
        } else {
            this.activityPopup.resume(element as Connection, interaction);
        }
    }

    /**
     * Runs a view change the user did not make: the host's, or a view the
     * editor kept or waited for while its canvas had no size. The open
     * interaction is closed around it and reopened where its element now
     * lies, with its input. Every view change without the user's input runs
     * through here by itself; a caller that names it reopens the interaction
     * once for several steps.
     */
    keepOpenThrough(viewChange: () => void): void {
        if (this.nestedReopenings === MOST_NESTED_REOPENINGS) {
            viewChange();
            return;
        }
        const suspended = this.suspend();
        try {
            viewChange();
        } finally {
            if (suspended) {
                this.nestedReopenings += 1;
                try {
                    this.resume(suspended);
                } finally {
                    this.nestedReopenings -= 1;
                }
            }
        }
    }

    private interactionOf(element: Element): ElementInteraction {
        return interactionFor(element, getBusinessObject(element));
    }
}
