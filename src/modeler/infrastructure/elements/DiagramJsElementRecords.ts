import type Canvas from "diagram-js/lib/core/Canvas";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type { ElementLike } from "diagram-js/lib/model/Types";

import type { BusinessObject } from "../../../story/domain/businessObject";
import type { ElementRecordsPort } from "../../../story/domain/ports/ElementRecordsPort";
import { savedElementRecord } from "../../../story/domain/savedElementRecord";

/** What the export reads of a diagram-js element. */
interface RecordedItem {
    readonly type: string;
    readonly businessObject: BusinessObject;
    readonly width: number;
    readonly height: number;
}

/**
 * The element records of the domain story, read from the element registry on
 * every call. It translates only: `savedElementRecord` decides what a saved
 * record holds (ADR ARC-4, ADR ARC-7).
 */
export class DiagramJsElementRecords implements ElementRecordsPort {
    static $inject = ["canvas", "elementRegistry"];

    constructor(
        private readonly canvas: Canvas,
        private readonly elementRegistry: ElementRegistry,
    ) {}

    elementRecords(): BusinessObject[] {
        const background = this.canvas.getRootElement();
        return this.elementRegistry
            .getAll()
            .filter((element) => element !== background)
            .map(recordOf);
    }
}

function recordOf(element: ElementLike): BusinessObject {
    const { type, businessObject, width, height } =
        element as unknown as RecordedItem;
    return savedElementRecord(type, businessObject, { width, height });
}
