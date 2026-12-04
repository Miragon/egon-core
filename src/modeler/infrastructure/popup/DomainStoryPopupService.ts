import EventBus from "diagram-js/lib/core/EventBus";
import { isActivity } from "../../../story/domain/elementPredicates";
import { html, render } from "diagram-js/lib/ui";
import PopupMenu from "../../../shared/infrastructure/ui/PopupMenu";
import { ActivityCanvasObject } from "../../../story/domain/canvasObject";
import CommandStack from "diagram-js/lib/command/CommandStack";
import { ElementRegistryService } from "../../service/ElementRegistryService";
import { changesActivity } from "../../../story/domain/activityEdit";
import Canvas from "diagram-js/lib/core/Canvas";
import ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type { SuspendedActivityPopup } from "../../domain/ports/EditorSessionPort";

/** What the popup's fields hold, entered but not confirmed. */
interface ActivityPopupInput {
    readonly label: string;
    /** `undefined` when the popup has no number field. */
    readonly sequenceNumber: number | undefined;
    readonly allowsParallelActivities: boolean;
}

export class DomainStoryPopupService {
    static $inject: string[] = [
        "canvas",
        "eventBus",
        "commandStack",
        "domainStoryElementRegistryService",
        "elementRegistry",
    ];

    private popupMount: HTMLElement | null = null;
    private popupElement: HTMLElement | null = null;
    private openActivity: ActivityCanvasObject | null = null;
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
        private readonly elementRegistryService: ElementRegistryService,
        private readonly elementRegistry: ElementRegistry,
    ) {
        this.eventBus.on("element.dblclick", (event: any) => {
            const { element } = event;
            if (isActivity(element)) {
                this.open(element);
            }
        });
        this.eventBus.on("diagram.destroy", this.destroy);
    }

    /**
     * Closes the open popup without confirming it and hands back what its
     * fields hold (ADR EDT-7).
     */
    suspend(): SuspendedActivityPopup | undefined {
        const activity = this.openActivity;
        if (!activity || !this.popupElement) {
            return undefined;
        }
        const input = this.readInput(this.popupElement);
        this.close();
        return {
            interaction: "activityPopup",
            elementId: activity.id,
            ...input,
        };
    }

    /** Reopens a suspended popup, placed for the current view, with its input. */
    resume({
        elementId,
        label,
        sequenceNumber,
        allowsParallelActivities,
    }: SuspendedActivityPopup): void {
        const element = this.elementRegistry.get(elementId);
        if (!element || !isActivity(element)) {
            return;
        }
        this.open(element as ActivityCanvasObject, {
            label,
            sequenceNumber,
            allowsParallelActivities,
        });
    }

    /** `input` fills the fields with what was entered before, not with the activity's values. */
    open(element: ActivityCanvasObject, input?: ActivityPopupInput) {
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

        const isActivityFromActor =
            !!this.elementRegistryService.getActivityFromActorById(
                element.businessObject.id,
            );

        render(
            html`<${PopupMenu}
                x=${position.x}
                y=${position.y}
                label=${input ? input.label : element.businessObject.name}
                index=${
                    input ? input.sequenceNumber : element.businessObject.number
                }
                isMultiple=${
                    input
                        ? input.allowsParallelActivities
                        : element.businessObject.multipleNumberAllowed
                }
                displayNumber=${isActivityFromActor}
                onUpdate=${onUpdate}
                onCancel=${onCancel}
            />`,
            mount,
        );

        this.popupElement = mount.firstElementChild as HTMLElement | null;
        this.popupElement?.setAttribute("data-numbering-popup", "true");

        // Defer registration so the double-click that opened the popup cannot
        // immediately submit it as an outside click.
        this.outsideClickRegistrationTimer = setTimeout(() => {
            this.outsideClickRegistrationTimer = null;
            document.addEventListener("click", this.handleOutsideClick, true);
        }, 0);
    }

    private close() {
        if (this.outsideClickRegistrationTimer !== null) {
            clearTimeout(this.outsideClickRegistrationTimer);
            this.outsideClickRegistrationTimer = null;
        }

        document.removeEventListener("click", this.handleOutsideClick, true);

        if (this.popupMount) {
            render(null, this.popupMount);
            this.popupMount.remove();
        }

        this.popupMount = null;
        this.popupElement = null;
        this.openActivity = null;
        this.currentUpdateCallback = null;
    }

    private destroy = () => {
        this.close();
    };

    /**
     * Only executes `activity.changed`; any direct model write would escape undo.
     * An unchanged confirmation runs no command (ADR EDT-5).
     */
    private handleUpdate = (
        element: ActivityCanvasObject,
        label: string,
        number: number | undefined,
        isMultiple: boolean,
    ) => {
        // `PopupMenu` reports an empty number field as 0; "no number" has to
        // reach the handler as undefined, not as a number to cascade from.
        const newNumber = number || undefined;
        const businessObject = element.businessObject;
        const edit = {
            label,
            sequenceNumber: newNumber,
            allowsParallelActivities: isMultiple,
        };
        const current = {
            label: businessObject.name,
            number: businessObject.number,
            multipleNumberAllowed: businessObject.multipleNumberAllowed,
        };
        if (!changesActivity(current, edit)) return;

        this.commandStack.execute("activity.changed", {
            businessObject,
            element,
            newLabel: label,
            newNumber,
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

    private calculatePosition(element: ActivityCanvasObject) {
        const point1 = element["waypoints"][0];
        const point2: any =
            element["waypoints"][element["waypoints"].length - 1];
        const canvasX = (point1.x + point2.x) / 2;
        const canvasY = (point1.y + point2.y) / 2;

        const viewbox = this.canvas.viewbox();
        return {
            x: (canvasX - viewbox.x) * viewbox.scale,
            y: (canvasY - viewbox.y) * viewbox.scale,
        };
    }
}
