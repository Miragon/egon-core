import type CommandStack from "diagram-js/lib/command/CommandStack";

import type {
    LabelDictionary,
    LabelRenameBatch,
} from "../domain/LabelDictionary";
import type { LabelChange } from "../domain/labeledElement";
import { IconDictionaryService } from "../../iconSet/service";
import { getIconId } from "../../story/domain/elementTypes";
import { isActivity, isWorkObject } from "../../story/domain/elementPredicates";
import { ElementRegistryService } from "../../modeler/service";

export class LabelDictionaryService {
    static $inject: string[] = [
        "domainStoryElementRegistryService",
        "domainStoryIconDictionaryService",
        "commandStack",
    ];

    constructor(
        private readonly elementRegistryService: ElementRegistryService,
        private readonly iconDictionaryService: IconDictionaryService,
        private readonly commandStack: CommandStack,
    ) {}

    getDictionary(): LabelDictionary {
        const activities = new Map<
            string,
            { name: string; originalName: string }
        >();
        const workObjects = new Map<
            string,
            { name: string; originalName: string; icon?: string }
        >();

        this.elementRegistryService.getAllCanvasObjects().forEach((element) => {
            const name = element.businessObject.name;
            if (
                name &&
                name.length > 0 &&
                isActivity(element) &&
                !activities.has(name)
            ) {
                activities.set(name, { name, originalName: name });
            } else if (
                name &&
                name.length > 0 &&
                isWorkObject(element) &&
                !workObjects.has(name)
            ) {
                const iconName = getIconId(element.type);
                let icon = this.iconDictionaryService.getIconSource(iconName);
                if (icon && !icon.startsWith("data")) {
                    // Raw SVG would end the URL at its first `#`, as in a
                    // color such as `fill="#ff0000"`.
                    icon = "data:image/svg+xml," + encodeURIComponent(icon);
                }
                workObjects.set(name, {
                    name,
                    originalName: name,
                    ...(icon ? { icon } : {}),
                });
            }
        });

        return {
            activities: [...activities.values()].sort(compareLabels),
            workObjects: [...workObjects.values()].sort(compareLabels),
        };
    }

    renameLabels(batch: LabelRenameBatch): readonly string[] {
        const replacements = validatedReplacements(batch);
        const changes: LabelChange[] = [];

        for (const element of this.elementRegistryService.getAllCanvasObjects()) {
            const category = isActivity(element)
                ? "activity"
                : isWorkObject(element)
                  ? "workObject"
                  : undefined;
            if (!category) continue;

            const originalName: unknown = element.businessObject.name;
            // An element without a label is in no label dictionary, so no
            // host can mean it; its businessObject.name field would otherwise
            // stringify into a key such as "undefined".
            if (typeof originalName !== "string") continue;
            const replacement = replacements.get(
                `${category}\u0000${originalName}`,
            );
            if (replacement !== undefined && replacement !== originalName) {
                changes.push({ elementId: element.id, label: replacement });
            }
        }

        if (changes.length > 0) {
            this.commandStack.execute("labels.renameBatch", { changes });
        }

        return changes.map(({ elementId }) => elementId);
    }

    getUniqueWorkObjectNames(): string[] {
        const workObjects = this.elementRegistryService.getAllWorkObjects();
        return [
            ...new Set(
                workObjects
                    .filter((workObject) => {
                        return !!workObject.businessObject.name;
                    })
                    .map((workObject) => workObject.businessObject.name),
            ),
        ];
    }
}

function compareLabels(
    left: { name: string },
    right: { name: string },
): number {
    return (
        left.name
            .toLocaleLowerCase()
            .localeCompare(right.name.toLocaleLowerCase()) ||
        left.name.localeCompare(right.name)
    );
}

function validatedReplacements(changes: LabelRenameBatch): Map<string, string> {
    const replacements = new Map<string, string>();
    for (const change of changes) {
        if (
            change?.category !== "activity" &&
            change?.category !== "workObject"
        ) {
            throw new TypeError(
                `Unknown label category: ${String(change?.category)}`,
            );
        }
        const key = `${change.category}\u0000${change.originalName}`;
        const existing = replacements.get(key);
        if (existing !== undefined && existing !== change.name) {
            throw new Error(
                `Conflicting replacements for ${change.category} label ${change.originalName}`,
            );
        }
        replacements.set(key, change.name);
    }
    return replacements;
}
