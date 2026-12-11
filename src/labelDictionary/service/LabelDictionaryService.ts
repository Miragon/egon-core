import type CommandStack from "diagram-js/lib/command/CommandStack";

import type {
    LabelDictionary,
    LabelRenameBatch,
    WorkObjectLabelEntry,
} from "../domain/LabelDictionary";
import type { LabelSnapshotPort } from "../domain/ports/LabelSnapshotPort";
import {
    labelDictionaryOf,
    resolveRename,
    workObjectLabels,
} from "../domain/labelDictionaryProjection";
import type { IconDictionaryService } from "../../iconSet/service";

export class LabelDictionaryService {
    static $inject: string[] = [
        "domainStoryElementRegistryService",
        "domainStoryIconDictionaryService",
        "commandStack",
    ];

    constructor(
        private readonly labels: LabelSnapshotPort,
        private readonly icons: Pick<IconDictionaryService, "getIconSource">,
        private readonly commandStack: CommandStack,
    ) {}

    getLabelDictionary(): LabelDictionary {
        const { activities, workObjects } = labelDictionaryOf(
            this.labels.labeledElements(),
        );
        return {
            activities: activities.map((label) => ({
                name: label,
                originalName: label,
            })),
            workObjects: workObjects.map(
                ({ label, iconName }): WorkObjectLabelEntry => {
                    const icon = artworkImageUrl(
                        this.icons.getIconSource(iconName),
                    );
                    return {
                        name: label,
                        originalName: label,
                        ...(icon ? { icon } : {}),
                    };
                },
            ),
        };
    }

    renameLabels(batch: LabelRenameBatch): readonly string[] {
        const changes = resolveRename(this.labels.labeledElements(), batch);
        if (changes.length > 0) {
            this.commandStack.execute("labels.renameBatch", { changes });
        }
        return changes.map(({ elementId }) => elementId);
    }

    workObjectLabels(): readonly string[] {
        return workObjectLabels(this.labels.labeledElements());
    }
}

/** "" when the icon has no artwork, so the entry carries no icon. */
function artworkImageUrl(artwork: string): string {
    if (artwork === "" || artwork.startsWith("data")) return artwork;
    // Raw SVG would end the URL at its first `#`, as in a color such as
    // `fill="#ff0000"`.
    return "data:image/svg+xml," + encodeURIComponent(artwork);
}
