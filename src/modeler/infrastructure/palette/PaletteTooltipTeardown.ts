import type EventBus from "diagram-js/lib/core/EventBus";
import type HoverTooltip from "diagram-js/lib/features/hover-tooltip/HoverTooltip";
import { listen } from "../../../shared/infrastructure/eventBusListeners";

/** The private show timer of diagram-js's hover tooltip. */
interface PendingHoverTooltip {
    _showTimer?: ReturnType<typeof setTimeout> | null;
}

/**
 * diagram-js's hover tooltip keeps its show timer running when the diagram
 * is destroyed, and the timer then mounts the tooltip into a canvas that is
 * gone. A session must clean up on `diagram.destroy` (ADR ARC-6), so the
 * core cancels the timer for it.
 */
export class PaletteTooltipTeardown {
    static $inject: string[] = ["eventBus", "hoverTooltip"];

    constructor(eventBus: EventBus, hoverTooltip: HoverTooltip) {
        listen(eventBus, "diagram.destroy", () => {
            clearTimeout(
                (hoverTooltip as unknown as PendingHoverTooltip)._showTimer ??
                    undefined,
            );
        });
    }
}
