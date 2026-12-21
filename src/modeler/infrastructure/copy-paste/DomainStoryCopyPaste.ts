import EventBus from "diagram-js/lib/core/EventBus";
import { getBusinessObject } from "../../../shared/infrastructure/util";
import { isLabel } from "diagram-js/lib/util/ModelUtil";
import { fieldsAPasteKeeps } from "../../../story/domain/copiedElement";
import { listen } from "../../../shared/infrastructure/eventBusListeners";

const LOW_PRIORITY = 750;

/**
 * The descriptor key that carries what a paste keeps from copy to paste. Every
 * paste gets its own shallow copy of the descriptor, so deleting the key there
 * keeps it in the clipboard for the next paste and off the created shape.
 */
const KEPT_BY_PASTE = "fieldsAPasteKeeps";

export class DomainStoryCopyPaste {
    static $inject: string[] = ["eventBus"];

    constructor(eventBus: EventBus) {
        listen(
            eventBus,
            "copyPaste.copyElement",
            function (context: any) {
                const descriptor = context.descriptor,
                    element = context.element;

                const businessObject = getBusinessObject(element);

                descriptor.type = element.type;

                // Taken now, so a later edit of the original does not reach
                // the paste.
                descriptor[KEPT_BY_PASTE] = fieldsAPasteKeeps(businessObject);

                // A label shares its target's business object, which the
                // target's own copy carries: later listeners leave it alone.
                if (isLabel(descriptor)) {
                    context.stopPropagation();
                }
            },
            LOW_PRIORITY,
        );

        listen(eventBus, "copyPaste.pasteElement", (context: any) => {
            const cache = context.cache,
                descriptor = context.descriptor,
                newBusinessObject: Record<string, any> = {};

            // An external label shares its target's business object.
            if (isLabel(descriptor)) {
                descriptor.businessObject = getBusinessObject(
                    cache[descriptor.labelTarget],
                );

                return;
            }

            descriptor.businessObject = newBusinessObject;

            // Paste sets `type` itself; the renderer must not patch it in
            // (ADR ARC-4).
            newBusinessObject["type"] = descriptor.type;

            // Written before diagram-js runs the paste's create command, so
            // the command, its change event and undo all include them
            // (ADR ARC-7).
            Object.assign(newBusinessObject, descriptor[KEPT_BY_PASTE]);

            delete descriptor[KEPT_BY_PASTE];
        });
    }
}
