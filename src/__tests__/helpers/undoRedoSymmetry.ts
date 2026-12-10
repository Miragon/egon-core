import { expect } from "vitest";
import type CommandStack from "diagram-js/lib/command/CommandStack";

import type { DomainStoryDocument } from "../../story/domain/DomainStoryDocument";
import type { TestDiagram } from "./createTestDiagram";

/** What one user action left in the exported story document. */
export interface UndoRedoSnapshots {
    readonly before: DomainStoryDocument;
    readonly afterAction: DomainStoryDocument;
}

/**
 * Asserts that one user action is one undo step whose effect on the exported
 * story document undo and redo replay exactly: do, undo, redo, undo. The
 * story document after each undo equals the one before the action, and after
 * redo it equals the one after the action.
 *
 * A write to the model that happens outside the command survives its undo
 * or is missing after its redo, and the export, which reads the element
 * records rather than the shapes, is where a host would notice. An action
 * that leaves the export unchanged fails here too: it proves nothing about
 * undo.
 *
 * Browser tier only, like the harness it runs on.
 */
export async function expectUndoRedoSymmetry(
    diagram: Pick<TestDiagram, "client" | "services">,
    userAction: () => unknown,
): Promise<UndoRedoSnapshots> {
    const story = (): DomainStoryDocument => diagram.client.export();
    // Resolved after the action, so an action that swaps the editor session
    // is undone in the session the client shows.
    const commandStack = (): CommandStack =>
        diagram.services.get<CommandStack>("commandStack");

    const before = story();
    await userAction();
    const afterAction = story();
    expect(
        afterAction,
        "the user action left the exported story unchanged",
    ).not.toEqual(before);

    commandStack().undo();
    expect(story(), "after the first undo").toEqual(before);

    commandStack().redo();
    expect(story(), "after redo").toEqual(afterAction);

    commandStack().undo();
    expect(story(), "after the second undo").toEqual(before);

    return { before, afterAction };
}
