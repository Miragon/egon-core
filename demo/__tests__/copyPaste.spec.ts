import { test, expect } from "./fixtures";
import type { Page } from "@playwright/test";
import {
    activityIds,
    activityNumber,
    canvas,
    connectThroughContextPad,
    createShape,
    diagramElement,
    editInlineLabel,
    exportStory,
    focusCanvas,
    openActivityPopup,
    openDemo,
    primaryModifier,
    type ExportedElement,
} from "./helpers";

test.beforeEach(async ({ page }) => {
    await openDemo(page);
});

async function elementsOnCanvas(page: Page) {
    return canvas(page)
        .locator(
            'g.djs-element[data-element-id]:not([data-element-id^="__implicitroot"])',
        )
        .count();
}

test("copy and paste a sentence with the keyboard", async ({ page }) => {
    const customer = await createShape(page, "Create Person", {
        x: 200,
        y: 160,
    });
    const order = await createShape(page, "Create Document", {
        x: 450,
        y: 160,
    });
    const places = await connectThroughContextPad(page, customer, order);
    await editInlineLabel(page, customer, "Customer");
    await editInlineLabel(page, order, "Order");
    const popup = await openActivityPopup(page, places);
    await popup.locator('input[name="label"]').fill("places");
    await popup.getByRole("button", { name: "Update" }).click();
    await expect(diagramElement(page, places)).toContainText("places");
    const originals = [customer, order, places];

    await focusCanvas(page);
    await page.keyboard.press(`${primaryModifier}+a`);
    await page.keyboard.press(`${primaryModifier}+c`);

    // A paste draws the elements as they were when they were copied.
    await editInlineLabel(page, customer, "Guest");

    // Without a target, a paste follows the pointer until the user drops it.
    const bounds = (await canvas(page).boundingBox())!;
    const drop = { x: bounds.x + 330, y: bounds.y + 430 };
    await focusCanvas(page, { x: 310, y: 410 });
    await page.keyboard.press(`${primaryModifier}+v`);
    await page.mouse.move(drop.x, drop.y);
    await page.mouse.click(drop.x, drop.y);
    await expect.poll(() => elementsOnCanvas(page)).toBe(6);

    const story = await exportStory(page);
    const byId = new Map(
        story.domainStory.businessObjects.map((element) => [
            element.id,
            element,
        ]),
    );
    const pasted = story.domainStory.businessObjects.filter(
        (element) => !originals.includes(element.id),
    );
    const pastedOf = (type: string) =>
        pasted.find((element) => element.type === type)!;
    const pastedActor = pastedOf("domainStory:actorPerson");
    const pastedWorkObject = pastedOf("domainStory:workObjectDocument");
    const pastedActivity = pastedOf("domainStory:activity");

    expect(pasted.map((element) => element.type).sort()).toEqual([
        "domainStory:activity",
        "domainStory:actorPerson",
        "domainStory:workObjectDocument",
    ]);
    expect(pastedActor.name).toBe("Customer");
    expect(byId.get(customer)!.name).toBe("Guest");
    expect(pastedWorkObject.name).toBe("Order");
    expect(pastedActivity).toMatchObject({
        name: "places",
        source: pastedActor.id,
        target: pastedWorkObject.id,
    });
    // The pasted activity starts at an actor, so it tells a new sentence.
    await expect(activityNumber(page, places)).toHaveText("1");
    await expect(activityNumber(page, pastedActivity.id)).toHaveText("2");

    // The copy keeps its layout and lands where the user dropped it.
    const offset = (element: ExportedElement, other: ExportedElement) => ({
        x: element.x! - other.x!,
        y: element.y! - other.y!,
    });
    expect(offset(pastedWorkObject, pastedActor)).toEqual(
        offset(byId.get(order)!, byId.get(customer)!),
    );
    const pastedBounds = await diagramElement(
        page,
        pastedActor.id,
    ).boundingBox();
    expect(pastedBounds!.y).toBeGreaterThan(bounds.y + 330);

    // The whole paste is one undo step.
    await focusCanvas(page);
    await page.keyboard.press(`${primaryModifier}+z`);
    await expect.poll(() => elementsOnCanvas(page)).toBe(3);
    await expect(activityIds(page)).resolves.toEqual([places]);
    await page.keyboard.press(`${primaryModifier}+Shift+z`);
    await expect.poll(() => elementsOnCanvas(page)).toBe(6);
    await expect(diagramElement(page, pastedActor.id)).toContainText(
        "Customer",
    );
    await expect(activityNumber(page, pastedActivity.id)).toHaveText("2");
});
