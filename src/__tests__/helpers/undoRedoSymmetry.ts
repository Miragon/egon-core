import { expect } from "vitest";
import type CommandStack from "diagram-js/lib/command/CommandStack";
import type EventBus from "diagram-js/lib/core/EventBus";

import type { DomainStoryDocument } from "../../story/domain/DomainStoryDocument";
import type { TestDiagram } from "./createTestDiagram";

/** What one user action left in the exported story document. */
export interface UndoRedoSnapshots {
    readonly before: DomainStoryDocument;
    readonly afterAction: DomainStoryDocument;
}

/**
 * Ahead of every other listener, so a write made by another
 * `commandStack.changed` listener counts as a write after the change event.
 */
const FIRST = 100_000;

/**
 * Asserts that one user action happens inside its commands and is one undo
 * step whose effect on the exported story document undo and redo replay
 * exactly: do, undo, redo, undo. The story document after each undo equals
 * the one before the action, after redo it equals the one after the action,
 * and the one after the action equals what the story document was when
 * the command stack last reported the change.
 *
 * Undo and redo catch a write outside the command to an element the story
 * had before: it survives the undo, or it is missing after the redo. They
 * cannot see a write after the command to an element the command itself
 * created, such as a pasted element or the replacement of a change of type,
 * because undo takes that element away and redo puts back the same object,
 * write included. Such a write misses the change event that hosts export
 * on, which is what the last check catches. An action that leaves the
 * export unchanged fails too: it proves nothing about undo.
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
    const atChange = await storyAtLastChange(diagram, story, userAction);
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

    expect(atChange, "the user action ran no command").toBeDefined();
    expect(
        afterAction,
        "a write after the command stack reported the change",
    ).toEqual(atChange);

    return { before, afterAction };
}

/**
 * Runs the user action and returns the story document as it was when the
 * command stack last reported a change during it.
 */
async function storyAtLastChange(
    diagram: Pick<TestDiagram, "services">,
    story: () => DomainStoryDocument,
    userAction: () => unknown,
): Promise<DomainStoryDocument | undefined> {
    const eventBus = diagram.services.get<EventBus>("eventBus");
    let atChange: DomainStoryDocument | undefined;
    const takeStory = (): void => {
        atChange = story();
    };
    eventBus.on("commandStack.changed", FIRST, takeStory);
    try {
        await userAction();
    } finally {
        eventBus.off("commandStack.changed", takeStory);
    }
    return atChange;
}
