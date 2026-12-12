import type {
    LabelDictionary,
    LabelRenameBatch,
    WorkObjectLabelEntry,
} from "../domain/LabelDictionary";
import type { LabelRenamePort } from "../domain/ports/LabelRenamePort";
import {
    labelDictionaryOf,
    resolveRename,
    workObjectLabels,
} from "../domain/labelDictionaryProjection";
import { labeledElementsOf } from "../domain/labeledElement";
import type { StoryGraphPort } from "../../story/domain/ports/StoryGraphPort";
import type { IconDictionaryService } from "../../iconSet/service";

export class LabelDictionaryService {
    static $inject: string[] = [
        "domainStoryGraph",
        "domainStoryIconDictionaryService",
        "domainStoryLabelRenamer",
    ];

    constructor(
        private readonly story: StoryGraphPort,
        private readonly icons: Pick<IconDictionaryService, "getIconSource">,
        private readonly renamer: LabelRenamePort,
    ) {}

    getLabelDictionary(): LabelDictionary {
        const { activities, workObjects } = labelDictionaryOf(
            this.labeledElements(),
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
        const changes = resolveRename(this.labeledElements(), batch);
        if (changes.length > 0) {
            this.renamer.rename(changes);
        }
        return changes.map(({ elementId }) => elementId);
    }

    workObjectLabels(): readonly string[] {
        return workObjectLabels(this.labeledElements());
    }

    private labeledElements() {
        return labeledElementsOf(this.story.storyGraph());
    }
}

/** "" when the icon has no artwork, so the entry carries no icon. */
function artworkImageUrl(artwork: string): string {
    if (artwork === "" || artwork.startsWith("data")) return artwork;
    // Raw SVG would end the URL at its first `#`, as in a color such as
    // `fill="#ff0000"`.
    return "data:image/svg+xml," + encodeURIComponent(artwork);
}
