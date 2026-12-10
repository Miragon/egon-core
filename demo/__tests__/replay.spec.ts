import { test, expect } from "./fixtures";
import type { Page } from "@playwright/test";
import {
    activityNumber,
    connectThroughContextPad,
    createShape,
    diagramElement,
    editInlineLabel,
    openDemo,
} from "./helpers";

test.beforeEach(async ({ page }) => {
    await openDemo(page);
});

const replayState = (page: Page) => page.locator("#replay-state");
const replayButton = (page: Page, name: string) =>
    page.getByRole("button", { name, exact: true });

/** A label of a highlighted element is drawn bold during a replay step. */
const labelOf = (page: Page, id: string) =>
    diagramElement(page, id).locator(".djs-label").first();

test("replay a domain story one replay step at a time", async ({ page }) => {
    // Two sentences: the first runs from the customer through the order and
    // the unnumbered activity that continues it to the clerk; the second
    // starts at the clerk.
    const customer = await createShape(page, "Create Person", {
        x: 140,
        y: 140,
    });
    const order = await createShape(page, "Create Document", {
        x: 420,
        y: 140,
    });
    const clerk = await createShape(page, "Create Person", {
        x: 420,
        y: 380,
    });
    const invoice = await createShape(page, "Create Document", {
        x: 700,
        y: 380,
    });
    await editInlineLabel(page, customer, "Customer");
    await editInlineLabel(page, order, "Order");
    await editInlineLabel(page, clerk, "Clerk");
    await editInlineLabel(page, invoice, "Invoice");
    const places = await connectThroughContextPad(page, customer, order);
    // Each connection starts at an element other than the one the last
    // click hit, so two quick clicks there cannot form a double-click.
    const writes = await connectThroughContextPad(page, clerk, invoice);
    const reaches = await connectThroughContextPad(page, order, clerk);
    await expect(activityNumber(page, places)).toHaveText("1");
    await expect(activityNumber(page, reaches)).toHaveCount(0);
    await expect(activityNumber(page, writes)).toHaveText("2");

    const all = [customer, order, clerk, invoice, places, reaches, writes];
    const firstSentence = [customer, places, order, reaches, clerk];

    await expect(replayState(page)).toHaveText("Replay off.");
    await expect(replayButton(page, "Next step")).toBeDisabled();

    await replayButton(page, "Start replay").click();
    await expect(replayState(page)).toHaveText("Replay step 1 of 2.");
    for (const id of firstSentence) {
        await expect(diagramElement(page, id)).toBeVisible();
    }
    await expect(diagramElement(page, writes)).toBeHidden();
    await expect(diagramElement(page, invoice)).toBeHidden();
    await expect(labelOf(page, customer)).toHaveCSS("font-weight", "700");
    await expect(labelOf(page, clerk)).toHaveCSS("font-weight", "700");

    await replayButton(page, "Next step").click();
    await expect(replayState(page)).toHaveText("Replay step 2 of 2.");
    for (const id of all) {
        await expect(diagramElement(page, id)).toBeVisible();
    }
    // The sentences already told stay visible but are no longer highlighted.
    await expect(labelOf(page, customer)).toHaveCSS("font-weight", "400");
    await expect(labelOf(page, order)).toHaveCSS("font-weight", "400");
    for (const id of [clerk, invoice]) {
        await expect(labelOf(page, id)).toHaveCSS("font-weight", "700");
    }

    // The last replay step is the end; Next step stays there.
    await replayButton(page, "Next step").click();
    await expect(replayState(page)).toHaveText("Replay step 2 of 2.");

    await replayButton(page, "Previous step").click();
    await expect(replayState(page)).toHaveText("Replay step 1 of 2.");
    await expect(diagramElement(page, invoice)).toBeHidden();
    await expect(diagramElement(page, writes)).toBeHidden();

    await replayButton(page, "Stop replay").click();
    await expect(replayState(page)).toHaveText("Replay off.");
    await expect(replayButton(page, "Previous step")).toBeDisabled();
    for (const id of all) {
        await expect(diagramElement(page, id)).toBeVisible();
    }
    await expect(labelOf(page, clerk)).toHaveCSS("font-weight", "400");
});
