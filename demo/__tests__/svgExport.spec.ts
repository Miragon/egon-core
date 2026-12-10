import { test, expect } from "./fixtures";
import {
    clickDiagramElement,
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
    const records = await connectThroughContextPad(page, clerk, order);
    await editInlineLabel(page, clerk, "Clerk");
    await editInlineLabel(page, order, "Order");
    const popup = await openActivityPopup(page, records);
    await popup.locator('input[name="label"]').fill("records");
    await popup.getByRole("button", { name: "Update" }).click();
    await expect(diagramElement(page, records)).toContainText("records");

    // A selected element must not carry its selection into the image.
    await clickDiagramElement(page, clerk);
    await expect(diagramElement(page, clerk)).toHaveClass(/\bselected\b/);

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
    for (const label of ["Clerk", "Order", "records"]) {
        expect(svg).toMatch(new RegExp(`>${label}</tspan>`));
    }
    expect(svg).toMatch(/class="djs-labelNumber"[^>]*><tspan[^>]*>1<\/tspan>/);
    // Only the drawing goes into the image, not the editor around it.
    expect(svg).not.toMatch(/djs-hit|djs-outline|djs-context-pad/);
    expect(svg).not.toMatch(/class="[^"]*\bselected\b/);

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
