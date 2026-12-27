import type Canvas from "diagram-js/lib/core/Canvas";
import type EventBus from "diagram-js/lib/core/EventBus";
import type Dragging from "diagram-js/lib/features/dragging/Dragging";
import type Keyboard from "diagram-js/lib/features/keyboard/Keyboard";
import type MoveCanvas from "diagram-js/lib/navigation/movecanvas/MoveCanvas";

import {
    listenOnPage,
    untilDestroyed,
} from "../../../shared/infrastructure/pageListeners";

/** The prefix under which the hand tool pans on the dragging service. */
const HAND_PAN = "hand.move";

/** What diagram-js binds to its view actions, each with Ctrl or Cmd. */
const VIEW_KEYS: readonly string[] = Object.freeze([
    "+",
    "=",
    "-",
    "0",
    "ArrowLeft",
    "ArrowUp",
    "ArrowRight",
    "ArrowDown",
]);

/**
 * Whether the browser is delivering the user's own view input on the canvas
 * right now (ADR EDT-7): the wheel, a view key, or the pointer of a pan.
 *
 * It holds the last such DOM event and reads its `currentTarget`, which names
 * the node whose listeners are running and is `null` once the event was
 * delivered. So it needs no signal for the end of an input: a listener that
 * stops the event or throws cannot leave an input behind that later calls
 * would be taken for, and a held pan is an input only while the pointer
 * moves.
 */
export class UserViewInput {
    static $inject = [
        "canvas",
        "eventBus",
        "keyboard",
        "moveCanvas",
        "dragging",
    ];

    private readonly container: HTMLElement;
    private onCanvas: Event | undefined;
    private panMove: Event | undefined;

    constructor(
        canvas: Canvas,
        eventBus: EventBus,
        private readonly keyboard: Keyboard,
        private readonly moveCanvas: MoveCanvas,
        private readonly dragging: Dragging,
    ) {
        this.container = canvas.getContainer();
        // While capturing, so an input is known before diagram-js handles it.
        const listening = {
            capture: true,
            passive: true,
            signal: untilDestroyed(eventBus),
        };
        for (const type of ["wheel", "keydown", "mousedown"]) {
            this.container.addEventListener(
                type,
                (event) => {
                    this.onCanvas = event;
                },
                listening,
            );
        }
        // A pan follows the pointer over the whole page.
        listenOnPage(
            eventBus,
            document,
            "mousemove",
            (event) => {
                this.panMove = this.isPanning() ? event : undefined;
            },
            { capture: true },
        );
    }

    isBeingHandled(): boolean {
        return this.isHandledOnCanvas() || isBeingDelivered(this.panMove);
    }

    /**
     * Only at the node where diagram-js listens for it: a host's own box in
     * the canvas, such as a minimap, handles the wheel over it by itself.
     */
    private isHandledOnCanvas(): boolean {
        const event = this.onCanvas;
        switch (event?.type) {
            case "wheel":
                return event.currentTarget === this.container;
            case "keydown":
                return (
                    isBeingDelivered(event) &&
                    event.currentTarget === this.keyboard.getBinding() &&
                    this.isViewKey(event as KeyboardEvent)
                );
            // The press that starts a pan with the hand tool shows the view
            // once more where it is.
            case "mousedown":
                return isBeingDelivered(event) && this.isPanning();
            default:
                return false;
        }
    }

    /**
     * Any other key does something else, such as opening the label editor or
     * undoing, and a view change a module makes on hearing of that is the
     * host's.
     */
    private isViewKey(event: KeyboardEvent): boolean {
        return (
            this.keyboard.isCmd(event) &&
            this.keyboard.isKey([...VIEW_KEYS], event)
        );
    }

    private isPanning(): boolean {
        const drag = this.dragging.context() as { prefix: string } | null;
        return this.moveCanvas.isActive() || drag?.prefix === HAND_PAN;
    }
}

function isBeingDelivered(event: Event | undefined): boolean {
    return event !== undefined && event.currentTarget !== null;
}
