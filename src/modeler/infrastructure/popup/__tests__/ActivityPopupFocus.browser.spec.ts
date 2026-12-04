import "diagram-js/assets/diagram-js.css";
import "../../../../styles.scss";

import { afterEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";

import {
    createTestDiagram,
    type TestDiagram,
} from "../../../../__tests__/helpers/createTestDiagram";
import { importFixture } from "../../../../__tests__/helpers/importFixture";

/**
 * Where the keys a user types into the activity popup go. Browser tier: the
 * popup opens on an activity of a story imported into a real canvas, and is
 * driven with real pointer and keyboard input (ADR TST-2).
 */
describe("activity popup focus (browser)", () => {
    let diagram: TestDiagram | undefined;

    afterEach(async () => {
        await userEvent.cleanup();
        diagram?.cleanup();
        diagram = undefined;
    });

    function popupInput(name: string): HTMLInputElement {
        return diagram!.container.querySelector<HTMLInputElement>(
            `[data-numbering-popup] input[name="${name}"]`,
        )!;
    }

    it("keeps every key typed into the sequence number field there", async () => {
        diagram = await createTestDiagram();
        diagram.client.import(importFixture("egn_cinema_story.egn.json"));
        await userEvent.dblClick(
            diagram.container.querySelector(
                '[data-element-id="connection_2"] .djs-hit',
            )!,
            { force: true } as never,
        );
        await expect
            .poll(() => document.activeElement)
            .toBe(popupInput("label"));

        await userEvent.click(popupInput("index"));
        await userEvent.keyboard("{Backspace}");
        await userEvent.keyboard("4");
        await userEvent.keyboard("5");

        expect(popupInput("index").value).toBe("45");
        expect(popupInput("label").value).toBe("buys ticket from");
    });
});
