import type { Locator, Page } from "@playwright/test";
import { expect } from "./fixtures";

export type ExportedElement = {
    id: string;
    type: string;
    name?: string;
    number?: number | null;
    source?: string;
    target?: string;
    pickedColor?: string;
    parent?: string;
    x?: number;
    y?: number;
};

export type ExportedStory = {
    iconSet: {
        name: string;
        actors: Record<string, string>;
        workObjects: Record<string, string>;
    };
    domainStory: { businessObjects: ExportedElement[] };
};

export const primaryModifier =
    process.platform === "darwin" ? "Meta" : "Control";

export const canvas = (page: Page) => page.getByLabel("Domain story canvas");

export const diagramElement = (page: Page, id: string) =>
    page.locator(`g.djs-element[data-element-id="${id}"]`);

export const hitTarget = (element: Locator) =>
    element.locator(":scope > .djs-hit").first();

export async function clickDiagramElement(page: Page, elementId: string) {
    const bounds = await hitTarget(
        diagramElement(page, elementId),
    ).boundingBox();
    if (!bounds) {
        throw new Error(`Could not measure diagram element ${elementId}.`);
    }
    await page.mouse.click(
        bounds.x + bounds.width / 2,
        bounds.y + bounds.height / 2,
    );
}

/**
 * diagram-js binds its keyboard to the canvas, so a key only reaches it after
 * a click there. The default spot is empty background in every journey.
 */
export async function focusCanvas(
    page: Page,
    position: { x: number; y: number } = { x: 800, y: 500 },
) {
    await canvas(page).locator(".djs-container > svg").click({ position });
}

export async function openDemo(page: Page) {
    await page.goto("/");
    await expect(page.getByRole("status")).toHaveText("Editor ready.");
    await expect(canvas(page).locator(".djs-container")).toBeVisible();
    await expect(
        page.getByRole("button", { name: "Create Person", exact: true }),
    ).toBeVisible();
    await expect(
        page.getByRole("button", { name: "Create Document", exact: true }),
    ).toBeVisible();
}

export async function createShape(
    page: Page,
    title: "Create Person" | "Create Document" | "Create group",
    position: { x: number; y: number },
) {
    const idsBefore = await canvas(page)
        .locator(
            'g.djs-element[data-element-id]:not([data-element-id^="__implicitroot"])',
        )
        .evaluateAll((elements) =>
            elements.map((element) => element.getAttribute("data-element-id")),
        );

    await page.getByRole("button", { name: title, exact: true }).click();
    await canvas(page).click({ position });

    const created = canvas(page).locator(
        'g.djs-element[data-element-id]:not([data-element-id^="__implicitroot"])',
    );
    await expect(created).toHaveCount(idsBefore.length + 1);
    await page.keyboard.press("Escape");

    const idsAfter = await created.evaluateAll((elements) =>
        elements.map((element) => element.getAttribute("data-element-id")),
    );
    const id = idsAfter.find((candidate) => !idsBefore.includes(candidate));
    if (!id) {
        throw new Error(`Could not find the shape created through ${title}.`);
    }
    return id;
}

export async function connectThroughContextPad(
    page: Page,
    sourceId: string,
    targetId: string,
) {
    const activitiesBefore = await activityIds(page);
    await clickDiagramElement(page, sourceId);
    await expect(page.getByTitle("Connect with activity")).toBeVisible();
    await page.getByTitle("Connect with activity").click();
    await clickDiagramElement(page, targetId);

    await expect
        .poll(async () => (await activityIds(page)).length)
        .toBe(activitiesBefore.length + 1);
    const activitiesAfter = await activityIds(page);
    const id = activitiesAfter.find(
        (candidate) => !activitiesBefore.includes(candidate),
    );
    if (!id) {
        throw new Error("Could not find the activity created through the pad.");
    }
    return id;
}

export async function editInlineLabel(
    page: Page,
    elementId: string,
    label: string,
) {
    await hitTarget(diagramElement(page, elementId)).dblclick({ force: true });
    const editor = page.locator(".djs-direct-editing-content");
    await expect(editor).toBeVisible();
    await editor.fill(label);
    await page.keyboard.press("Enter");
    await expect(editor).toBeHidden();
}

export async function openActivityPopup(page: Page, activityId: string) {
    await hitTarget(diagramElement(page, activityId)).dblclick({ force: true });
    const popup = page.locator('[data-numbering-popup="true"]');
    await expect(popup).toBeVisible();
    return popup;
}

export async function exportStory(page: Page): Promise<ExportedStory> {
    // Wait on the panel, not on the status line: a debounced story.changed
    // from the user action before may overwrite the export message.
    const panel = page.getByLabel("Story JSON");
    await panel.fill("");
    await page.getByRole("button", { name: "Export JSON" }).click();
    await expect(panel).not.toHaveValue("");
    return JSON.parse(await panel.inputValue());
}

export async function activityIds(page: Page) {
    return canvas(page)
        .locator(".djs-connection[data-element-id]")
        .evaluateAll((elements) =>
            elements.map((element) => element.getAttribute("data-element-id")!),
        );
}

export function activityNumber(page: Page, activityId: string) {
    return diagramElement(page, activityId).locator("text.djs-labelNumber");
}
