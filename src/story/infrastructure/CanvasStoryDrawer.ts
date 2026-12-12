import type Canvas from "diagram-js/lib/core/Canvas";
import type ElementFactory from "diagram-js/lib/core/ElementFactory";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type EventBus from "diagram-js/lib/core/EventBus";
import type {
    Connection,
    Label,
    Root,
    Shape,
    ShapeLike,
} from "diagram-js/lib/model/Types";

import type {
    StoryDrawing,
    StoryDrawingPort,
} from "../domain/ports/StoryDrawingPort";
import type {
    PreparedConnection,
    PreparedElement,
} from "../domain/storyDocumentPreparation";

/** Puts a prepared story document on the diagram-js canvas. */
export class CanvasStoryDrawer implements StoryDrawingPort {
    static $inject: string[] = [
        "eventBus",
        "canvas",
        "elementRegistry",
        "elementFactory",
    ];

    constructor(
        private readonly eventBus: EventBus,
        private readonly canvas: Canvas,
        private readonly elementRegistry: ElementRegistry,
        // Typed as the base diagram-js factory so story does not depend on
        // modeler infrastructure, which the architecture tests forbid.
        private readonly elementFactory: ElementFactory<
            Connection,
            Label,
            Root,
            Shape
        >,
    ) {}

    draw({ iconSet, elements, connections }: StoryDrawing): void {
        const drawn = new Map<string, ShapeLike>();

        // Untyped: rule F keeps the typed helper in modeler infrastructure out
        // of this feature, so keep the payload in step with EditorEventMap.
        this.eventBus.fire("dst.config.changed", { iconSet });

        // The draw order puts every group before what lies in it, so the
        // group a member names is always on the canvas already.
        elements.forEach((element) =>
            drawn.set(element.id, this.addShape(element, drawn)),
        );
        connections.forEach((connection) => this.addConnection(connection));
    }

    private addShape(
        element: PreparedElement,
        drawn: ReadonlyMap<string, ShapeLike>,
    ): ShapeLike {
        // The record already carries `parent` exactly where the element is
        // nested, which is the group id EGN persists.
        const record = element.record as unknown as Record<string, unknown>;
        const shape = this.elementFactory.create("shape", {
            businessObject: record,
            id: element.id,
            type: element.type,
            x: element.x,
            y: element.y,
            width: element.width,
            height: element.height,
            name: record["name"] as string,
            ...(typeof record["text"] === "string"
                ? { text: record["text"] }
                : {}),
        });

        if (element.groupId === undefined) {
            return this.canvas.addShape(shape);
        }
        // No `parentIndex`, so diagram-js appends. A NaN index (from an id
        // like "shape_1683") would splice at 0 and reverse the members.
        return this.canvas.addShape(shape, drawn.get(element.groupId));
    }

    private addConnection(prepared: PreparedConnection): void {
        const connection = this.elementFactory.create("connection", {
            businessObject: prepared.record,
            id: prepared.id,
            type: prepared.type,
            name: prepared.record.name,
            waypoints: prepared.waypoints,
            source: this.elementRegistry.get(prepared.sourceId),
            target: this.elementRegistry.get(prepared.targetId),
        } as any);

        this.canvas.addConnection(connection);
    }
}
