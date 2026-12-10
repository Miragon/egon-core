import type Diagram from "diagram-js";
import type EventBus from "diagram-js/lib/core/EventBus";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";

import {
    IconDictionaryService,
    IconSetImportExportService,
} from "../../iconSet/service";
import { ElementTypes, getIconId } from "../../story/domain/elementTypes";
import { Dictionary, hasRecordEntry } from "../../story/domain/dictionary";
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
    private readonly stopFollowingRenewals?: () => void;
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
        // The bus stays, but an icons.changed still pending describes the
        // document before, which a rejected import must not announce
        // (ADR ARC-8, ADR API-2).
        this.stopFollowingRenewals = this.sessionOwner?.onRenewal((session) =>
            this.hostEvents.sessionChanged(session.eventBus),
        );
    }

    loadIcons(icons: Partial<IconSetData>): void {
        const diagram = this.diagram();
        const storyChanged = this.storyChangedBy(diagram, () =>
            this.replaceIconSet(diagram, icons),
        );
        this.fireIconsChangedEvent(diagram);
        this.fireIconSetEditedIf(storyChanged, diagram);
    }

    /**
     * Loads the icon set a client is created with (`defaultIcons`). That is
     * part of setting up the editor session, not an icon-set edit, so the
     * story stays clean and no story change follows (ADR ICO-6).
     */
    setUpIcons(icons: Partial<IconSetData>): void {
        const diagram = this.diagram();
        this.replaceIconSet(diagram, icons);
        this.fireIconsChangedEvent(diagram);
    }

    private replaceIconSet(
        diagram: Diagram,
        icons: Partial<IconSetData>,
    ): void {
        const iconSetService = this.iconSetImportExportService(diagram);
        const { actors, workObjects } =
            iconSetService.createIconSetConfiguration({
                actors: icons.actors ?? {},
                workObjects: icons.workObjects ?? {},
            });
        // The name as the host gave it, or none: the icon-set service decides
        // which name a set without one keeps (ADR ICO-7).
        iconSetService.loadConfiguration({
            name: icons.name,
            actors,
            workObjects,
        });
    }

    addIcon(category: IconCategory, name: string, svg: string): void {
        const diagram = this.diagram();
        const elementType = this.toElementType(category);
        const iconDictionaryService = this.iconDictionaryService(diagram);

        let sanitized = "";
        const storyChanged = this.storyChangedBy(diagram, () => {
            sanitized = iconDictionaryService.upsertIconForType(
                elementType,
                name,
                svg,
            );
        });
        this.addIconToCss(iconDictionaryService, name, sanitized);
        this.repaintMatchingIcons(diagram, name);
        this.fireIconsChangedEvent(diagram);
        this.fireIconSetEditedIf(storyChanged, diagram);
    }

    removeIcon(category: IconCategory, name: string): void {
        const diagram = this.diagram();
        const elementType = this.toElementType(category);
        const storyChanged = this.storyChangedBy(diagram, () =>
            this.iconDictionaryService(diagram).unregisterIconForType(
                elementType,
                name,
            ),
        );
        this.fireIconsChangedEvent(diagram);
        this.fireIconSetEditedIf(storyChanged, diagram);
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
        const elementType = this.toElementType(category);
        const icons = this.getIcons();
        const iconMap =
            elementType === ElementTypes.ACTOR
                ? icons.actors
                : icons.workObjects;
        return hasRecordEntry(iconMap, name);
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
        const diagram = this.diagram();
        let reordered = false;
        const storyChanged = this.storyChangedBy(diagram, () => {
            reordered = this.iconDictionaryService(diagram).setIconOrder(
                category,
                names,
            );
        });
        if (reordered) {
            this.fireIconsChangedEvent(diagram);
        }
        this.fireIconSetEditedIf(storyChanged, diagram);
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
        this.stopFollowingRenewals?.();
    }

    /**
     * JavaScript hosts can pass any string, and a misspelled category must
     * not fall through to work objects (ADR API-3).
     */
    private toElementType(category: IconCategory): ElementTypes {
        if (category === "actor") return ElementTypes.ACTOR;
        if (category === "workObject") return ElementTypes.WORKOBJECT;
        throw new TypeError(`Unknown icon category: ${String(category)}`);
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

    /** Whether the edit changed the story document an export writes (ADR ICO-6). */
    private storyChangedBy(diagram: Diagram, edit: () => void): boolean {
        return this.iconSetImportExportService(diagram).storyChangedBy(
            diagram
                .get<ElementRegistryService>(
                    "domainStoryElementRegistryService",
                )
                .getUsedIcons(),
            edit,
        );
    }

    /**
     * Fired last, so a listener that reads the export or imports a story
     * meets an icon set the edit has finished with. It adds no command: an
     * icon-set edit is no undo step (ADR ICO-6).
     */
    private fireIconSetEditedIf(storyChanged: boolean, diagram: Diagram): void {
        if (storyChanged) {
            fireEditorEvent(this.eventBus(diagram), "dst.iconSet.edited", {});
        }
    }

    private fireIconsChangedEvent(diagram: Diagram): void {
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
