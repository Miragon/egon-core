import type { IconSetExportConfiguration } from "../../story/domain/iconSet";
import type { UsedIconList } from "../../story/domain/UsedIconList";
import {
    defineRecordEntry,
    hasRecordEntry,
} from "../../story/domain/dictionary";

/** What a story document without any icon carries: no name, no icons. */
export const EMPTY_STORY_ICON_SET: IconSetExportConfiguration = Object.freeze({
    name: "",
    actors: Object.freeze({}),
    workObjects: Object.freeze({}),
});

/**
 * Whether two icon sets would be written into a story document alike: the
 * same name and, per category, the same icons with the same artwork in the
 * same order. An absent icon set is written as {@link EMPTY_STORY_ICON_SET}.
 * Decides whether an icon-set edit changed the story document (ADR ICO-6).
 */
export function sameStoryIconSet(
    before: IconSetExportConfiguration | undefined,
    after: IconSetExportConfiguration | undefined,
): boolean {
    const writtenBefore = before ?? EMPTY_STORY_ICON_SET;
    const writtenAfter = after ?? EMPTY_STORY_ICON_SET;
    return (
        writtenBefore.name === writtenAfter.name &&
        sameIcons(writtenBefore.actors, writtenAfter.actors) &&
        sameIcons(writtenBefore.workObjects, writtenAfter.workObjects)
    );
}

/**
 * Compares in the order the file writes the names, which puts names that
 * look like integers first whatever order they were given in (ADR ICO-3).
 */
function sameIcons(
    before: Readonly<Record<string, string>>,
    after: Readonly<Record<string, string>>,
): boolean {
    const beforeEntries = Object.entries(before);
    const afterEntries = Object.entries(after);
    return (
        beforeEntries.length === afterEntries.length &&
        beforeEntries.every(
            ([name, artwork], index) =>
                afterEntries[index]![0] === name &&
                afterEntries[index]![1] === artwork,
        )
    );
}

/**
 * The icon set a story export writes: the given icon set, then every used
 * icon it lacks, in the category the icon is used in, with its artwork from
 * the icon catalog. A used icon without artwork there stays out (ADR ICO-4).
 */
export function storyIconSetForExport(
    iconSet: IconSetExportConfiguration,
    usedIcons: UsedIconList,
    artworkFor: (iconName: string) => string | undefined,
): IconSetExportConfiguration | undefined {
    const actors = withUsedIcons(iconSet.actors, usedIcons.actors, artworkFor);
    const workObjects = withUsedIcons(
        iconSet.workObjects,
        usedIcons.workObjects,
        artworkFor,
    );
    return iconSetToWrite({ name: iconSet.name, actors, workObjects });
}

/**
 * The icon set as a story document states it, nothing but its three fields.
 * Without any icon there is none to write (ADR ICO-4).
 */
export function iconSetToWrite({
    name,
    actors,
    workObjects,
}: IconSetExportConfiguration): IconSetExportConfiguration | undefined {
    if (Object.keys(actors).length + Object.keys(workObjects).length === 0) {
        return undefined;
    }
    return { name, actors, workObjects };
}

function withUsedIcons(
    selected: Readonly<Record<string, string>>,
    usedIconNames: readonly string[],
    artworkFor: (iconName: string) => string | undefined,
): Record<string, string> {
    const icons = { ...selected };
    for (const iconName of usedIconNames) {
        if (hasRecordEntry(icons, iconName)) {
            continue;
        }
        const artwork = artworkFor(iconName);
        if (artwork !== undefined) {
            defineRecordEntry(icons, iconName, artwork);
        }
    }
    return icons;
}
