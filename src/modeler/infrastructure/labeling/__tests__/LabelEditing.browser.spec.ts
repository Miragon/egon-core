import "diagram-js/assets/diagram-js.css";
import "../../../../styles.scss";

import { afterEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import type Canvas from "diagram-js/lib/core/Canvas";
import type { Element } from "diagram-js/lib/model/Types";
import type DirectEditing from "diagram-js-direct-editing/lib/DirectEditing";

import {
    createTestModeler,
    type TestModeler,
} from "../../../../__tests__/helpers/createTestModeler";
import {
    addActor,
    addAnnotation,
    addWorkObject,
    connect,
} from "../../../../__tests__/helpers/storyBuilder";

function graphics(modeler: TestModeler, element: Element): SVGElement {
    return modeler.container.querySelector(
        `[data-element-id="${element.id}"] .djs-visual`,
    )!;
}

function hitTarget(modeler: TestModeler, element: Element): SVGElement {
    return modeler.container.querySelector(
        `[data-element-id="${element.id}"] .djs-hit`,
    )!;
}

function labelText(modeler: TestModeler, element: Element): string {
    return Array.from(graphics(modeler, element).querySelectorAll("text"))
        .map((text) => text.textContent?.replace(/\s+/g, " ").trim())
        .filter(Boolean)
        .join(" ");
}

async function openInlineEditor(modeler: TestModeler, element: Element) {
    await userEvent.dblClick(hitTarget(modeler, element), {
        force: true,
    } as never);
    await expect
        .poll(() =>
            modeler.container.querySelector<HTMLElement>(
                ".djs-direct-editing-content",
            ),
        )
        .not.toBeNull();
    await expect
        .poll(() => document.activeElement?.className)
        .toContain("djs-direct-editing-content");
    return modeler.container.querySelector<HTMLElement>(
        ".djs-direct-editing-content",
    )!;
}

async function openActivityPopup(modeler: TestModeler, element: Element) {
    await userEvent.dblClick(hitTarget(modeler, element), {
        force: true,
    } as never);
    await expect
        .poll(() =>
            modeler.container.querySelector<HTMLElement>(
                "[data-numbering-popup]",
            ),
        )
        .not.toBeNull();
    return modeler.container.querySelector<HTMLElement>(
        "[data-numbering-popup]",
    )!;
}

function popupButton(popup: HTMLElement, name: string): HTMLButtonElement {
    return Array.from(popup.querySelectorAll("button")).find(
        (button) => button.textContent?.trim() === name,
    )!;
}

describe("canvas label editing", () => {
    let modeler: TestModeler | undefined;

    afterEach(async () => {
        await userEvent.cleanup();
        modeler?.cleanup();
        modeler = undefined;
        delete (window as unknown as { __egonLabelProbe?: number })
            .__egonLabelProbe;
    });

    it("commits actor and annotation labels and cancels a work object edit", async () => {
        modeler = createTestModeler();
        const actor = addActor(modeler, { point: { x: 120, y: 120 } });
        const workObject = addWorkObject(modeler, {
            point: { x: 350, y: 120 },
            name: "Original",
        });
        const annotation = addAnnotation(modeler, {
            point: { x: 300, y: 310 },
        });

        const actorEditor = await openInlineEditor(modeler, actor);
        await userEvent.type(actorEditor, "Buyer");
        await userEvent.keyboard("{Enter}");
        await expect.poll(() => actor.businessObject.name).toBe("Buyer");
        expect(labelText(modeler, actor)).toContain("Buyer");

        const workObjectEditor = await openInlineEditor(modeler, workObject);
        await userEvent.fill(workObjectEditor, "Discarded");
        await userEvent.keyboard("{Escape}");
        await expect
            .poll(() =>
                modeler!.container.querySelector(".djs-direct-editing-content"),
            )
            .toBeNull();
        expect(workObject.businessObject.name).toBe("Original");
        expect(labelText(modeler, workObject)).toContain("Original");

        const annotationEditor = await openInlineEditor(modeler, annotation);
        const editingBounds = annotationEditor.getBoundingClientRect();
        expect(editingBounds.width).toBeGreaterThan(0);
        expect(editingBounds.height).toBeGreaterThan(0);
        await userEvent.fill(annotationEditor, "first line\nsecond line");
        await userEvent.keyboard("{Enter}");
        await expect
            .poll(() => annotation.businessObject.text)
            .toBe("first line\nsecond line");
        expect(labelText(modeler, annotation)).toContain("first line");
        expect(labelText(modeler, annotation)).toContain("second line");
        expect(annotation.width).toBeGreaterThan(0);
        expect(annotation.height).toBeGreaterThan(0);
    });

    // DirectEditing hands on an unchanged text whenever the edit box differs
    // in size from the bounds it was opened with (ADR EDT-5).
    it.each([0.75, 1, 1.37, 2])(
        "adds no undo step for a direct edit confirmed unchanged at zoom %s",
        async (zoom) => {
            modeler = createTestModeler();
            const actor = addActor(modeler, {
                point: { x: 120, y: 120 },
                name: "Buyer",
            });
            const annotation = addAnnotation(modeler, {
                point: { x: 300, y: 310 },
            });
            modeler.modeling.updateLabel(annotation, "only on Mondays");
            modeler.commandStack.clear();
            modeler.get<Canvas>("canvas").zoom(zoom);
            const directEditing = modeler.get<DirectEditing>("directEditing");

            const stepsAdded = [actor, annotation].map((element) => {
                directEditing.activate(element);
                directEditing.complete();
                return modeler!.commandStack.canUndo();
            });

            expect(stepsAdded).toEqual([false, false]);
            expect(annotation.businessObject.text).toBe("only on Mondays");
        },
    );

    // An element record may carry a `name` beside an annotation's `text`;
    // the annotation shows its text, so it is fitted to that alone.
    it("fits an annotation to its text, not to a name its element record carries", () => {
        modeler = createTestModeler();
        const plain = addAnnotation(modeler, { point: { x: 300, y: 310 } });
        const named = addAnnotation(modeler, { point: { x: 600, y: 310 } });
        named.businessObject.name =
            "a name far longer than the text this annotation shows";

        modeler.modeling.updateLabel(plain, "Hi");
        modeler.modeling.updateLabel(named, "Hi");

        expect({ width: named.width, height: named.height }).toEqual({
            width: plain.width,
            height: plain.height,
        });
    });

    it("edits numbered and unnumbered activities through their popup", async () => {
        modeler = createTestModeler();
        const actor = addActor(modeler, { point: { x: 100, y: 120 } });
        const first = addWorkObject(modeler, {
            point: { x: 350, y: 120 },
        });
        const second = addWorkObject(modeler, {
            point: { x: 600, y: 120 },
        });
        const numbered = connect(modeler, actor, first)!;
        const unnumberedActivity = connect(modeler, first, second)!;
        const originalNumber = numbered.businessObject.number;

        let popup = await openActivityPopup(modeler, numbered);
        const labelInput = popup.querySelector<HTMLInputElement>(
            'input[name="label"]',
        )!;
        await userEvent.type(labelInput, "orders");
        await userEvent.click(popupButton(popup, "Update"));

        expect(numbered.businessObject.name).toBe("orders");
        expect(numbered.businessObject.number).toBe(originalNumber);
        expect(labelText(modeler, numbered)).toContain("orders");
        expect(
            graphics(modeler, numbered).querySelector("text.djs-labelNumber")
                ?.textContent,
        ).toBe(String(originalNumber));

        modeler.commandStack.undo();
        expect(numbered.businessObject.name).toBe("");
        expect(numbered.businessObject.number).toBe(originalNumber);
        modeler.commandStack.redo();
        expect(numbered.businessObject.name).toBe("orders");
        expect(numbered.businessObject.number).toBe(originalNumber);

        popup = await openActivityPopup(modeler, numbered);
        await userEvent.fill(
            popup.querySelector<HTMLInputElement>('input[name="label"]')!,
            "cancelled",
        );
        await userEvent.click(popupButton(popup, "Cancel"));
        expect(numbered.businessObject.name).toBe("orders");

        popup = await openActivityPopup(modeler, unnumberedActivity);
        expect(popup.querySelector('input[name="index"]')).toBeNull();
        await userEvent.type(
            popup.querySelector<HTMLInputElement>('input[name="label"]')!,
            "confirms",
        );
        await userEvent.click(popupButton(popup, "Update"));
        expect(unnumberedActivity.businessObject.name).toBe("confirms");
        expect(unnumberedActivity.businessObject.number).toBeNull();
        expect(labelText(modeler, unnumberedActivity)).toContain("confirms");
    });

    it("selects autocomplete suggestions through the undoable editor command", async () => {
        modeler = createTestModeler();
        const alpha = addWorkObject(modeler, {
            point: { x: 160, y: 100 },
        });
        const alpine = addWorkObject(modeler, {
            point: { x: 350, y: 100 },
        });
        const target = addWorkObject(modeler, {
            point: { x: 540, y: 100 },
            name: "Original target",
        });
        const actor = addActor(modeler, { point: { x: 160, y: 300 } });

        // Normal modeling commands seed the live label dictionary.
        modeler.modeling.updateLabel(alpha, "Alpha");
        modeler.modeling.updateLabel(alpine, "Alpine");

        let editor = await openInlineEditor(modeler, target);
        await userEvent.fill(editor, "Al");
        await expect
            .poll(() =>
                Array.from(
                    modeler!.container.querySelectorAll(
                        ".autocomplete-items > div",
                    ),
                ).map((item) => item.textContent),
            )
            .toEqual(["Alpha", "Alpine"]);

        await userEvent.keyboard("{ArrowUp}");
        expect(
            modeler.container.querySelector(".autocomplete-active")
                ?.textContent,
        ).toBe("Alpine");
        await userEvent.keyboard("{ArrowDown}");
        expect(
            modeler.container.querySelector(".autocomplete-active")
                ?.textContent,
        ).toBe("Alpha");
        await userEvent.keyboard("{Enter}");

        await expect.poll(() => target.businessObject.name).toBe("Alpha");
        modeler.commandStack.undo();
        expect(target.businessObject.name).toBe("Original target");
        modeler.commandStack.redo();
        expect(target.businessObject.name).toBe("Alpha");

        editor = await openInlineEditor(modeler, target);
        await userEvent.fill(editor, "manual");
        await userEvent.keyboard("{Shift>}{Enter}{/Shift}");
        expect(
            modeler.container.querySelector(".djs-direct-editing-content"),
        ).not.toBeNull();
        expect(editor.innerText).toContain("\n");
        await userEvent.keyboard("{Enter}");
        await expect.poll(() => target.businessObject.name).toContain("manual");

        editor = await openInlineEditor(modeler, actor);
        await userEvent.type(editor, "Al");
        expect(
            modeler.container.querySelector(".autocomplete-items"),
        ).toBeNull();
        await userEvent.keyboard("{Enter}");
        expect(actor.businessObject.name).toBe("Al");
        expect(alpha.businessObject.name).toBe("Alpha");
    });

    it("renders and mouse-selects an HTML-shaped label as inert text", async () => {
        modeler = createTestModeler();
        const payload = '<img src=x onerror="window.__egonLabelProbe=1">';
        const probeWindow = window as unknown as {
            __egonLabelProbe?: number;
        };
        probeWindow.__egonLabelProbe = 0;

        const source = addWorkObject(modeler, {
            point: { x: 100, y: 100 },
        });
        const target = addWorkObject(modeler, {
            point: { x: 250, y: 100 },
            name: "Original mouse target",
        });

        // Seed the live dictionary through the same modeling command used by
        // normal canvas editing.
        modeler.modeling.updateLabel(source, payload);

        const editor = await openInlineEditor(modeler, target);
        await userEvent.fill(editor, "<img");
        await expect
            .poll(() =>
                Array.from(
                    modeler!.container.querySelectorAll(
                        ".autocomplete-items > div",
                    ),
                ).map((item) => item.textContent),
            )
            .toContain(payload);

        const items = Array.from(
            modeler.container.querySelectorAll<HTMLElement>(
                ".autocomplete-items > div",
            ),
        );
        const payloadItem = items.find((item) => item.textContent === payload)!;
        expect(payloadItem.childElementCount).toBe(0);
        expect(
            modeler.container.querySelector(".autocomplete-items img"),
        ).toBeNull();
        expect(probeWindow.__egonLabelProbe).toBe(0);

        payloadItem.dispatchEvent(
            new MouseEvent("click", { bubbles: true, cancelable: true }),
        );
        expect(payloadItem.classList).toContain("autocomplete-active");
        await userEvent.keyboard("{Enter}");

        await expect.poll(() => target.businessObject.name).toBe(payload);
        expect(probeWindow.__egonLabelProbe).toBe(0);
        modeler.commandStack.undo();
        expect(target.businessObject.name).toBe("Original mouse target");
        modeler.commandStack.redo();
        expect(target.businessObject.name).toBe(payload);
        expect(probeWindow.__egonLabelProbe).toBe(0);
    });
});
