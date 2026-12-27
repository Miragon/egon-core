import { assign } from "min-dash";
import PaletteProvider, {
    PaletteEntries,
    PaletteEntriesCallback,
    PaletteEntry,
} from "diagram-js/lib/features/palette/PaletteProvider";
import Create from "diagram-js/lib/features/create/Create";
import ElementFactory from "diagram-js/lib/core/ElementFactory";
import SpaceTool from "diagram-js/lib/features/space-tool/SpaceTool";
import LassoTool from "diagram-js/lib/features/lasso-tool/LassoTool";
import Palette from "diagram-js/lib/features/palette/Palette";
import { IconDictionaryService } from "../../../iconSet/service";
import { ElementType } from "../../../story/domain/elementTypes";
import type { IconOffer } from "../../../story/domain/iconOffers";
import EventBus from "diagram-js/lib/core/EventBus";
import { onEditorEvent } from "../events/editorEvents";
import type { PointerlessPlacement } from "./PointerlessPlacement";
import { iconCssClass } from "../../../iconSet/domain/iconCssClass";

export class DomainStoryPaletteProvider implements PaletteProvider {
    static $inject: string[] = [
        "palette",
        "eventBus",
        "create",
        "elementFactory",
        "spaceTool",
        "lassoTool",
        "domainStoryIconDictionaryService",
        "pointerlessPlacement",
    ];

    constructor(
        palette: Palette,
        eventBus: EventBus,
        private readonly create: Create,
        private readonly elementFactory: ElementFactory,
        private readonly spaceTool: SpaceTool,
        private readonly lassoTool: LassoTool,
        private readonly iconDictionaryService: IconDictionaryService,
        private readonly pointerlessPlacement: PointerlessPlacement,
    ) {
        palette.registerProvider(this);

        onEditorEvent(eventBus, "dst.config.changed", () => {
            // _rebuild, not _update: only _rebuild re-queries the providers and
            // guards against an uninitialized palette.
            // @ts-expect-error palette is not typed correctly
            palette._rebuild();
        });
    }

    getPaletteEntries(): PaletteEntriesCallback | PaletteEntries {
        return this.initPalette();
    }

    private initPalette(): PaletteEntries {
        const actions: Record<string, PaletteEntry> = {};

        // The key names the group as well: one icon may be offered for actors
        // and for work objects.
        this.iconDictionaryService
            .iconOffers(ElementType.ACTOR)
            .forEach((offer) => {
                actions[`domainStory-actor${offer.iconName}`] =
                    this.offerAction(offer, "actor");
            });

        actions["actor-separator"] = {
            group: "actor",
            separator: true,
            action: () => {},
        };

        this.iconDictionaryService
            .iconOffers(ElementType.WORK_OBJECT)
            .forEach((offer) => {
                actions[`domainStory-workObject${offer.iconName}`] =
                    this.offerAction(offer, "workObject");
            });

        actions["workObject-separator"] = {
            group: "workObject",
            separator: true,
            action: () => {},
        };
        actions["domainStory-group"] = this.createAction(
            ElementType.GROUP,
            "group",
            "icon-domain-story-tool-group",
            "group",
            {},
        );
        actions["group-separator"] = {
            group: "group",
            separator: true,
            action: () => {},
        };
        actions["lasso-tool"] = {
            group: "tools",
            className: "icon-domain-story-lasso-tool",
            title: "Activate the lasso tool",
            action: {
                click: (event: any) => {
                    this.lassoTool.activateSelection(event);
                },
            },
        };
        actions["space-tool"] = {
            group: "tools",
            className: "icon-domain-story-space-tool",
            title: "Activate the create/remove space tool",
            action: {
                click: (event: any) => {
                    this.spaceTool.activateSelection(event, false, false);
                },
            },
        };

        return actions;
    }

    private offerAction(offer: IconOffer, group: string): PaletteEntry {
        return this.createAction(
            offer.type,
            group,
            iconCssClass(offer.iconName),
            offer.iconName,
            {},
        );
    }

    private createAction(
        type: any,
        group: string,
        className: string,
        title: string,
        options: any,
    ): PaletteEntry {
        const newShape = () => {
            const shape = this.elementFactory.createShape(
                assign({ type: type }, options),
            );

            assign(shape.businessObject, {
                id: shape.id,
            });

            return shape;
        };
        const followPointer = (event: any) => {
            this.create.start(event, newShape());
        };

        return {
            group: group,
            className: className,
            title: "Create " + (title || group),
            action: {
                // Counts no clicks either, so only a click is asked.
                dragstart: followPointer,
                click: (event: any) => {
                    if (isClickWithoutPointer(event)) {
                        this.pointerlessPlacement.place(newShape());
                    } else {
                        followPointer(event);
                    }
                },
            },
        };
    }
}

/**
 * A pointer's click counts its clicks from 1. One from Enter or Space on a
 * focused entry, a screen reader or a switch device counts none.
 */
function isClickWithoutPointer(event: UIEvent): boolean {
    return event.detail === 0;
}
