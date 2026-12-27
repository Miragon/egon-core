import "diagram-js/assets/diagram-js.css";
import "../../../../styles.scss";

import type { ModuleDeclaration } from "didi";
import type EventBus from "diagram-js/lib/core/EventBus";
import type { Element } from "diagram-js/lib/model/Types";
import { afterEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";

import {
    createTestDiagram,
    type TestDiagram,
} from "../../../../__tests__/helpers/createTestDiagram";
import { importFixture } from "../../../../__tests__/helpers/importFixture";

/**
 * The question the core asks before the activity popup opens, which an
 * extension module answers as it answers diagram-js's own question for the
 * label editor (ADR EDT-8). Browser tier: every case imports a story into a
 * real canvas and opens the interactions with real pointer and keyboard
 * input (ADR TST-2).
 */

const POPUP_QUESTION = "activityPopup.open.allowed";
const LABEL_EDITOR_QUESTION = "directEditing.activate.allowed";

type Answer = (event: { element: Element; preventDefault(): void }) => unknown;

/** An extension module that answers `question` on the raw bus, as a host's does. */
function answering(question: string, answer: Answer): ModuleDeclaration {
    function answerQuestion(eventBus: EventBus): void {
        eventBus.on(question, answer);
    }
    answerQuestion.$inject = ["eventBus"];
    return { __init__: [answerQuestion] };
}

function hitTarget(diagram: TestDiagram, elementId: string): SVGElement {
    return diagram.container.querySelector(
        `[data-element-id="${elementId}"] .djs-hit`,
    )!;
}

function labelEditor(diagram: TestDiagram): HTMLElement | null {
    return diagram.container.querySelector(".djs-direct-editing-content");
}

function activityPopup(diagram: TestDiagram): HTMLElement | null {
    return diagram.container.querySelector("[data-numbering-popup]");
}

function popupLabelField(diagram: TestDiagram): HTMLInputElement {
    return activityPopup(diagram)!.querySelector('input[name="label"]')!;
}

describe("the question before the activity popup opens (browser)", () => {
    let diagram: TestDiagram | undefined;

    afterEach(async () => {
        await userEvent.cleanup();
        if (diagram) {
            // The pointer outlives the canvas: parked at its corner, it
            // hovers nothing in the next spec's.
            await userEvent.hover(diagram.container, {
                position: { x: 1, y: 1 },
                force: true,
            } as never);
        }
        diagram?.cleanup();
        diagram = undefined;
    });

    async function cinemaStory(
        ...modules: ModuleDeclaration[]
    ): Promise<TestDiagram> {
        diagram = await createTestDiagram({}, modules);
        diagram.client.import(importFixture("egn_cinema_story.egn.json"));
        return diagram;
    }

    async function doubleClick(
        story: TestDiagram,
        elementId: string,
    ): Promise<void> {
        await userEvent.dblClick(hitTarget(story, elementId), {
            force: true,
        } as never);
    }

    async function selectAndPressE(
        story: TestDiagram,
        elementId: string,
    ): Promise<void> {
        await userEvent.click(hitTarget(story, elementId), {
            force: true,
        } as never);
        await userEvent.keyboard("e");
    }

    const WAYS_TO_OPEN = [
        ["a double-click on the activity", doubleClick],
        ["E with the activity selected", selectAndPressE],
    ] as const;

    it.each(WAYS_TO_OPEN)(
        "keeps the popup shut on %s when a listener answers false",
        async (_, open) => {
            const asked: string[] = [];
            const story = await cinemaStory(
                answering(POPUP_QUESTION, ({ element }) => {
                    asked.push(element.id);
                    return false;
                }),
            );

            await story.events.none("story.changed", () =>
                open(story, "connection_1"),
            );

            expect(asked).toEqual(["connection_1"]);
            expect(activityPopup(story)).toBeNull();
        },
    );

    it("keeps the popup shut when a listener prevents the default", async () => {
        const story = await cinemaStory(
            answering(POPUP_QUESTION, (event) => event.preventDefault()),
        );

        await doubleClick(story, "connection_1");

        expect(activityPopup(story)).toBeNull();
    });

    it.each(WAYS_TO_OPEN)(
        "opens the popup on %s when no listener answers",
        async (_, open) => {
            const story = await cinemaStory(
                answering(POPUP_QUESTION, () => undefined),
            );

            await open(story, "connection_1");

            expect(activityPopup(story)).not.toBeNull();
        },
    );

    it("asks nothing for an element that opens the label editor, which opens", async () => {
        const story = await cinemaStory(answering(POPUP_QUESTION, () => false));

        await doubleClick(story, "shape_moviegoer");

        await expect.poll(() => labelEditor(story)).not.toBeNull();
    });

    it("leaves the popup open on another activity alone when it refuses", async () => {
        const story = await cinemaStory(
            answering(POPUP_QUESTION, ({ element }) =>
                element.id === "connection_2" ? undefined : false,
            ),
        );
        await doubleClick(story, "connection_2");
        await userEvent.fill(popupLabelField(story), "pays for");

        const activity = story.services
            .get<{ get(id: string): Element }>("elementRegistry")
            .get("connection_1");
        story.services
            .get<{ open(element: Element): void }>("domainStoryInteractions")
            .open(activity);

        expect(popupLabelField(story).value).toBe("pays for");
    });

    it.each([
        [
            "a host's view change",
            (story: TestDiagram) =>
                story.client.setViewport({
                    x: 120,
                    y: 80,
                    width: 640,
                    height: 480,
                }),
        ],
        [
            "an import",
            (story: TestDiagram) =>
                story.client.import(importFixture("egn_cinema_story.egn.json")),
        ],
    ])(
        "asks again when %s would reopen the popup, and drops its input when refused",
        async (_, change) => {
            let locked = false;
            const story = await cinemaStory(
                answering(POPUP_QUESTION, () => (locked ? false : undefined)),
            );
            await doubleClick(story, "connection_2");
            await userEvent.fill(popupLabelField(story), "pays for");
            locked = true;

            await story.events.none("story.changed", () => change(story));

            expect(activityPopup(story)).toBeNull();
        },
    );

    it("opens no popup on an activity that a listener's import replaced", async () => {
        const story = await cinemaStory();
        story.services.get<EventBus>("eventBus").once(POPUP_QUESTION, () => {
            story.client.import(importFixture("egn_cinema_story.egn.json"));
        });

        await doubleClick(story, "connection_1");
        expect(activityPopup(story)).toBeNull();

        await doubleClick(story, "connection_1");
        expect(activityPopup(story)).not.toBeNull();
    });

    it("opens no popup when a listener destroys the client", async () => {
        const story = await cinemaStory();
        story.services.get<EventBus>("eventBus").once(POPUP_QUESTION, () => {
            story.client.destroy();
        });
        const interactions = story.services.get<{
            open(element: Element): void;
        }>("domainStoryInteractions");
        const activity = story.services
            .get<{ get(id: string): Element }>("elementRegistry")
            .get("connection_1");

        expect(() => interactions.open(activity)).not.toThrow();

        expect(activityPopup(story)).toBeNull();
    });

    it("lets one module that answers both questions keep every interaction shut", async () => {
        const story = await cinemaStory(
            answering(POPUP_QUESTION, () => false),
            answering(LABEL_EDITOR_QUESTION, () => false),
        );

        await doubleClick(story, "connection_1");
        await doubleClick(story, "shape_moviegoer");

        expect(activityPopup(story)).toBeNull();
        expect(labelEditor(story)).toBeNull();
    });
});
