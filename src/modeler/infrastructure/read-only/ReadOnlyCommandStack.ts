import type { Injector } from "didi";
import CommandStack from "diagram-js/lib/command/CommandStack";
import type EventBus from "diagram-js/lib/core/EventBus";

import { allowsWhileReadOnly } from "../../domain/model/ReadOnlyPolicy";
import { isCommandRunning } from "../command-stack/runningCommand";
import type { EditorReadOnly } from "./EditorReadOnly";

/**
 * The command stack of every editor session. A read-only story refuses here
 * what no other place refuses: every change to an element is a command, an
 * undo or a redo, whoever asks for it (ADR EDT-11). The history stays, so
 * the user can undo after the unlock what they did before the lock.
 */
export class ReadOnlyCommandStack extends CommandStack {
    static override $inject: string[] = [
        "eventBus",
        "injector",
        "editorReadOnly",
    ];

    private runningSteps = 0;

    constructor(
        eventBus: EventBus,
        injector: Injector,
        private readonly readOnly: EditorReadOnly,
    ) {
        super(eventBus, injector as never);
    }

    /** `false`, as a rule says no: diagram-js reads no verdict as a yes. */
    override canExecute(command: string, context: unknown): boolean {
        if (
            this.readOnly.current &&
            !allowsWhileReadOnly("modelingRule", command)
        ) {
            return false;
        }
        return super.canExecute(command, context);
    }

    /**
     * Throws, so a module that changes a read-only story learns of it. A
     * command that was running when the lock was set completes with the
     * commands it consists of: half a change would be a broken story.
     */
    override execute(command: string, context: unknown): void {
        if (this.readOnly.current && !this.isInsideACommand()) {
            throw new Error(
                `The domain story is read-only: ${command} changes nothing`,
            );
        }
        this.runningSteps += 1;
        try {
            super.execute(command, context);
        } finally {
            this.runningSteps -= 1;
        }
    }

    override canUndo(): boolean {
        return !this.readOnly.current && super.canUndo();
    }

    override canRedo(): boolean {
        return !this.readOnly.current && super.canRedo();
    }

    /** Does nothing without anything to undo, and so on a read-only story. */
    override undo(): void {
        if (!this.readOnly.current) super.undo();
    }

    override redo(): void {
        if (!this.readOnly.current) super.redo();
    }

    /**
     * Counted here as well, because diagram-js keeps a command that threw as
     * running; its own state says when `commandStack.changed` is reached,
     * after which nothing belongs to the command any more.
     */
    private isInsideACommand(): boolean {
        return this.runningSteps > 0 && isCommandRunning(this);
    }
}
