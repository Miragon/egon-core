import { test, expect } from "./fixtures";
import {
    activityNumber,
    connectThroughContextPad,
    createShape,
    diagramElement,
    editInlineLabel,
    exportStory,
    openActivityPopup,
    openDemo,
} from "./helpers";

test.beforeEach(async ({ page }) => {
    await openDemo(page);
});

test("export the domain story as an SVG that carries its story document", async ({
    page,
}) => {
    const clerk = await createShape(page, "Create Person", { x: 170, y: 190 });
    const order = await createShape(page, "Create Document", {
        x: 500,
        y: 190,
    });
    const manager = await createShape(page, "Create Person", {
        x: 500,
        y: 420,
    });
    // Each connection starts at an element other than the one the last
    // click hit, so two quick clicks there cannot form a double-click.
    const records = await connectThroughContextPad(page, clerk, order);
    await editInlineLabel(page, clerk, "Clerk");
    await editInlineLabel(page, order, "Order");
    await editInlineLabel(page, manager, "Manager");
    const popup = await openActivityPopup(page, records);
    await popup.locator('input[name="label"]').fill("records");
    await popup.getByRole("button", { name: "Update" }).click();
    await expect(diagramElement(page, records)).toContainText("records");
    const approves = await connectThroughContextPad(page, manager, order);
    await expect(activityNumber(page, records)).toHaveText("1");
    await expect(activityNumber(page, approves)).toHaveText("2");

    // A replay on the canvas hides the second sentence, but the image shows
    // the whole domain story with no replay marker. It is drawn from the
    // exported story document, not from the canvas as it stands.
    await page.getByRole("button", { name: "Start replay" }).click();
    await expect(page.locator("#replay-state")).toHaveText(
        "Replay step 1 of 2.",
    );
    await expect(diagramElement(page, manager)).toBeHidden();

    await page.getByRole("button", { name: "Export SVG" }).click();
    const size = page.getByLabel("SVG export size");
    await expect(size).toHaveText(/^[\d.]+ × [\d.]+$/);
    const [width, height] = (await size.textContent())!.split(" × ");
    const svg = await page
        .getByLabel("SVG export", { exact: true })
        .inputValue();

    expect(svg.startsWith('<?xml version="1.0" encoding="utf-8"?>\n<svg')).toBe(
        true,
    );
    const [, svgWidth, svgHeight] = svg.match(
        /<svg [^>]*width="([\d.]+)" height="([\d.]+)"/,
    )!;
    expect(Number(svgWidth)).toBeCloseTo(Number(width), 2);
    expect(Number(svgHeight)).toBeCloseTo(Number(height), 2);
    for (const label of ["Clerk", "Order", "records", "Manager"]) {
        expect(svg).toMatch(new RegExp(`>${label}</tspan>`));
    }
    for (const number of [1, 2]) {
        expect(svg).toMatch(
            new RegExp(
                `class="djs-labelNumber"[^>]*><tspan[^>]*>${number}</tspan>`,
            ),
        );
    }
    // Only the drawing goes into the image, not the editor around it.
    expect(svg).not.toMatch(/djs-hit|djs-outline|djs-context-pad/);
    expect(svg).not.toMatch(/egon-replay-/);
    // The export leaves the replay where it was.
    await expect(page.locator("#replay-state")).toHaveText(
        "Replay step 1 of 2.",
    );
    await expect(diagramElement(page, manager)).toBeHidden();

    // egon.io reads the story document back from the envelope at the end.
    const envelope = svg.match(/%3CDST%3E([\s\S]*)%3C\/DST%3E/);
    expect(envelope).not.toBeNull();
    expect(JSON.parse(envelope![1])).toEqual(await exportStory(page));

    // The browser draws the file as an image of the reported size.
    const preview = page.getByAltText("SVG export preview");
    await expect(preview).toBeVisible();
    await expect
        .poll(() =>
            preview.evaluate((image: HTMLImageElement) =>
                image.complete ? image.naturalWidth : 0,
            ),
        )
        .toBeGreaterThan(0);
    const natural = await preview.evaluate((image: HTMLImageElement) => ({
        width: image.naturalWidth,
        height: image.naturalHeight,
    }));
    expect(Math.abs(natural.width - Number(width))).toBeLessThan(1);
    expect(Math.abs(natural.height - Number(height))).toBeLessThan(1);
});
