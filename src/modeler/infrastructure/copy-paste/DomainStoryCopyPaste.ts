import { forEach, isArray } from "min-dash";
import EventBus from "diagram-js/lib/core/EventBus";
import { DomainStoryPropertyCopy } from "./DomainStoryPropertyCopy";
import { getBusinessObject } from "../../../shared/infrastructure/util";
import { isLabel } from "diagram-js/lib/util/ModelUtil";
import { fieldsAPasteKeeps } from "../../../story/domain/copiedElement";

const LOW_PRIORITY = 750;

/**
 * The descriptor key that carries what a paste keeps from copy to paste. Every
 * paste gets its own shallow copy of the descriptor, so deleting the key there
 * keeps it in the clipboard for the next paste and off the created shape.
 */
const KEPT_BY_PASTE = "fieldsAPasteKeeps";

export class DomainStoryCopyPaste {
    static $inject: string[] = ["domainStoryPropertyCopy", "eventBus"];

    constructor(
        private readonly domainStoryPropertyCopy: DomainStoryPropertyCopy,
        eventBus: EventBus,
    ) {
        eventBus.on(
            "copyPaste.copyElement",
            LOW_PRIORITY,
            function (context: any) {
                const descriptor = context.descriptor,
                    element = context.element;

                const businessObject = (descriptor.oldBusinessObject =
                    getBusinessObject(element));

                descriptor.type = element.type;

                // Taken now, so a later edit of the original does not reach
                // the paste.
                descriptor[KEPT_BY_PASTE] = fieldsAPasteKeeps(businessObject);

                if (isLabel(descriptor)) {
                    return descriptor;
                }
            },
        );

        eventBus.on("copyPaste.pasteElement", (context: any) => {
            const cache = context.cache,
                descriptor = context.descriptor,
                oldBusinessObject = descriptor.oldBusinessObject,
                newBusinessObject: Record<string, any> = {};

            // An external label shares its target's business object.
            if (isLabel(descriptor)) {
                descriptor.businessObject = getBusinessObject(
                    cache[descriptor.labelTarget],
                );

                return;
            }

            descriptor.businessObject =
                this.domainStoryPropertyCopy.copyElement(
                    oldBusinessObject,
                    newBusinessObject,
                );

            // `copyElement` without `propertyNames` copies nothing, so paste must
            // set `type` itself; the renderer must not patch it in (ADR ARC-4).
            newBusinessObject["type"] = descriptor.type;

            // Written before diagram-js runs the paste's create command, so
            // the command, its change event and undo all include them
            // (ADR ARC-7).
            Object.assign(newBusinessObject, descriptor[KEPT_BY_PASTE]);

            removeProperties(descriptor, ["oldBusinessObject", KEPT_BY_PASTE]);
        });
    }
}

function removeProperties(element: any, properties: any) {
    if (!isArray(properties)) {
        properties = [properties];
    }

    forEach(properties, function (property: any) {
        if (element[property]) {
            delete element[property];
        }
    });
}
