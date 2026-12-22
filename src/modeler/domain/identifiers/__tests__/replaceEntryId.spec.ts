import { describe, expect, it } from "vitest";

import { replaceEntryId } from "../replaceEntryId";

/** One entry per icon of the category, as the icon set names it (ADR ARC-12). */
describe("replaceEntryId", () => {
    it.each([
        ["actor", "Group", "replace-with-actor-Group"],
        ["workObject", "folder", "replace-with-workObject-folder"],
        ["workObject", "Folder", "replace-with-workObject-Folder"],
        ["actor", "Big Folder", "replace-with-actor-Big_20_Folder"],
    ] as const)(
        "names the %s entry of %j %j",
        (category, iconName, entryId) => {
            expect(replaceEntryId(category, iconName)).toBe(entryId);
        },
    );
});
