import type { ActivityBusinessObject } from "../../story/domain/activityBusinessObject";
import type { BusinessObject } from "../../story/domain/businessObject";
import type {
    ActivityCanvasObject,
    CanvasObject,
    RootObject,
} from "../../story/domain/canvasObject";
import { ElementTypes } from "../../story/domain/elementTypes";

/**
 * Element records linked the way the canvas holds them: connections point at
 * their source and target, every other element lists its incoming and
 * outgoing connections, and members point at their group. Domain code that
 * walks the story (replay, numbering) reads this structure.
 */
export interface ElementGraph {
    /** Every element, in the order the records list them. */
    readonly elements: readonly CanvasObject[];
    readonly groups: readonly CanvasObject[];
    /** Throws for an id that is not in the story, so a typo fails loudly. */
    element(id: string): CanvasObject;
}

function isConnectionRecord(record: BusinessObject): boolean {
    return (
        record.type === ElementTypes.ACTIVITY ||
        record.type === ElementTypes.CONNECTION
    );
}

export function missingElementError(id: string): Error {
    return new Error(`No element ${JSON.stringify(id)} in the story`);
}

/** Records whose `source`, `target` or `parent` names no element are refused. */
export function linkElements(records: readonly BusinessObject[]): ElementGraph {
    const root: RootObject = { id: "root", children: [] };
    const byId = new Map<string, CanvasObject>();
    const lookUp = (id: string): CanvasObject => {
        const element = byId.get(id);
        if (!element) throw missingElementError(id);
        return element;
    };

    const elements = records.map((record) => {
        const element = {
            id: record.id,
            type: record.type,
            name: record.name,
            text: (record as { text?: string }).text,
            x: record.x,
            y: record.y,
            width: record.width,
            height: record.height,
            pickedColor: record.pickedColor,
            businessObject: record,
            incoming: [],
            outgoing: [],
            attachers: [],
            host: undefined,
            parent: root,
        } as unknown as CanvasObject;
        byId.set(record.id, element);
        return element;
    });

    for (const element of elements) {
        const record = element.businessObject as BusinessObject & {
            parent?: string;
        };
        if (isConnectionRecord(record)) {
            const activityRecord = record as ActivityBusinessObject;
            const connection = element as ActivityCanvasObject;
            connection.source = lookUp(activityRecord.source);
            connection.target = lookUp(activityRecord.target);
            connection.waypoints = activityRecord.waypoints;
            connection.source.outgoing?.push(connection);
            connection.target.incoming?.push(connection);
        }
        const parent = record.parent ? lookUp(record.parent) : root;
        element.parent = parent as CanvasObject | RootObject;
        ((parent as { children?: CanvasObject[] }).children ??= []).push(
            element,
        );
    }

    return {
        elements,
        groups: elements.filter(
            (element) => element.type === ElementTypes.GROUP,
        ),
        element: lookUp,
    };
}
