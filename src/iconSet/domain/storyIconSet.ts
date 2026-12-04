import type { IconSetExportConfiguration } from "../../story/domain/iconSet";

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
