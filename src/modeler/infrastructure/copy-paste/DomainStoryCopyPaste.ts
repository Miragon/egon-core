import EventBus from "diagram-js/lib/core/EventBus";
import { getBusinessObject } from "../../../shared/infrastructure/util";
import { isLabel } from "diagram-js/lib/util/ModelUtil";
import {
    fieldsAPasteKeeps,
    iconAPasteNeeds,
    pasteKeepsArtwork,
} from "../../../story/domain/copiedElement";
import type { IconDictionaryService } from "../../../iconSet/service";
import {
    listen,
    type CancelableEvent,
} from "../../../shared/infrastructure/eventBusListeners";

const LOW_PRIORITY = 750;

/**
 * The descriptor key that carries what a paste keeps from copy to paste. Every
 * paste gets its own shallow copy of the descriptor, so deleting the key there
 * keeps it in the clipboard for the next paste and off the created shape.
 */
const KEPT_BY_PASTE = "fieldsAPasteKeeps";

/**
 * The descriptor key that names the icon a paste needs artwork for. It stays
 * on the clipboard, which outlives an import, so every paste asks again.
 */
const ICON_NEEDED = "iconAPasteNeeds";

/** What diagram-js keeps on the clipboard: descriptors by depth. */
type CopiedTree = Record<string, Array<Record<string, unknown>>>;

export class DomainStoryCopyPaste {
    static $inject: string[] = ["eventBus", "domainStoryIconDictionaryService"];

    constructor(eventBus: EventBus, icons: IconDictionaryService) {
        const hasArtwork = (iconName: string) => icons.hasArtwork(iconName);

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
                const iconNeeded = iconAPasteNeeds(businessObject, hasArtwork);
                if (iconNeeded !== undefined) {
                    descriptor[ICON_NEEDED] = iconNeeded;
                }

                // A label shares its target's business object, which the
                // target's own copy carries: later listeners leave it alone.
                if (isLabel(descriptor)) {
                    context.stopPropagation();
                }
            },
            LOW_PRIORITY,
        );

        // What was copied may come from an earlier story document, whose
        // icons the shown one may lack: such a paste draws nothing at all,
        // rather than elements without the artwork they were copied with.
        listen(
            eventBus,
            "copyPaste.pasteElements",
            (context: CancelableEvent & { tree?: CopiedTree }) => {
                const neededIcons = Object.values(context.tree ?? {})
                    .flat()
                    .map((descriptor) => descriptor[ICON_NEEDED])
                    .filter(
                        (iconName): iconName is string =>
                            typeof iconName === "string",
                    );
                if (!pasteKeepsArtwork(neededIcons, hasArtwork)) {
                    context.stopPropagation();
                    context.preventDefault();
                }
            },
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
            delete descriptor[ICON_NEEDED];
        });
    }
}
