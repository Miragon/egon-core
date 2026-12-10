import { test, expect } from "./fixtures";
import type { Page } from "@playwright/test";
import {
    canvas,
    clickDiagramElement,
    connectThroughContextPad,
    createShape,
    diagramElement,
    editInlineLabel,
    exportStory,
    focusCanvas,
    openDemo,
    primaryModifier,
} from "./helpers";

test.beforeEach(async ({ page }) => {
    await openDemo(page);
});

/** A group of 300 × 200 drawn around this point leaves it empty. */
const groupCenter = { x: 400, y: 260 };
const insideGroup = { x: 400, y: 330 };

async function groupOf(page: Page, id: string) {
    const story = await exportStory(page);
    return story.domainStory.businessObjects.find(
        (element) => element.id === id,
    )?.parent;
}

async function elementTypes(page: Page) {
    const story = await exportStory(page);
    return story.domainStory.businessObjects
        .map((element) => element.type)
        .sort();
}

test("remove a group, which keeps its members, and other elements through the context pad and the Delete key", async ({
    page,
}) => {
    const group = await createShape(page, "Create group", groupCenter);
    const customer = await createShape(page, "Create Person", {
        x: 320,
        y: 240,
    });
    const order = await createShape(page, "Create Document", {
        x: 480,
        y: 240,
    });
    const clerk = await createShape(page, "Create Person", {
        x: 750,
        y: 260,
    });
    await editInlineLabel(page, customer, "Customer");
    await editInlineLabel(page, order, "Order");
    await editInlineLabel(page, clerk, "Clerk");
    const places = await connectThroughContextPad(page, customer, order);
    expect(await groupOf(page, customer)).toBe(group);
    expect(await groupOf(page, order)).toBe(group);
    expect(await groupOf(page, clerk)).toBeUndefined();

    // Removing a group keeps its members, through the context pad ...
    await canvas(page).click({ position: insideGroup });
    const removeGroup = page.getByTitle("Remove Group without Child-Elements");
    await expect(removeGroup).toBeVisible();
    await removeGroup.click();
    await expect(diagramElement(page, group)).toHaveCount(0);
    for (const id of [customer, order, clerk, places]) {
        await expect(diagramElement(page, id)).toBeVisible();
    }
    expect(await groupOf(page, customer)).toBeUndefined();
    expect(await groupOf(page, order)).toBeUndefined();

    // ... in one undo step ...
    await focusCanvas(page);
    await page.keyboard.press(`${primaryModifier}+z`);
    await expect(diagramElement(page, group)).toBeVisible();
    expect(await groupOf(page, customer)).toBe(group);
    expect(await groupOf(page, order)).toBe(group);

    // ... and through the Delete key.
    await canvas(page).click({ position: insideGroup });
    await expect(removeGroup).toBeVisible();
    await page.keyboard.press("Delete");
    await expect(diagramElement(page, group)).toHaveCount(0);
    for (const id of [customer, order, clerk, places]) {
        await expect(diagramElement(page, id)).toBeVisible();
    }
    expect(await groupOf(page, customer)).toBeUndefined();

    // An activity that loses its actor goes with it.
    await clickDiagramElement(page, customer);
    await expect(page.getByTitle("Remove", { exact: true })).toBeVisible();
    await page.keyboard.press("Delete");
    await expect(diagramElement(page, customer)).toHaveCount(0);
    await expect(diagramElement(page, places)).toHaveCount(0);
    await expect(diagramElement(page, order)).toBeVisible();
    await expect(diagramElement(page, clerk)).toBeVisible();

    // A multi-selection is removed through the context pad in one undo step.
    await clickDiagramElement(page, order);
    await page.keyboard.down("Shift");
    await clickDiagramElement(page, clerk);
    await page.keyboard.up("Shift");
    const remove = page.getByTitle("Remove", { exact: true });
    await expect(remove).toBeVisible();
    await remove.click();
    await expect(diagramElement(page, order)).toHaveCount(0);
    await expect(diagramElement(page, clerk)).toHaveCount(0);
    expect(await elementTypes(page)).toEqual([]);

    await focusCanvas(page);
    await page.keyboard.press(`${primaryModifier}+z`);
    await expect(diagramElement(page, order)).toBeVisible();
    await expect(diagramElement(page, clerk)).toBeVisible();
    expect(await elementTypes(page)).toEqual([
        "domainStory:actorPerson",
        "domainStory:workObjectDocument",
    ]);
});
