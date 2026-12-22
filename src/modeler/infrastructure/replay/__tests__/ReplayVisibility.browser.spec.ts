import "diagram-js/assets/diagram-js.css";
import "../../../../styles.scss";

import type CommandStack from "diagram-js/lib/command/CommandStack";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type EventBus from "diagram-js/lib/core/EventBus";
import { afterEach, describe, expect, it } from "vitest";

import {
    aStory,
    type StoryBuilder,
} from "../../../../__tests__/builders/aStory";
import {
    createTestDiagram,
    type TestDiagram,
} from "../../../../__tests__/helpers/createTestDiagram";
import {
    TEST_ICON_NAMES,
    TEST_ICON_SET,
} from "../../../../__tests__/helpers/testIconSet";
import type { DomainStoryDocument } from "../../../../story/domain/DomainStoryDocument";

function twoSentenceStoryBuilder(): StoryBuilder {
    const person = { icon: TEST_ICON_NAMES.person };
    const document = { icon: TEST_ICON_NAMES.document };
    return aStory()
        .actor("actor_alice", { ...person, label: "Alice" })
        .workObject("work_invoice", {
            ...document,
            label: "Invoice",
            at: { x: 250, y: 0 },
        })
        .actor("actor_bob", { ...person, label: "Bob", at: { x: 0, y: 250 } })
        .workObject("work_receipt", {
            ...document,
            label: "Receipt",
            at: { x: 250, y: 250 },
        })
        .activity("actor_alice", "work_invoice", {
            id: "activity_writes",
            label: "writes",
            number: 1,
        })
        .activity("actor_bob", "work_receipt", {
            id: "activity_files",
            label: "files",
            number: 2,
        });
}

function twoSentenceStory(): DomainStoryDocument {
    return twoSentenceStoryBuilder().toDocument(TEST_ICON_SET);
}

function twoSentenceStoryWithAGroupAroundTheFirstSentence(): DomainStoryDocument {
    return twoSentenceStoryBuilder()
        .group(["actor_alice", "work_invoice"], { id: "group_billing" })
        .toDocument(TEST_ICON_SET);
}

const FIRST_SENTENCE = ["activity_writes", "actor_alice", "work_invoice"];
const SECOND_SENTENCE = ["activity_files", "actor_bob", "work_receipt"];
const WHOLE_STORY = [
    "activity_files",
    "activity_writes",
    "actor_alice",
    "actor_bob",
    "work_invoice",
    "work_receipt",
];

/**
 * What a user sees of a replay, with the shipped stylesheet loaded: diagram-js
 * writes `display` as an inline style on every element it draws, so only a
 * rendered canvas with the real styles shows whether a hidden element is
 * gone. Browser tier: every case imports a story (ADR TST-2).
 */
describe("Replay visibility", () => {
    let diagram: TestDiagram | undefined;

    afterEach(() => {
        diagram?.cleanup();
        diagram = undefined;
    });

    async function diagramShowingTheStory(
        story: DomainStoryDocument = twoSentenceStory(),
    ): Promise<TestDiagram> {
        diagram = await createTestDiagram();
        diagram.client.import(story);
        return diagram;
    }

    // Chromium's `checkVisibility()` reports an SVG group with
    // `display: none` as visible, so the computed style decides.
    function shownElementIds(container: HTMLElement): string[] {
        return Array.from(
            container.querySelectorAll<SVGGElement>(".djs-element"),
        )
            .filter((graphics) => getComputedStyle(graphics).display !== "none")
            .map((graphics) => graphics.dataset["elementId"] ?? "")
            .filter((id) => !id.startsWith("__implicitroot"))
            .sort();
    }

    function currentElementIds(container: HTMLElement): string[] {
        return Array.from(
            container.querySelectorAll<SVGGElement>(
                ".djs-element.egon-replay-current",
            ),
        )
            .map((graphics) => graphics.dataset["elementId"] ?? "")
            .sort();
    }

    it("shows only the first sentence at the first replay step", async () => {
        const { client, container } = await diagramShowingTheStory();

        client.startReplay();

        expect(shownElementIds(container)).toEqual(FIRST_SENTENCE);
    });

    it("shows the whole story again when the replay stops", async () => {
        const { client, container } = await diagramShowingTheStory();
        client.startReplay();
        expect(shownElementIds(container)).toEqual(FIRST_SENTENCE);

        client.stopReplay();

        expect(shownElementIds(container)).toEqual(WHOLE_STORY);
    });

    it("highlights only the sentences of the current replay step", async () => {
        const { client, container } = await diagramShowingTheStory();
        client.startReplay();
        expect(currentElementIds(container)).toEqual(FIRST_SENTENCE);

        client.nextReplayStep();

        expect(shownElementIds(container)).toEqual(WHOLE_STORY);
        expect(currentElementIds(container)).toEqual(SECOND_SENTENCE);
    });

    it("hides the later sentences again when the replay steps back", async () => {
        const { client, container } = await diagramShowingTheStory();
        client.startReplay();
        client.nextReplayStep();

        client.previousReplayStep();

        expect(shownElementIds(container)).toEqual(FIRST_SENTENCE);
        expect(currentElementIds(container)).toEqual(FIRST_SENTENCE);
    });

    it("shows the whole story, nothing highlighted, when a replay stops at its last step", async () => {
        const { client, container } = await diagramShowingTheStory();
        client.startReplay();
        client.seekReplayStep(1);

        client.stopReplay();

        expect(shownElementIds(container)).toEqual(WHOLE_STORY);
        expect(currentElementIds(container)).toEqual([]);
    });

    it("shows and hides the groups as the user chooses during a replay", async () => {
        const { client, container } = await diagramShowingTheStory(
            twoSentenceStoryWithAGroupAroundTheFirstSentence(),
        );
        client.startReplay({ showGroups: false });

        client.setReplayShowGroups(true);
        expect(shownElementIds(container)).toEqual(
            [...FIRST_SENTENCE, "group_billing"].sort(),
        );

        client.setReplayShowGroups(false);
        expect(shownElementIds(container)).toEqual(FIRST_SENTENCE);
    });

    it("leaves the undo history as it was", async () => {
        const { client, services } = await diagramShowingTheStory();
        const commandStack = services.get<CommandStack>("commandStack");

        client.startReplay();
        client.nextReplayStep();
        client.stopReplay();

        expect(commandStack.canUndo()).toBe(false);
        expect(commandStack.canRedo()).toBe(false);
    });

    // diagram-js draws the members of a group next to the group's graphics,
    // not inside them, so hiding the group must not hide its members.
    it("shows the told members of a group that the replay hides", async () => {
        const { client, container } = await diagramShowingTheStory(
            twoSentenceStoryWithAGroupAroundTheFirstSentence(),
        );

        client.startReplay({ showGroups: false });

        expect(shownElementIds(container)).toEqual(FIRST_SENTENCE);
    });

    it("keeps an untold element hidden when diagram-js redraws it", async () => {
        const { client, container, services } = await diagramShowingTheStory();
        client.startReplay();
        const receipt = services
            .get<ElementRegistry>("elementRegistry")
            .get("work_receipt");

        services
            .get<EventBus>("eventBus")
            .fire("elements.changed", { elements: [receipt] });

        expect(shownElementIds(container)).toEqual(FIRST_SENTENCE);
    });

    it("leaves the untold elements in a visual export taken during a replay", async () => {
        const { client } = await diagramShowingTheStory();
        client.startReplay();

        const { svg } = await client.exportSVG();

        const exported = new DOMParser().parseFromString(svg, "image/svg+xml");
        const receipt = exported.querySelector(
            '[data-element-id="work_receipt"]',
        );
        expect(receipt).not.toBeNull();
        expect(receipt?.getAttribute("class")).not.toContain(
            "egon-replay-hidden",
        );
        expect(receipt?.getAttribute("style")).not.toMatch(/display:\s*none/);
    });
});
