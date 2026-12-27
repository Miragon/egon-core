import { afterEach, describe, expect, it, vi } from "vitest";
import type Canvas from "diagram-js/lib/core/Canvas";
import type CommandStack from "diagram-js/lib/command/CommandStack";
import EventBus from "diagram-js/lib/core/EventBus";
import type { Connection } from "diagram-js/lib/model/Types";

import { DomainStoryPopupService } from "../DomainStoryPopupService";
import { ElementType } from "../../../../story/domain/elementTypes";

/**
 * The popup's contract: translate the form into exactly one `activity.changed`
 * and touch nothing else. Driven through the real preact render because the
 * mapping spans `PopupMenu`'s state too. Unit tier: no canvas, no SVG (ADR TST-2).
 */
describe("DomainStoryPopupService", () => {
    const liveBuses: EventBus[] = [];

    /**
     * An activity as the popup reads it: a type, the element it starts at,
     * its parent on the canvas, waypoints, its element record. It starts at
     * an actor unless told otherwise, so it is numbered.
     */
    function makeActivity(
        businessObject: Record<string, unknown>,
        sourceType: string = ElementType.ACTOR + "Person",
    ): Connection {
        return {
            id: businessObject["id"],
            type: ElementType.ACTIVITY,
            source: { id: "source", type: sourceType },
            parent: { id: "root" },
            waypoints: [
                { x: 0, y: 0 },
                { x: 100, y: 100 },
            ],
            businessObject,
        } as unknown as Connection;
    }

    function makeSut(
        options: {
            container?: HTMLElement;
        } = {},
    ) {
        // A real bus without a canvas: the service and its listener on the
        // page both end on its `diagram.destroy`.
        const eventBus = new EventBus();
        const destroy = (): void => {
            eventBus.fire("diagram.destroy");
        };
        const commandStack = { execute: vi.fn() } as unknown as CommandStack;
        const container = options.container ?? document.createElement("div");
        if (!container.isConnected) document.body.appendChild(container);
        const canvas = {
            viewbox: () => ({ x: 0, y: 0, scale: 1 }),
            getContainer: () => container,
            restoreFocus: () => {},
        } as unknown as Canvas;

        const service = new DomainStoryPopupService(
            canvas,
            eventBus,
            commandStack,
        );
        liveBuses.push(eventBus);

        return { commandStack, container, destroy, service };
    }

    /** Opens the popup and waits for the outside-click handler's timer. */
    async function openPopup(
        service: DomainStoryPopupService,
        container: HTMLElement,
        element: Connection,
    ): Promise<HTMLElement> {
        service.open(element);
        await new Promise((resolve) => setTimeout(resolve, 0));
        return container.querySelector<HTMLElement>(
            '[data-numbering-popup="true"]',
        )!;
    }

    const inputNamed = (popup: HTMLElement, name: string) =>
        popup.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;

    /** Types into an input and lets preact flush the resulting state update. */
    async function setInputValue(input: HTMLInputElement, value: string) {
        input.value = value;
        input.dispatchEvent(new Event("input", { bubbles: true }));
        await new Promise((resolve) => setTimeout(resolve, 0));
    }

    function clickUpdate(popup: HTMLElement) {
        Array.from(popup.querySelectorAll("button"))
            .find((button) => button.textContent?.trim() === "Update")!
            .dispatchEvent(new MouseEvent("click", { bubbles: true }));
    }

    afterEach(() => {
        liveBuses.splice(0).forEach((eventBus) => {
            eventBus.fire("diagram.destroy");
        });
        document.body.innerHTML = "";
        vi.useRealTimers();
    });

    describe("instance ownership and lifecycle", () => {
        it("mounts in its id-free canvas container", async () => {
            const { container, service } = makeSut();
            const element = makeActivity({
                id: "activity_1",
                name: "old",
                number: 1,
                multipleNumberAllowed: false,
            });

            const popup = await openPopup(service, container, element);

            expect(container.id).toBe("");
            expect(popup.parentElement?.parentElement).toBe(container);
            expect(
                container.querySelectorAll(
                    '[data-numbering-popup-mount="true"]',
                ),
            ).toHaveLength(1);
        });

        it("keeps two instances independent and treats the other popup as outside", async () => {
            const first = makeSut();
            const second = makeSut();
            const firstElement = makeActivity({
                id: "activity_1",
                name: "first",
                number: 1,
                multipleNumberAllowed: false,
            });
            const secondElement = makeActivity({
                id: "activity_2",
                name: "second",
                number: 2,
                multipleNumberAllowed: false,
            });

            const firstPopup = await openPopup(
                first.service,
                first.container,
                firstElement,
            );
            const secondPopup = await openPopup(
                second.service,
                second.container,
                secondElement,
            );

            await setInputValue(inputNamed(firstPopup, "label"), "edited");
            inputNamed(secondPopup, "label").dispatchEvent(
                new MouseEvent("click", { bubbles: true }),
            );

            expect(first.commandStack.execute).toHaveBeenCalledTimes(1);
            expect(second.commandStack.execute).not.toHaveBeenCalled();
            expect(firstPopup.isConnected).toBe(false);
            expect(secondPopup.isConnected).toBe(true);
        });

        it("replaces a popup and submits the replacement on outside click", async () => {
            const { commandStack, container, service } = makeSut();
            const firstElement = makeActivity({
                id: "activity_1",
                name: "first",
                number: 1,
                multipleNumberAllowed: false,
            });
            const secondElement = makeActivity({
                id: "activity_2",
                name: "second",
                number: 2,
                multipleNumberAllowed: false,
            });

            const firstPopup = await openPopup(
                service,
                container,
                firstElement,
            );
            const secondPopup = await openPopup(
                service,
                container,
                secondElement,
            );
            await setInputValue(inputNamed(secondPopup, "label"), "edited");
            document.body.dispatchEvent(
                new MouseEvent("click", { bubbles: true }),
            );

            expect(firstPopup.isConnected).toBe(false);
            expect(secondPopup.isConnected).toBe(false);
            expect(
                container.querySelectorAll(
                    '[data-numbering-popup-mount="true"]',
                ),
            ).toHaveLength(0);
            expect(commandStack.execute).toHaveBeenCalledTimes(1);
            expect(commandStack.execute).toHaveBeenCalledWith(
                "activity.changed",
                expect.objectContaining({
                    businessObject: secondElement.businessObject,
                    element: secondElement,
                }),
            );
        });

        it("submits current form values on an outside click", async () => {
            const { commandStack, container, service } = makeSut();
            const element = makeActivity({
                id: "activity_1",
                name: "old",
                number: 3,
                multipleNumberAllowed: false,
            });
            const popup = await openPopup(service, container, element);
            await setInputValue(inputNamed(popup, "label"), "outside update");

            document.body.dispatchEvent(
                new MouseEvent("click", { bubbles: true }),
            );

            expect(commandStack.execute).toHaveBeenCalledWith(
                "activity.changed",
                expect.objectContaining({ newLabel: "outside update" }),
            );
            expect(popup.isConnected).toBe(false);
        });

        it("cancels without submitting", async () => {
            const { commandStack, container, service } = makeSut();
            const element = makeActivity({
                id: "activity_1",
                name: "old",
                number: 3,
                multipleNumberAllowed: false,
            });
            const popup = await openPopup(service, container, element);

            Array.from(popup.querySelectorAll("button"))
                .find((button) => button.textContent?.trim() === "Cancel")!
                .dispatchEvent(new MouseEvent("click", { bubbles: true }));

            expect(commandStack.execute).not.toHaveBeenCalled();
            expect(popup.isConnected).toBe(false);
        });

        it("destroys cleanly before outside-click registration", () => {
            vi.useFakeTimers();
            const { commandStack, container, destroy, service } = makeSut();
            const element = makeActivity({
                id: "activity_1",
                name: "old",
                number: 3,
                multipleNumberAllowed: false,
            });

            service.open(element);
            destroy();
            vi.runAllTimers();
            document.body.dispatchEvent(
                new MouseEvent("click", { bubbles: true }),
            );

            expect(commandStack.execute).not.toHaveBeenCalled();
            expect(
                container.querySelector('[data-numbering-popup-mount="true"]'),
            ).toBeNull();
        });

        it("destroys cleanly after outside-click registration", async () => {
            const { commandStack, container, destroy, service } = makeSut();
            const element = makeActivity({
                id: "activity_1",
                name: "old",
                number: 3,
                multipleNumberAllowed: false,
            });

            await openPopup(service, container, element);
            destroy();
            document.body.dispatchEvent(
                new MouseEvent("click", { bubbles: true }),
            );

            expect(commandStack.execute).not.toHaveBeenCalled();
            expect(
                container.querySelector('[data-numbering-popup-mount="true"]'),
            ).toBeNull();
        });
    });

    describe("handleUpdate", () => {
        it("executes exactly one activity.changed carrying the form values", async () => {
            const { commandStack, container, service } = makeSut();
            const element = makeActivity({
                id: "activity_1",
                name: "old",
                number: 3,
                multipleNumberAllowed: false,
            });
            const popup = await openPopup(service, container, element);

            await setInputValue(inputNamed(popup, "label"), "new label");
            await setInputValue(inputNamed(popup, "index"), "1");
            clickUpdate(popup);

            expect(commandStack.execute).toHaveBeenCalledTimes(1);
            expect(commandStack.execute).toHaveBeenCalledWith(
                "activity.changed",
                {
                    businessObject: element.businessObject,
                    element,
                    newLabel: "new label",
                    newNumber: 1,
                    newMultipleNumberAllowed: false,
                },
            );
        });

        // Module code is strict mode, so a write to a frozen object throws.
        it("does not write to the model", async () => {
            const { container, service } = makeSut();
            const element = makeActivity({
                id: "activity_1",
                name: "old",
                number: 3,
                multipleNumberAllowed: false,
            });
            const popup = await openPopup(service, container, element);
            await setInputValue(inputNamed(popup, "index"), "1");

            Object.freeze(element.businessObject);

            expect(() => clickUpdate(popup)).not.toThrow();
            expect(element.businessObject.number).toBe(3);
        });

        // `PopupMenu` reads an empty field as 0; the handler must see no
        // sequence number, not a sequence number to cascade from.
        it("submits null for an empty sequence number field", async () => {
            const { commandStack, container, service } = makeSut();
            const element = makeActivity({
                id: "activity_1",
                name: "old",
                number: 3,
                multipleNumberAllowed: false,
            });
            const popup = await openPopup(service, container, element);

            await setInputValue(inputNamed(popup, "index"), "");
            clickUpdate(popup);

            expect(commandStack.execute).toHaveBeenCalledWith(
                "activity.changed",
                expect.objectContaining({ newNumber: null }),
            );
        });

        it.each([
            { typed: "-1", expected: 1, why: "below 1 is clamped to 1" },
            { typed: "2.5", expected: 3, why: "a fraction is rounded" },
            {
                typed: "4294967294",
                expected: 9999,
                why: "clamped to the bound",
            },
        ])(
            "submits $expected for a typed $typed ($why)",
            async ({ typed, expected }) => {
                const { commandStack, container, service } = makeSut();
                const element = makeActivity({
                    id: "activity_1",
                    name: "old",
                    number: 5,
                    multipleNumberAllowed: false,
                });
                const popup = await openPopup(service, container, element);

                await setInputValue(inputNamed(popup, "index"), typed);
                clickUpdate(popup);

                expect(commandStack.execute).toHaveBeenCalledWith(
                    "activity.changed",
                    expect.objectContaining({ newNumber: expected }),
                );
            },
        );

        it("submits a clamped sequence number on an outside click too", async () => {
            const { commandStack, container, service } = makeSut();
            const element = makeActivity({
                id: "activity_1",
                name: "old",
                number: 3,
                multipleNumberAllowed: false,
            });
            const popup = await openPopup(service, container, element);

            await setInputValue(inputNamed(popup, "index"), "-1");
            document.body.dispatchEvent(
                new MouseEvent("click", { bubbles: true }),
            );

            expect(commandStack.execute).toHaveBeenCalledWith(
                "activity.changed",
                expect.objectContaining({ newNumber: 1 }),
            );
        });

        // An unchecked box would clear the allowance on a plain re-save.
        it("opens an activity that allows parallel activities checked and submits true", async () => {
            const { commandStack, container, service } = makeSut();
            const element = makeActivity({
                id: "activity_1",
                name: "old",
                number: 1,
                multipleNumberAllowed: true,
            });
            const popup = await openPopup(service, container, element);

            const box = inputNamed(popup, "parallelActivities");
            expect(
                box.parentElement?.querySelector("label")?.textContent?.trim(),
            ).toBe("Parallel activities:");
            expect(box.checked).toBe(true);

            await setInputValue(inputNamed(popup, "label"), "new");
            clickUpdate(popup);

            expect(commandStack.execute).toHaveBeenCalledWith(
                "activity.changed",
                expect.objectContaining({ newMultipleNumberAllowed: true }),
            );
        });

        it("submits no sequence number for an unnumbered activity", async () => {
            const { commandStack, container, service } = makeSut();
            const element = makeActivity(
                {
                    id: "activity_1",
                    name: "replies",
                    number: null,
                    multipleNumberAllowed: false,
                },
                ElementType.WORK_OBJECT + "Document",
            );
            const popup = await openPopup(service, container, element);

            // No sequence number input is rendered at all for it.
            expect(popup.querySelector('input[name="index"]')).toBeNull();

            await setInputValue(inputNamed(popup, "label"), "answers");
            clickUpdate(popup);

            expect(commandStack.execute).toHaveBeenCalledWith(
                "activity.changed",
                expect.objectContaining({ newNumber: null }),
            );
        });

        it("executes nothing when the form is confirmed unchanged", async () => {
            const { commandStack, container, service } = makeSut();
            const element = makeActivity({
                id: "activity_1",
                name: "old",
                number: 1,
                multipleNumberAllowed: false,
            });
            const popup = await openPopup(service, container, element);

            clickUpdate(popup);

            expect(commandStack.execute).not.toHaveBeenCalled();
            expect(popup.isConnected).toBe(false);
        });
    });
});
