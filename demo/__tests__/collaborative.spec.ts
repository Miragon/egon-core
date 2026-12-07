import { test, expect } from "./fixtures";
import type { Page } from "@playwright/test";
import {
    canvas,
    createShape,
    editInlineLabel,
    type ExportedStory,
} from "./helpers";

/**
 * The journey of a host of `egon-core/collaborative` (ADRs API-4, TST-3):
 * the story text plays the shared file, and every step goes through the
 * page's buttons, the canvas and the text area.
 */

type StoryText = ExportedStory & {
    domainStory: { title?: string };
};

const storyText = (page: Page) =>
    page.getByRole("textbox", { name: "Story text" });
const status = (page: Page) => page.getByRole("status");
const contentChanges = (page: Page) => page.locator("#content-changes");

async function openCollaborativeDemo(page: Page) {
    await page.goto("/collaborative.html");
    await expect(status(page)).toHaveText("Editor ready.");
    await expect(canvas(page).locator(".djs-container")).toBeVisible();
    await expect(
        page.getByRole("button", { name: "Create Person", exact: true }),
    ).toBeVisible();
}

async function exportText(page: Page): Promise<string> {
    await page.getByRole("button", { name: "Export text" }).click();
    await expect(status(page)).toHaveText("Story text exported.");
    return storyText(page).inputValue();
}

async function clickAndWaitFor(page: Page, button: string, message: string) {
    await page.getByRole("button", { name: button }).click();
    await expect(status(page)).toHaveText(message);
}

test.beforeEach(async ({ page }) => {
    await openCollaborativeDemo(page);
});

test("draw, export, import the text back byte for byte, merge and destroy", async ({
    page,
}) => {
    await expect(contentChanges(page)).toHaveText("0");
    const actor = await createShape(page, "Create Person", { x: 180, y: 160 });
    await expect(contentChanges(page)).not.toHaveText("0");

    const exported = await exportText(page);
    const exportedStory: StoryText = JSON.parse(exported);
    expect(
        exportedStory.domainStory.businessObjects.map(({ id }) => id),
    ).toEqual([actor]);

    await clickAndWaitFor(page, "Import text", "Story text imported.");
    expect(await exportText(page)).toBe(exported);

    // The outside text gets a new title while the canvas gets a new work
    // object: the merge keeps both.
    const workObject = await createShape(page, "Create Document", {
        x: 480,
        y: 160,
    });
    await storyText(page).fill(
        JSON.stringify(
            {
                ...exportedStory,
                domainStory: {
                    ...exportedStory.domainStory,
                    title: "Changed outside",
                },
            },
            null,
            2,
        ),
    );
    await clickAndWaitFor(page, "Merge text", "Story texts merged.");
    const merged: StoryText = JSON.parse(await storyText(page).inputValue());
    expect(merged.domainStory.title).toBe("Changed outside");
    expect(
        merged.domainStory.businessObjects.map(({ id }) => id).sort(),
    ).toEqual([actor, workObject].sort());
    expect(await exportText(page)).toBe(await storyText(page).inputValue());

    // The outside text removes the actor that the canvas renames: a
    // conflict that names the actor and leaves the story as drawn.
    const synced: StoryText = JSON.parse(await storyText(page).inputValue());
    await editInlineLabel(page, actor, "Customer");
    await storyText(page).fill(
        JSON.stringify(
            {
                ...synced,
                domainStory: {
                    ...synced.domainStory,
                    businessObjects: synced.domainStory.businessObjects.filter(
                        ({ id }) => id !== actor,
                    ),
                },
            },
            null,
            2,
        ),
    );
    await clickAndWaitFor(page, "Merge text", `Merge conflict at ${actor}.`);
    await expect(
        canvas(page).locator(`g.djs-element[data-element-id="${actor}"]`),
    ).toBeVisible();

    await clickAndWaitFor(page, "Destroy client", "Client destroyed.");
    await expect(canvas(page).locator(".djs-container")).toHaveCount(0);
});

test("a text that does not parse is rejected and leaves the story", async ({
    page,
}) => {
    const actor = await createShape(page, "Create Person", { x: 180, y: 160 });
    await storyText(page).fill('{ "domainStory": ');

    await page.getByRole("button", { name: "Import text" }).click();

    await expect(status(page)).toHaveText(/^Import rejected: /);
    const story: StoryText = JSON.parse(await exportText(page));
    expect(story.domainStory.businessObjects.map(({ id }) => id)).toEqual([
        actor,
    ]);
});
