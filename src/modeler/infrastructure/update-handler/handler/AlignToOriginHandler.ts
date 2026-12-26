import type { CommandContext } from "diagram-js/lib/command/CommandStack";
import type Canvas from "diagram-js/lib/core/Canvas";
import type EventBus from "diagram-js/lib/core/EventBus";
import type { Connection, Element, Shape } from "diagram-js/lib/model/Types";
import { isConnection } from "diagram-js/lib/util/ModelUtil";
import type { Point } from "diagram-js/lib/util/Types";

import { listen } from "../../../../shared/infrastructure/eventBusListeners";

export interface AlignToOriginContext {
    /** Every element of the story, members of groups included. */
    readonly elements: Element[];
    readonly adjustment: Point;
}

/** diagram-js leaves `original` out of its types. */
interface DockedPoint extends Point {
    /** Where the connection docks inside its element. */
    original?: Point;
}

/**
 * Below the default priority: the label editor commits what the user typed
 * when the view moves, so it must have closed first, as after any command.
 * Above the listeners that hear of the command once the editor has reacted.
 */
const AFTER_THE_LABEL_EDITOR = 900;

/**
 * Moves the whole story as one undo step (ADR EDT-1, EDT-5), and lets the
 * view follow, so the user sees the story where it was. The view is no part
 * of the story: it follows once the command stack has changed, in the
 * direction of the execute, undo or redo that ran.
 *
 * It writes the positions itself instead of running diagram-js's move
 * commands: no element changes its container, and only `DomainStoryUpdater`
 * runs the commands that can do that (ADR ARC-7).
 */
export class AlignToOriginHandler {
    static $inject: string[] = ["canvas", "eventBus"];

    private movedBy: Point | undefined;

    constructor(
        private readonly canvas: Canvas,
        eventBus: EventBus,
    ) {
        listen(
            eventBus,
            "commandStack.changed",
            () => this.followStory(),
            AFTER_THE_LABEL_EDITOR,
        );
    }

    execute(context: CommandContext): Element[] {
        const { elements, adjustment } = context as AlignToOriginContext;
        return this.move(elements, adjustment);
    }

    revert(context: CommandContext): Element[] {
        const { elements, adjustment } = context as AlignToOriginContext;
        return this.move(elements, { x: -adjustment.x, y: -adjustment.y });
    }

    private move(elements: Element[], delta: Point): Element[] {
        elements.forEach((element) => moveElement(element, delta));
        this.movedBy = delta;
        return elements;
    }

    private followStory(): void {
        const movedBy = this.movedBy;
        if (!movedBy) return;
        this.movedBy = undefined;
        const { scale } = this.canvas.viewbox();
        this.canvas.scroll({ dx: -movedBy.x * scale, dy: -movedBy.y * scale });
    }
}

function moveElement(element: Element, delta: Point): void {
    if (!isConnection(element)) {
        movePoint(element as Shape, delta);
        return;
    }
    const waypoints: DockedPoint[] = (element as Connection).waypoints;
    for (const waypoint of waypoints) {
        movePoint(waypoint, delta);
        if (waypoint.original) movePoint(waypoint.original, delta);
    }
}

function movePoint(point: Point, delta: Point): void {
    point.x += delta.x;
    point.y += delta.y;
}
