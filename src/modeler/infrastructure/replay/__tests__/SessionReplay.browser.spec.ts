import { afterEach, describe, expect, it, vi } from "vitest";

import { aStory } from "../../../../__tests__/builders/aStory";
import {
    createTestDiagram,
    type TestDiagram,
} from "../../../../__tests__/helpers/createTestDiagram";
import {
    TEST_ICON_NAMES,
    TEST_ICON_SET,
} from "../../../../__tests__/helpers/testIconSet";
import type { DomainStoryDocument } from "../../../../story/domain/DomainStoryDocument";

function replayableStory(): DomainStoryDocument {
    return aStory()
        .actor("actor_alice", {
            icon: TEST_ICON_NAMES.person,
            label: "Alice",
        })
        .workObject("work_invoice", {
            icon: TEST_ICON_NAMES.document,
            label: "Invoice",
            at: { x: 250, y: 0 },
        })
        .activity("actor_alice", "work_invoice", {
            id: "activity_writes",
            label: "writes",
            number: 1,
        })
        .toDocument(TEST_ICON_SET);
}

function twoStepStory(): DomainStoryDocument {
    return aStory()
        .actor("actor_alice", { icon: TEST_ICON_NAMES.person, label: "Alice" })
        .workObject("work_invoice", {
            icon: TEST_ICON_NAMES.document,
            label: "Invoice",
        })
        .actor("actor_bob", { icon: TEST_ICON_NAMES.person, label: "Bob" })
        .activity("actor_alice", "work_invoice", { label: "writes", number: 1 })
        .activity("actor_bob", "work_invoice", { label: "reads", number: 2 })
        .toDocument(TEST_ICON_SET);
}

/**
 * An import stops a running replay and keeps its group setting, in the live
 * session it draws the story into again (ADR ARC-8, ADR EDT-4). Browser
 * tier: every case imports a story (ADR TST-2).
 */
describe("SessionReplay across an import", () => {
    let diagram: TestDiagram | undefined;

    afterEach(() => {
        diagram?.cleanup();
        diagram = undefined;
    });

    async function diagramShowingAStory(): Promise<TestDiagram> {
        diagram = await createTestDiagram();
        diagram.client.import(replayableStory());
        return diagram;
    }

    it("keeps the group setting", async () => {
        const { client } = await diagramShowingAStory();
        client.setReplayShowGroups(true);

        client.import(replayableStory());

        expect(client.getReplayState().showGroups).toBe(true);
    });

    it("stops a running replay and tells the host once that it stopped", async () => {
        const { client, events } = await diagramShowingAStory();
        client.startReplay();
        await events.flush();
        const replayChanged = vi.fn();
        client.on("replay.changed", replayChanged);

        client.import(replayableStory());
        await events.flush();

        expect(client.getReplayState().active).toBe(false);
        expect(replayChanged).toHaveBeenCalledOnce();
        expect(replayChanged).toHaveBeenCalledWith(
            expect.objectContaining({ active: false }),
        );
    });

    it("leaves no element of the imported story hidden or marked as the current step", async () => {
        diagram = await createTestDiagram();
        const { client, container } = diagram;
        client.import(twoStepStory());
        client.startReplay();
        expect(
            container.querySelectorAll(".egon-replay-hidden").length,
        ).toBeGreaterThan(0);

        client.import(twoStepStory());

        expect(
            container.querySelectorAll(
                ".egon-replay-hidden, .egon-replay-current",
            ),
        ).toHaveLength(0);
    });

    it("tells the host nothing when no replay was running", async () => {
        const { client, events } = await diagramShowingAStory();

        await events.none("replay.changed", () =>
            client.import(replayableStory()),
        );
    });
});
