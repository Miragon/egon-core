import { IconDictionaryService } from "../../../iconSet/service";
import type { IconCategory } from "../../../iconSet/domain/IconTypes";
import {
    ElementType,
    type ElementTypeWithIcon,
} from "../../../story/domain/elementTypes";
import { Shape } from "diagram-js/lib/model/Types";
import { replacementOffers } from "../../../story/domain/replacementPolicy";
import {
    iconCssClass,
    type IconCssClass,
} from "../../../iconSet/domain/iconCssClass";
import {
    replaceEntryId,
    type ReplaceEntryId,
} from "../../domain/identifiers/replaceEntryId";

export type ReplaceOption = {
    label: string;
    actionName: ReplaceEntryId;
    className: IconCssClass;
    target: Partial<Shape>;
};

export class DomainStoryReplaceOption {
    static $inject: string[] = ["domainStoryIconDictionaryService"];

    constructor(
        private readonly iconDictionaryService: IconDictionaryService,
    ) {}

    actorReplaceOptions(name: string): ReplaceOption[] {
        return this.replaceOptions(ElementType.ACTOR, "actor", name);
    }

    workObjectReplaceOptions(name: string): ReplaceOption[] {
        return this.replaceOptions(ElementType.WORK_OBJECT, "workObject", name);
    }

    private replaceOptions(
        elementType: ElementTypeWithIcon,
        iconCategory: IconCategory,
        currentType: string,
    ): ReplaceOption[] {
        return replacementOffers(
            this.iconDictionaryService.iconOffers(elementType),
            currentType,
        ).map((offer) => ({
            label: "Change to " + offer.iconName,
            actionName: replaceEntryId(iconCategory, offer.iconName),
            className: iconCssClass(offer.iconName),
            target: { type: offer.type },
        }));
    }
}
