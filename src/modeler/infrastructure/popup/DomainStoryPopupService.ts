import EventBus from "diagram-js/lib/core/EventBus";
import { html, render } from "diagram-js/lib/ui";
import PopupMenu from "../../../shared/infrastructure/ui/PopupMenu";
import CommandStack from "diagram-js/lib/command/CommandStack";
import { changesActivity } from "../../../story/domain/activityEdit";
import {
    isNumberedActivity,
    sequenceNumberFromInput,
    shownSequenceNumber,
} from "../../../story/domain/activitySequence";
import Canvas from "diagram-js/lib/core/Canvas";
import type { Connection } from "diagram-js/lib/model/Types";
import type {
    ActivityPopupFocus,
    SuspendedActivityPopup,
    TextSelection,
} from "../../domain/ports/EditorSessionPort";
import {
    reopenInput,
    type ActivityPopupInput,
    type ReopenedInput,
} from "../../domain/model/InteractionInput";
import {
    askBusEvent,
    listen,
    type Unsubscribe,
} from "../../../shared/infrastructure/eventBusListeners";
import { listenOnPage } from "../../../shared/infrastructure/pageListeners";

/** The fields of an activity's element record that the popup reads. */
interface ActivityRecordFields {
    name?: string;
    number?: number | null;
    multipleNumberAllowed?: boolean | null;
}

function recordOf(activity: Connection): ActivityRecordFields {
    return activity.businessObject as ActivityRecordFields;
}

export class DomainStoryPopupService {
    static $inject: string[] = ["canvas", "eventBus", "commandStack"];

    private destroyed = false;
    private popupMount: HTMLElement | null = null;
    private popupElement: HTMLElement | null = null;
    private openActivity: Connection | null = null;
    private openedWith: ActivityPopupInput | null = null;
    private stopListeningToPage: Unsubscribe | null = null;
    private outsideClickRegistrationTimer: ReturnType<
        typeof setTimeout
    > | null = null;
    private currentUpdateCallback:
        | ((
              label: string,
              index: number | undefined,
              isMultiple: boolean,
          ) => void)
        | null = null;

    constructor(
        private readonly canvas: Canvas,
        private readonly eventBus: EventBus,
        private readonly commandStack: CommandStack,
    ) {
        listen(this.eventBus, "diagram.destroy", this.destroy);
    }

    /**
     * Closes the open popup without confirming it and hands back what its
     * fields hold and which of them has the focus (ADR EDT-7).
     */
    suspend(): SuspendedActivityPopup | undefined {
        const activity = this.openActivity;
        const openedWith = this.openedWith;
        if (!activity || !openedWith || !this.popupElement) {
            return undefined;
        }
        const input = this.readInput(this.popupElement);
        const focus = this.readFocus(this.popupElement);
        this.close();
        return {
            interaction: "activityPopup",
            elementId: activity.id,
            ...input,
            openedWith,
            focus,
        };
    }

    /**
     * Reopens a suspended popup, placed for the current view, with the
     * fields the user changed and the activity's current values in the rest.
     * The field that had the focus gets it back at once, so no key the user
     * types after a host's view change goes elsewhere.
     */
    resume(
        activity: Connection,
        {
            label,
            sequenceNumber,
            allowsParallelActivities,
            openedWith,
            focus,
        }: SuspendedActivityPopup,
    ): void {
        const reopened = reopenInput(
            { label, sequenceNumber, allowsParallelActivities },
            openedWith,
            this.currentInput(activity),
        );
        // The sequence number and parallel fields go when the activity is
        // no longer numbered; the label field is the one the popup opens in.
        const keptFocus =
            focus &&
            focus.field !== "label" &&
            reopened.input.sequenceNumber === undefined
                ? { field: "label" as const, selection: undefined }
                : focus;
        this.show(activity, reopened, keptFocus, false);
    }

    open(element: Connection) {
        const current = this.currentInput(element);
        this.show(
            element,
            { input: current, openedWith: current },
            undefined,
            true,
        );
    }

    /**
     * Every opening and reopening of the popup runs through here, so one
     * listener on the question keeps it shut (ADR EDT-8).
     */
    private show(
        element: Connection,
        reopened: ReopenedInput<ActivityPopupInput>,
        focus: ActivityPopupFocus | undefined,
        focusLabelOnMount: boolean,
    ) {
        // Asked before the close, so a refusal changes nothing at all.
        if (!this.mayOpen(element)) {
            return;
        }

        // Close first: it clears the old popup's callback, which would otherwise
        // wipe the new one.
        this.close();

        const position = this.calculatePosition(element);

        const onUpdate = (
            label: string,
            index: number | undefined,
            isMultiple: boolean,
        ) => {
            this.handleUpdate(element, label, index, isMultiple);
            this.currentUpdateCallback = null;
            this.close();
        };

        this.currentUpdateCallback = (
            label: string,
            index: number | undefined,
            isMultiple: boolean,
        ) => {
            this.handleUpdate(element, label, index, isMultiple);
        };

        const onCancel = () => {
            this.close();
        };

        const mount = document.createElement("div");
        mount.setAttribute("data-numbering-popup-mount", "true");
        this.canvas.getContainer().appendChild(mount);
        this.popupMount = mount;
        this.openActivity = element;
        this.openedWith = reopened.openedWith;
        const { input } = reopened;

        render(
            html`<${PopupMenu}
                x=${position.x}
                y=${position.y}
                label=${input.label}
                index=${input.sequenceNumber}
                isMultiple=${input.allowsParallelActivities}
                displayNumber=${input.sequenceNumber !== undefined}
                focusLabelOnMount=${focusLabelOnMount}
                onUpdate=${onUpdate}
                onCancel=${onCancel}
            />`,
            mount,
        );

        this.popupElement = mount.firstElementChild as HTMLElement | null;
        this.popupElement?.setAttribute("data-numbering-popup", "true");
        if (this.popupElement && focus) {
            restoreFocus(this.popupElement, focus);
        }

        // Defer registration so the double-click that opened the popup cannot
        // immediately submit it as an outside click.
        this.outsideClickRegistrationTimer = setTimeout(() => {
            this.outsideClickRegistrationTimer = null;
            this.stopListeningToPage = listenOnPage(
                this.eventBus,
                document,
                "click",
                this.handleOutsideClick,
                { capture: true },
            );
        }, 0);
    }

    private mayOpen(element: Connection): boolean {
        return (
            !this.destroyed &&
            askBusEvent(this.eventBus, "activityPopup.open.allowed", {
                element,
            }) &&
            this.isOnCanvas(element)
        );
    }

    /**
     * Not after a listener of the question imported a story or destroyed the
     * client: an element that left the canvas has no parent.
     */
    private isOnCanvas(element: Connection): boolean {
        return !this.destroyed && Boolean(element.parent);
    }

    /**
     * Closes the open popup without confirming it. A popup that held the
     * focus hands it back to the canvas, where diagram-js listens for its
     * keyboard shortcuts (ADR EDT-8).
     */
    close() {
        const heldFocus =
            this.popupElement?.contains(document.activeElement) ?? false;

        if (this.outsideClickRegistrationTimer !== null) {
            clearTimeout(this.outsideClickRegistrationTimer);
            this.outsideClickRegistrationTimer = null;
        }

        this.stopListeningToPage?.();
        this.stopListeningToPage = null;

        if (this.popupMount) {
            render(null, this.popupMount);
            this.popupMount.remove();
        }

        this.popupMount = null;
        this.popupElement = null;
        this.openActivity = null;
        this.openedWith = null;
        this.currentUpdateCallback = null;

        if (heldFocus) {
            // Debounced, and only while the body has the focus, so a
            // popup reopened at once or a click elsewhere keeps it.
            this.canvas.restoreFocus();
        }
    }

    private destroy = () => {
        this.destroyed = true;
        this.close();
    };

    /**
     * Only executes `activity.changed`; any direct model write would escape undo.
     * An unchanged confirmation runs no command (ADR EDT-5).
     */
    private handleUpdate = (
        element: Connection,
        label: string,
        sequenceNumberField: number | undefined,
        isMultiple: boolean,
    ) => {
        // The one place the field's value becomes a sequence number: an empty
        // field (0) or a popup without the field reaches the handler as null,
        // never as a sequence number to cascade from. The field's `min` is
        // only a spinner hint, so a typed value is brought into range here.
        const sequenceNumber = sequenceNumberFromInput(sequenceNumberField);
        const businessObject = element.businessObject;
        const record = recordOf(element);
        const edit = {
            label,
            sequenceNumber,
            allowsParallelActivities: isMultiple,
        };
        const current = {
            label: record.name,
            number: record.number,
            multipleNumberAllowed: record.multipleNumberAllowed,
        };
        if (!changesActivity(current, edit)) return;

        this.commandStack.execute("activity.changed", {
            businessObject,
            element,
            newLabel: label,
            newNumber: sequenceNumber,
            newMultipleNumberAllowed: isMultiple,
        });
    };

    private handleOutsideClick = (event: MouseEvent) => {
        if (!this.popupElement) return;

        // Check against this instance's popup. A click in another modeler's
        // popup is outside this one and must submit this popup as usual.
        const target = event.target;
        const clickedInsidePopup =
            target instanceof Node && this.popupElement.contains(target);

        if (!clickedInsidePopup && this.currentUpdateCallback) {
            const { label, sequenceNumber, allowsParallelActivities } =
                this.readInput(this.popupElement);
            this.currentUpdateCallback(
                label,
                sequenceNumber,
                allowsParallelActivities,
            );
            this.currentUpdateCallback = null;
            this.close();
        }
    };

    private readFocus(
        popupElement: HTMLElement,
    ): ActivityPopupFocus | undefined {
        const focused = Array.from(
            popupElement.querySelectorAll<HTMLInputElement>("input"),
        ).find((input) => input === popupElement.ownerDocument.activeElement);
        if (!focused) {
            return undefined;
        }
        return {
            field: FIELD_OF_INPUT[focused.name]!,
            selection: readInputSelection(focused),
        };
    }

    private currentInput(element: Connection): ActivityPopupInput {
        const { name, number, multipleNumberAllowed } = recordOf(element);
        const sourceType = element.source?.["type"];
        return {
            label: name || "",
            // No sequence number shows as the field's empty value, 0, which
            // is what `readInput` reads from an empty field.
            sequenceNumber: isNumberedActivity(sourceType)
                ? (shownSequenceNumber(sourceType, number) ?? 0)
                : undefined,
            allowsParallelActivities: !!multipleNumberAllowed,
        };
    }

    private readInput(popupElement: HTMLElement): ActivityPopupInput {
        const labelInput = popupElement.querySelector<HTMLInputElement>(
            'input[name="label"]',
        );
        const indexInput = popupElement.querySelector<HTMLInputElement>(
            'input[name="index"]',
        );
        const multipleInput = popupElement.querySelector<HTMLInputElement>(
            'input[name="multiple"]',
        );
        return {
            label: labelInput?.value || "",
            sequenceNumber: indexInput ? Number(indexInput.value) : undefined,
            allowsParallelActivities: multipleInput?.checked || false,
        };
    }

    private calculatePosition(element: Connection) {
        const point1 = element.waypoints[0]!;
        const point2 = element.waypoints[element.waypoints.length - 1]!;
        const canvasX = (point1.x + point2.x) / 2;
        const canvasY = (point1.y + point2.y) / 2;

        const viewbox = this.canvas.viewbox();
        return {
            x: (canvasX - viewbox.x) * viewbox.scale,
            y: (canvasY - viewbox.y) * viewbox.scale,
        };
    }
}

const FIELD_OF_INPUT: Readonly<
    Record<string, ActivityPopupFocus["field"] | undefined>
> = Object.freeze({
    label: "label",
    index: "sequenceNumber",
    multiple: "allowsParallelActivities",
});

const INPUT_OF_FIELD: Readonly<Record<ActivityPopupFocus["field"], string>> =
    Object.freeze({
        label: "label",
        sequenceNumber: "index",
        allowsParallelActivities: "multiple",
    });

/** `undefined` for an input without selectable text, such as a number input. */
function readInputSelection(
    input: HTMLInputElement,
): TextSelection | undefined {
    const { selectionStart, selectionEnd, selectionDirection } = input;
    if (selectionStart === null) {
        return undefined;
    }
    return selectionDirection === "backward"
        ? { anchor: selectionEnd!, focus: selectionStart }
        : { anchor: selectionStart, focus: selectionEnd! };
}

function restoreFocus(popupElement: HTMLElement, focus: ActivityPopupFocus) {
    const input = popupElement.querySelector<HTMLInputElement>(
        `input[name="${INPUT_OF_FIELD[focus.field]}"]`,
    )!;
    input.focus();
    if (focus.selection) {
        const end = input.value.length;
        const anchor = Math.min(focus.selection.anchor, end);
        const caret = Math.min(focus.selection.focus, end);
        input.setSelectionRange(
            Math.min(anchor, caret),
            Math.max(anchor, caret),
            caret < anchor ? "backward" : "forward",
        );
    }
}
