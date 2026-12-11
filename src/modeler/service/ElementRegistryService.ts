import { ElementRegistryPort } from "../domain/ports/ElementRegistryPort";
import {
    ActivityCanvasObject,
    CanvasObject,
} from "../../story/domain/canvasObject";
import { getIconId } from "../../story/domain/elementTypes";
import {
    isActivity,
    isActor,
    isGroup,
    isWorkObject,
} from "../../story/domain/elementPredicates";
import { SequencedActivity } from "../../story/domain/activitySequence";
import { GroupCanvasObject } from "../../story/domain/groupCanvasObject";
import { UsedIconList } from "../../story/domain/UsedIconList";
import type { LabeledElement } from "../../labelDictionary/domain/labeledElement";

export class ElementRegistryService {
    static $inject: string[] = ["elementRegistry"];

    constructor(private readonly registry: ElementRegistryPort) {}

    createObjectListForDSTDownload(): CanvasObject[] {
        const allObjectsFromCanvas = this.getAllCanvasObjects();
        const groups = this.getAllGroups();
        const objectList: CanvasObject[] = [];

        this.fillListOfCanvasObjects(allObjectsFromCanvas, objectList, groups);

        return objectList;
    }

    getAllActivities(): ActivityCanvasObject[] {
        const activities: ActivityCanvasObject[] = [];

        this.getAllCanvasObjects().forEach((element) => {
            if (isActivity(element)) {
                activities.push(element as ActivityCanvasObject);
            }
        });
        return activities;
    }

    getAllCanvasObjects(): CanvasObject[] {
        const allObjects: CanvasObject[] = [];
        const groupObjects: GroupCanvasObject[] = [];

        this.checkChildForGroup(groupObjects, allObjects);

        return allObjects;
    }

    getAllGroups(): GroupCanvasObject[] {
        const groupObjects: GroupCanvasObject[] = [];
        const allObjects: CanvasObject[] = [];

        // The registry lists every element, nested groups included.
        this.checkChildForGroup(groupObjects, allObjects);

        return groupObjects;
    }

    /**
     * The snapshot `ActivitySequence` decides on, built once per command
     * (ADR ARC-7). Verbatim: a missing field stays undefined and an invalid
     * sequence number stays as recorded, because only the domain judges them.
     */
    sequencedActivities(): SequencedActivity[] {
        return this.getAllActivities().map((activity) => ({
            id: activity.id,
            sourceType: activity.source?.type,
            sequenceNumber: activity.businessObject.number,
            allowsParallelActivities:
                activity.businessObject.multipleNumberAllowed,
        }));
    }

    /**
     * The snapshot the label dictionary projection reads, built per call
     * (ADR ARC-7). Verbatim: a missing label stays undefined, because only
     * the domain decides which labels count.
     */
    labeledElements(): LabeledElement[] {
        const labeledElements: LabeledElement[] = [];
        for (const element of this.getAllCanvasObjects()) {
            const id = element.id;
            const label = element.businessObject.name;
            if (isActivity(element)) {
                labeledElements.push({ id, category: "activity", label });
            } else if (isWorkObject(element)) {
                labeledElements.push({
                    id,
                    category: "workObject",
                    label,
                    iconName: getIconId(element.type),
                });
            }
        }
        return labeledElements;
    }

    getUsedIcons(): UsedIconList {
        const actors = this.getAllActors();
        const workObjects = this.getAllWorkObjects();

        return {
            actors: actors.map((a) => getIconId(a.type)),
            workObjects: workObjects.map((w) => getIconId(w.type)),
        };
    }

    getAllWorkObjects() {
        return this.getAllCanvasObjects().filter((co) => isWorkObject(co));
    }

    private fillListOfCanvasObjects(
        allObjectsFromCanvas: CanvasObject[],
        objectList: CanvasObject[],
        groups: GroupCanvasObject[],
    ): void {
        allObjectsFromCanvas.forEach((canvasElement) => {
            if (isActivity(canvasElement)) {
                objectList.push(canvasElement);
            }

            // ensure that Activities are always after Actors, Workobjects and Groups in .dst files
            else {
                if (!objectList.includes(canvasElement)) {
                    objectList.unshift(canvasElement);
                }
            }
        });

        groups.forEach((group) => {
            objectList.push(group);
        });
    }

    private checkChildForGroup(
        groupObjects: GroupCanvasObject[],
        allObjects: CanvasObject[],
    ): void {
        const registryElementNames = this.registry.getAll();
        for (const entry of registryElementNames) {
            if (entry.businessObject) {
                const type = entry["type"];
                if (isGroup(entry)) {
                    groupObjects.push(<GroupCanvasObject>entry);
                } else if (type) {
                    allObjects.push(<CanvasObject>entry);
                }
            }
        }
    }

    private getAllActors() {
        return this.getAllCanvasObjects().filter((co) => isActor(co));
    }
}
