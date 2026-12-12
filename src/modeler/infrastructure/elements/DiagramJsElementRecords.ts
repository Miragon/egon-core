import type Canvas from "diagram-js/lib/core/Canvas";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type { ElementLike } from "diagram-js/lib/model/Types";
import { isConnection } from "diagram-js/lib/util/ModelUtil";

import type {
    ElementRecord,
    LiveElementRecord,
} from "../../../story/domain/elementRecord";
import type { ElementRecordsPort } from "../../../story/domain/ports/ElementRecordsPort";
import { savedElementRecord } from "../../../story/domain/savedElementRecord";
import type { LiveWaypoint } from "../../../story/domain/waypoint";

/** What the export reads of a diagram-js element. */
interface RecordedItem {
    readonly type: string;
    readonly businessObject: LiveElementRecord;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly parent: { readonly id: string; readonly type?: string };
    readonly source: { readonly id: string };
    readonly target: { readonly id: string };
    readonly waypoints: readonly LiveWaypoint[];
}

/**
 * The element records of the domain story, read from the element registry on
 * every call. It translates only: it hands `savedElementRecord` the live
 * record and what the canvas holds of the element, and that decides what a
 * saved record holds (ADR ARC-4, ADR ARC-7).
 */
export class DiagramJsElementRecords implements ElementRecordsPort {
    static $inject = ["canvas", "elementRegistry"];

    constructor(
        private readonly canvas: Canvas,
        private readonly elementRegistry: ElementRegistry,
    ) {}

    elementRecords(): ElementRecord[] {
        const background = this.canvas.getRootElement();
        return this.elementRegistry
            .getAll()
            .filter((element) => element !== background)
            .map(recordOf);
    }
}

function recordOf(element: ElementLike): ElementRecord {
    const item = element as unknown as RecordedItem;
    if (isConnection(element)) {
        return savedElementRecord(item.businessObject, {
            type: item.type,
            sourceId: item.source.id,
            targetId: item.target.id,
            waypoints: item.waypoints,
        });
    }
    const { type, x, y, width, height, parent } = item;
    return savedElementRecord(item.businessObject, {
        type,
        x,
        y,
        width,
        height,
        container: { id: parent.id, type: parent.type },
    });
}
