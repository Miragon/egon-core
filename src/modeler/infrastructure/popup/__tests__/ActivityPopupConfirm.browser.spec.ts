import "diagram-js/assets/diagram-js.css";
import "../../../../styles.scss";

import { afterEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import type CommandStack from "diagram-js/lib/command/CommandStack";
import type Canvas from "diagram-js/lib/core/Canvas";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type { DirectEditing } from "diagram-js-direct-editing";

import { aStory } from "../../../../__tests__/builders/aStory";
import {
    createTestDiagram,
    type TestDiagram,
} from "../../../../__tests__/helpers/createTestDiagram";
import {
    TEST_ICON_NAMES,
    TEST_ICON_SET,
} from "../../../../__tests__/helpers/testIconSet";

/** Two sentences whose sequence numbers leave a gap: 1 and 3. */
function storyWithAGap() {
    return aStory()
        .actor("actor_alice", { icon: TEST_ICON_NAMES.person, label: "Alice" })
        .workObject("work_invoice", {
            icon: TEST_ICON_NAMES.document,
            label: "Invoice",
            at: { x: 300, y: 0 },
        })
        .actor("actor_bob", {
            icon: TEST_ICON_NAMES.person,
            label: "Bob",
            at: { x: 0, y: 250 },
        })
        .workObject("work_receipt", {
            icon: TEST_ICON_NAMES.document,
            label: "Receipt",
            at: { x: 300, y: 250 },
        })
        .activity("actor_alice", "work_invoice", {
            id: "activity_writes",
            label: "writes",
            number: 1,
        })
        .activity("actor_bob", "work_receipt", {
            id: "activity_files",
            label: "files",
            number: 3,
        })
        .toDocument(TEST_ICON_SET);
}

/**
 * Two activities that share sequence number 2, which allows parallel
 * activities, and one after them at 3.
 */
function storyWithParallelActivities() {
    return aStory()
        .actor("actor_alice", { icon: TEST_ICON_NAMES.person, label: "Alice" })
        .workObject("work_invoice", {
            icon: TEST_ICON_NAMES.document,
            label: "Invoice",
            at: { x: 300, y: 0 },
        })
        .actor("actor_bob", {
            icon: TEST_ICON_NAMES.person,
            label: "Bob",
            at: { x: 0, y: 250 },
        })
        .workObject("work_receipt", {
            icon: TEST_ICON_NAMES.document,
            label: "Receipt",
            at: { x: 300, y: 250 },
        })
        .actor("actor_carol", {
            icon: TEST_ICON_NAMES.person,
            label: "Carol",
            at: { x: 0, y: 500 },
        })
        .workObject("work_payment", {
            icon: TEST_ICON_NAMES.document,
            label: "Payment",
            at: { x: 300, y: 500 },
        })
        .activity("actor_alice", "work_invoice", {
            id: "activity_writes",
            label: "writes",
            number: 2,
            multipleNumberAllowed: true,
        })
        .activity("actor_bob", "work_receipt", {
            id: "activity_files",
            label: "files",
            number: 2,
            multipleNumberAllowed: true,
        })
        .activity("actor_carol", "work_payment", {
            id: "activity_pays",
            label: "pays",
            number: 3,
        })
        .toDocument(TEST_ICON_SET);
}

/**
 * How the activity popup is confirmed, discarded and opened, driven with real
 * pointer and keyboard input. Browser tier: every case imports a story into a
 * real canvas (ADR TST-2).
 */
describe("activity popup (browser)", () => {
    let diagram: TestDiagram | undefined;

    afterEach(async () => {
        await userEvent.cleanup();
        diagram?.cleanup();
        diagram = undefined;
    });

    async function showStory(story = storyWithAGap()): Promise<TestDiagram> {
        diagram = await createTestDiagram();
        diagram.client.import(story);
        return diagram;
    }

    function activity(id: string) {
        return diagram!.services
            .get<ElementRegistry>("elementRegistry")
            .get(id)!.businessObject;
    }

    function hitArea(id: string): Element {
        return diagram!.container.querySelector(
            `[data-element-id="${id}"] .djs-hit`,
        )!;
    }

    function popup(): HTMLElement | null {
        return diagram!.container.querySelector<HTMLElement>(
            "[data-numbering-popup]",
        );
    }

    function popupInput(name: string): HTMLInputElement {
        return popup()!.querySelector<HTMLInputElement>(
            `input[name="${name}"]`,
        )!;
    }

    async function openPopup(id: string): Promise<void> {
        await userEvent.dblClick(hitArea(id), { force: true } as never);
        await expect
            .poll(() => document.activeElement)
            .toBe(popupInput("label"));
    }

    async function select(id: string): Promise<void> {
        await userEvent.click(hitArea(id), { force: true } as never);
    }

    function directEditingIsActive(): boolean {
        return diagram!.services.get<DirectEditing>("directEditing").isActive();
    }

    function button(text: string): HTMLElement {
        return Array.from(popup()!.querySelectorAll("button")).find(
            (candidate) => candidate.textContent?.trim() === text,
        )!;
    }

    function canUndo(): boolean {
        return diagram!.services.get<CommandStack>("commandStack").canUndo();
    }

    describe("a label-only change", () => {
        it("keeps the sequence numbers of the other activities", async () => {
            await showStory();
            await openPopup("activity_writes");

            await userEvent.type(popupInput("label"), " down");
            await userEvent.click(
                popup()!.querySelector<HTMLElement>("button")!,
            );

            expect(activity("activity_writes").name).toBe("writes down");
            expect(activity("activity_files").number).toBe(3);
        });
    });

    describe("an allowance-only change", () => {
        it("moves the other activities on when parallel activities stop being allowed", async () => {
            await showStory(storyWithParallelActivities());
            await openPopup("activity_writes");

            await userEvent.click(popupInput("parallelActivities"));
            await userEvent.keyboard("{Enter}");

            expect(activity("activity_writes").number).toBe(2);
            expect(activity("activity_writes").multipleNumberAllowed).toBe(
                false,
            );
            expect(activity("activity_files").number).toBe(3);
            expect(activity("activity_pays").number).toBe(4);
        });
    });

    describe("the keyboard", () => {
        it("confirms with Enter the sequence number typed into its field", async () => {
            await showStory();
            await openPopup("activity_writes");
            await userEvent.clear(popupInput("index"));

            await userEvent.type(popupInput("index"), "12{Enter}");

            expect(popup()).toBeNull();
            expect(activity("activity_writes").number).toBe(12);
            expect(activity("activity_writes").name).toBe("writes");
        });

        it("confirms with Enter the label typed into its field", async () => {
            await showStory();
            await openPopup("activity_writes");

            await userEvent.type(popupInput("label"), " down{Enter}");

            expect(popup()).toBeNull();
            expect(activity("activity_writes").name).toBe("writes down");
        });

        it("leaves Enter on the Cancel button to that button", async () => {
            await showStory();
            await openPopup("activity_writes");
            await userEvent.type(popupInput("label"), " down");
            const cancel = Array.from(popup()!.querySelectorAll("button")).find(
                (button) => button.textContent?.trim() === "Cancel",
            )!;
            cancel.focus();

            await userEvent.keyboard("{Enter}");

            expect(popup()).toBeNull();
            expect(activity("activity_writes").name).toBe("writes");
        });

        it("discards with Escape what was typed", async () => {
            const { events } = await showStory();
            await openPopup("activity_writes");
            await userEvent.type(popupInput("label"), " down");

            await events.none("story.changed", () =>
                userEvent.keyboard("{Escape}"),
            );

            expect(popup()).toBeNull();
            expect(activity("activity_writes").name).toBe("writes");
            expect(canUndo()).toBe(false);
        });
    });

    describe("a click outside", () => {
        it("adds no undo step and tells the host nothing when nothing changed", async () => {
            const { container, events } = await showStory();
            await openPopup("activity_writes");

            await events.none("story.changed", () =>
                userEvent.click(container, {
                    position: { x: 5, y: 5 },
                } as never),
            );

            expect(popup()).toBeNull();
            expect(canUndo()).toBe(false);
        });
    });

    describe("a replay start", () => {
        it("closes the popup without committing what was typed", async () => {
            const { client } = await showStory();
            await openPopup("activity_writes");
            await userEvent.type(popupInput("label"), " down");

            client.startReplay();

            expect(popup()).toBeNull();
            expect(activity("activity_writes").name).toBe("writes");
        });

        it("keeps the replay running when the user clicks the canvas next", async () => {
            const { client, container } = await showStory();
            await openPopup("activity_writes");
            await userEvent.type(popupInput("label"), " down");
            client.startReplay();

            await userEvent.click(container, {
                position: { x: 5, y: 5 },
            } as never);

            expect(client.getReplayState().active).toBe(true);
            expect(activity("activity_writes").name).toBe("writes");
        });
    });

    describe("the E key", () => {
        it("opens the popup on a selected activity, not the label editor", async () => {
            await showStory();
            await userEvent.click(hitArea("activity_writes"), {
                force: true,
            } as never);

            await userEvent.keyboard("e");

            expect(
                diagram!.services
                    .get<DirectEditing>("directEditing")
                    .isActive(),
            ).toBe(false);
            expect(popup()).not.toBeNull();
            expect(popupInput("label").value).toBe("writes");
            expect(popupInput("index").value).toBe("1");
            await expect
                .poll(() => document.activeElement)
                .toBe(popupInput("label"));
        });

        it("opens the label editor on a selected actor, not the popup", async () => {
            await showStory();
            await select("actor_alice");

            await userEvent.keyboard("e");

            expect(directEditingIsActive()).toBe(true);
            expect(popup()).toBeNull();
        });

        it.each([
            ["Enter in the label field", () => userEvent.keyboard("{Enter}")],
            ["Escape", () => userEvent.keyboard("{Escape}")],
            ["the Update button", () => userEvent.click(button("Update"))],
            ["the Cancel button", () => userEvent.click(button("Cancel"))],
        ])(
            "reaches the canvas again after the popup closes with %s",
            async (_name, closePopup) => {
                await showStory();
                await select("activity_writes");
                await userEvent.keyboard("e");
                await expect
                    .poll(() => document.activeElement)
                    .toBe(popupInput("label"));
                await userEvent.type(popupInput("label"), " down");

                await closePopup();

                expect(popup()).toBeNull();
                await expect
                    .poll(() =>
                        diagram!.services.get<Canvas>("canvas").isFocused(),
                    )
                    .toBe(true);
                await userEvent.keyboard("e");
                expect(popup()).not.toBeNull();
            },
        );
    });
});
