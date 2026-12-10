import { afterEach, describe, expect, it } from "vitest";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type { Element } from "diagram-js/lib/model/Types";

import type { DomainStoryModeling } from "../../../modeler/infrastructure/modeling/DomainStoryModeling";
import type { DomainStoryDocument } from "../../../story/domain/DomainStoryDocument";
import { aStory } from "../../builders/aStory";
import { createTestDiagram, type TestDiagram } from "../createTestDiagram";
import { TEST_ICON_NAMES, TEST_ICON_SET } from "../testIconSet";
import { expectUndoRedoSymmetry } from "../undoRedoSymmetry";

/**
 * The symmetry helper passes a user action that lives inside one command and
 * catches the ways a user action can escape its undo. Browser tier
 * (ADR TST-2): each case imports a story and labels it through diagram-js
 * commands.
 */
describe("expectUndoRedoSymmetry", () => {
    let diagram: TestDiagram | undefined;

    afterEach(() => {
        diagram?.cleanup();
        diagram = undefined;
    });

    async function showAlice(): Promise<{
        current: TestDiagram;
        alice: Element;
        modeling: DomainStoryModeling;
    }> {
        diagram = await createTestDiagram();
        diagram.client.import(
            aStory()
                .actor("alice", {
                    icon: TEST_ICON_NAMES.person,
                    label: "Alice",
                })
                .toDocument(TEST_ICON_SET),
        );
        return {
            current: diagram,
            alice: diagram.services
                .get<ElementRegistry>("elementRegistry")
                .get("alice") as Element,
            modeling: diagram.services.get<DomainStoryModeling>("modeling"),
        };
    }

    function aliceRecord(document: DomainStoryDocument) {
        return (
            document.domainStory.businessObjects as readonly Record<
                string,
                unknown
            >[]
        ).find((record) => record["id"] === "alice");
    }

    it("passes a label change made by one command and hands back both stories", async () => {
        const { current, alice, modeling } = await showAlice();

        const { before, afterAction } = await expectUndoRedoSymmetry(
            current,
            () => modeling.updateLabel(alice, "Alice Smith"),
        );

        expect(aliceRecord(before)).toMatchObject({ name: "Alice" });
        expect(aliceRecord(afterAction)).toMatchObject({
            name: "Alice Smith",
        });
    });

    it("waits for a user action that settles later", async () => {
        const { current, alice, modeling } = await showAlice();

        await expectUndoRedoSymmetry(current, async () => {
            await Promise.resolve();
            modeling.updateLabel(alice, "Alice Smith");
        });
    });

    it("fails a user action that changes nothing in the story", async () => {
        const { current } = await showAlice();

        await expect(
            expectUndoRedoSymmetry(current, () => undefined),
        ).rejects.toThrow("the user action left the exported story unchanged");
    });

    it("fails a write to the element record outside any command", async () => {
        const { current, alice } = await showAlice();

        await expect(
            expectUndoRedoSymmetry(current, () => {
                alice.businessObject.name = "Alice Smith";
            }),
        ).rejects.toThrow("after the first undo");
    });

    it("fails a command followed by a write outside it", async () => {
        const { current, alice, modeling } = await showAlice();

        await expect(
            expectUndoRedoSymmetry(current, () => {
                modeling.updateLabel(alice, "Alice Smith");
                alice.businessObject.pickedColor = "#ff0000";
            }),
        ).rejects.toThrow("after the first undo");
    });

    // Undo happens to restore the field, as the command wrote it too; redo
    // replays only the command, so the later write is lost.
    it("fails a write after the command to a field the command also writes", async () => {
        const { current, alice, modeling } = await showAlice();

        await expect(
            expectUndoRedoSymmetry(current, () => {
                modeling.updateLabel(alice, "Alice Smith");
                alice.businessObject.name = "Alice Jones";
            }),
        ).rejects.toThrow("after redo");
    });

    it("fails a user action that takes two undo steps", async () => {
        const { current, alice, modeling } = await showAlice();

        await expect(
            expectUndoRedoSymmetry(current, () => {
                modeling.updateLabel(alice, "Alice Smith");
                modeling.updateLabel(alice, "Alice Jones");
            }),
        ).rejects.toThrow("after the first undo");
    });
});
