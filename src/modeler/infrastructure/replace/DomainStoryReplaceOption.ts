import { IconDictionaryService } from "../../../iconSet/service";
import {
    ElementTypes,
    type ElementTypeWithIcon,
} from "../../../story/domain/elementTypes";
import { Shape } from "diagram-js/lib/model/Types";
import { replacementOffers } from "../../../story/domain/replacementPolicy";

export type ReplaceOption = {
    label: string;
    actionName: string;
    className: string;
    target: Partial<Shape>;
};

export class DomainStoryReplaceOption {
    static $inject: string[] = ["domainStoryIconDictionaryService"];

    constructor(
        private readonly iconDictionaryService: IconDictionaryService,
    ) {}

    actorReplaceOptions(name: string): ReplaceOption[] {
        return this.replaceOptions(ElementTypes.ACTOR, "actor", name);
    }

    workObjectReplaceOptions(name: string): ReplaceOption[] {
        return this.replaceOptions(ElementTypes.WORKOBJECT, "workobject", name);
    }

    private replaceOptions(
        elementType: ElementTypeWithIcon,
        actionCategory: string,
        currentType: string,
    ): ReplaceOption[] {
        return replacementOffers(
            this.iconDictionaryService.iconOffers(elementType),
            currentType,
        ).map((offer) => ({
            label: "Change to " + offer.iconName,
            actionName: `replace-with-${actionCategory}-${offer.iconName.toLowerCase()}`,
            className: this.iconDictionaryService.getCSSClassOfIcon(
                offer.iconName,
            ),
            target: { type: offer.type },
        }));
    }
}
