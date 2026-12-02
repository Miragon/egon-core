import type Diagram from "diagram-js";
import type EventBus from "diagram-js/lib/core/EventBus";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";

import {
    IconDictionaryService,
    IconSetImportExportService,
} from "../../iconSet/service";
import { ElementTypes, getIconId } from "../../story/domain/elementTypes";
import { Dictionary } from "../../story/domain/dictionary";
import { hostEventDebounceMs } from "../../shared/infrastructure/debounce";
import type { EditorSessionOwner } from "./EditorSessionOwner";
import { fireEditorEvent } from "./events/editorEvents";
import { HostEventHub } from "./events/HostEventHub";
import { iconHostEventChannels } from "./events/hostEventChannels";
import type { ElementRegistryService } from "../service/ElementRegistryService";

import { IconPort } from "../domain/ports";
import {
    IconCategory,
    IconConfiguration,
    IconSet,
    IconSetData,
} from "../../iconSet/domain/IconTypes";

export class DiagramJsIconAdapter implements IconPort {
    private readonly sessionOwner?: EditorSessionOwner;
    private readonly fixedDiagram?: Diagram;
    private readonly stopFollowingPromotions?: () => void;
    private readonly hostEvents: HostEventHub<
        ReturnType<typeof iconHostEventChannels>
    >;

    constructor(diagramOrOwner: Diagram | EditorSessionOwner) {
        if ("getActiveDiagram" in diagramOrOwner) {
            this.sessionOwner = diagramOrOwner;
        } else {
            this.fixedDiagram = diagramOrOwner;
        }
        const diagram = this.diagram();
        this.hostEvents = new HostEventHub(
            this.eventBus(diagram),
            iconHostEventChannels(() => this.getIcons()),
            hostEventDebounceMs(diagram),
        );
        this.stopFollowingPromotions = this.sessionOwner?.onPromotion(
            (_previous, current) =>
                this.hostEvents.sessionChanged(current.eventBus),
        );
    }

    loadIcons(icons: Partial<IconSetData>): void {
        const iconSetConfig =
            this.iconSetImportExportService().createIconSetConfiguration({
                // Fall back to the loaded name, or reloading icons after an
                // import strips the icon-set name from the next export.
                name:
                    icons.name ?? this.iconDictionaryService().getIconSetName(),
                actors: icons.actors ?? {},
                workObjects: icons.workObjects ?? {},
            });

        this.iconSetImportExportService().loadConfiguration(iconSetConfig);
        this.fireIconsChangedEvent();
    }

    addIcon(category: IconCategory, name: string, svg: string): void {
        const diagram = this.diagram();
        const elementType = this.toElementType(category);
        const iconDictionaryService = this.iconDictionaryService(diagram);

        const sanitized = iconDictionaryService.upsertIconForType(
            elementType,
            name,
            svg,
        );
        this.addIconToCss(iconDictionaryService, name, sanitized);
        this.repaintMatchingIcons(diagram, name);
        this.fireIconsChangedEvent(diagram);
    }

    removeIcon(category: IconCategory, name: string): void {
        const elementType = this.toElementType(category);
        this.iconDictionaryService().unregisterIconForType(elementType, name);
        this.fireIconsChangedEvent();
    }

    getIcons(): IconSet {
        const config =
            this.iconSetImportExportService().getCurrentConfigurationForExport();
        return {
            actors: config?.actors ?? {},
            workObjects: config?.workObjects ?? {},
        };
    }

    hasIcon(category: IconCategory, name: string): boolean {
        const icons = this.getIcons();
        const iconMap = category === "actor" ? icons.actors : icons.workObjects;
        return name in iconMap;
    }

    getIconConfiguration(): IconConfiguration {
        const dictionary = this.iconDictionaryService();
        const used = this.diagram()
            .get<ElementRegistryService>("domainStoryElementRegistryService")
            .getUsedIcons();
        return {
            name: dictionary.getIconSetName(),
            catalog: dictionary.getFullDictionary().toRecord(),
            selected: {
                actor: [...dictionary.getActorsDictionary().keysArray()],
                workObject: [
                    ...dictionary.getWorkObjectsDictionary().keysArray(),
                ],
            },
            used: {
                actor: [...new Set(used.actors)],
                workObject: [...new Set(used.workObjects)],
            },
        };
    }

    setIconOrder(category: IconCategory, names: readonly string[]): void {
        if (this.iconDictionaryService().setIconOrder(category, names)) {
            this.fireIconsChangedEvent();
        }
    }

    onIconsChanged(callback: (icons: IconSet) => void): void {
        this.hostEvents.subscribe("icons.changed", callback);
    }

    offIconsChanged(callback: (icons: IconSet) => void): void {
        this.hostEvents.unsubscribe("icons.changed", callback);
    }

    /** Must run before the injector is destroyed: callbacks read its services. */
    destroy(): void {
        this.hostEvents.destroy();
        this.stopFollowingPromotions?.();
    }

    private toElementType(category: IconCategory): ElementTypes {
        return category === "actor"
            ? ElementTypes.ACTOR
            : ElementTypes.WORKOBJECT;
    }

    private addIconToCss(
        iconDictionaryService: IconDictionaryService,
        name: string,
        svg: string,
    ): void {
        const dict = new Dictionary<string>();
        dict.set(name, svg);
        iconDictionaryService.addIconsToCss(dict);
    }

    private repaintMatchingIcons(diagram: Diagram, name: string): void {
        const matchingShapes = diagram
            .get<ElementRegistry>("elementRegistry")
            .getAll()
            .filter((element) => {
                const type = element["type"];
                return (
                    !element["labelTarget"] &&
                    typeof type === "string" &&
                    (type.startsWith(ElementTypes.ACTOR) ||
                        type.startsWith(ElementTypes.WORKOBJECT)) &&
                    getIconId(type) === name
                );
            });

        if (matchingShapes.length > 0) {
            fireEditorEvent(this.eventBus(diagram), "elements.changed", {
                elements: matchingShapes,
            });
        }
    }

    private fireIconsChangedEvent(diagram: Diagram = this.diagram()): void {
        fireEditorEvent(this.eventBus(diagram), "dst.config.changed", {
            iconSet: this.getIconsFrom(diagram),
        });
    }

    private diagram(): Diagram {
        return this.sessionOwner?.getActiveDiagram() ?? this.fixedDiagram!;
    }

    private eventBus(diagram: Diagram = this.diagram()): EventBus {
        return diagram.get<EventBus>("eventBus");
    }

    private iconDictionaryService(
        diagram: Diagram = this.diagram(),
    ): IconDictionaryService {
        return diagram.get<IconDictionaryService>(
            "domainStoryIconDictionaryService",
        );
    }

    private iconSetImportExportService(
        diagram: Diagram = this.diagram(),
    ): IconSetImportExportService {
        return diagram.get<IconSetImportExportService>(
            "domainStoryIconSetImportExportService",
        );
    }

    private getIconsFrom(diagram: Diagram): IconSet {
        const config =
            this.iconSetImportExportService(
                diagram,
            ).getCurrentConfigurationForExport();
        return {
            actors: config?.actors ?? {},
            workObjects: config?.workObjects ?? {},
        };
    }
}
