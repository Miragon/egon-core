import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CommandInterceptor from "diagram-js/lib/command/CommandInterceptor";
import type CommandStack from "diagram-js/lib/command/CommandStack";
import type EventBus from "diagram-js/lib/core/EventBus";
import type { Shape } from "diagram-js/lib/model/Types";
import type { ModuleDeclaration } from "didi";

import {
    createTestModeler,
    type TestModeler,
} from "../../../../__tests__/helpers/createTestModeler";
import { addActor } from "../../../../__tests__/helpers/storyBuilder";
import { isCommandRunning } from "../runningCommand";

/**
 * Whether a diagram-js command runs in a session, which decides that an
 * import is not applied in place (ADR ARC-8). Browser tier (ADR TST-2):
 * every case runs commands that draw shapes with `canvas.addShape` on a real
 * canvas.
 */

/** Above every listener of diagram-js and of this repository. */
const FIRST = 100_000;
/** Below every listener of diagram-js and of this repository. */
const LAST = -100_000;

let modeler: TestModeler;
let commandStack: CommandStack;
let alice: Shape;
let bob: Shape;

function moduleWith(
    name: string,
    interceptor: new (...dependencies: never[]) => CommandInterceptor,
): ModuleDeclaration {
    return { __init__: [name], [name]: ["type", interceptor] };
}

function start(additionalModules: ModuleDeclaration[] = []): void {
    modeler = createTestModeler({ additionalModules });
    commandStack = modeler.commandStack;
    alice = addActor(modeler, { point: { x: 200, y: 200 } });
    bob = addActor(modeler, { point: { x: 400, y: 200 } });
}

/**
 * Records what a listener of `event` sees, each time it is called. It
 * returns nothing: diagram-js stops an event at a listener that returns a
 * value.
 */
function seenAt(event: string, priority = 1000): boolean[] {
    const seen: boolean[] = [];
    modeler.eventBus.on(event, priority, () => {
        seen.push(isCommandRunning(commandStack));
    });
    return seen;
}

afterEach(() => modeler.cleanup());

describe("a command running in a session", () => {
    beforeEach(() => start());

    it("runs none at rest, also once a command, its undo and its redo ended", () => {
        expect(isCommandRunning(commandStack)).toBe(false);

        modeler.modeling.moveShape(alice, { x: 10, y: 0 });
        expect(isCommandRunning(commandStack)).toBe(false);
        commandStack.undo();
        expect(isCommandRunning(commandStack)).toBe(false);
        commandStack.redo();
        expect(isCommandRunning(commandStack)).toBe(false);
    });

    it("runs one for a listener at its start, inside its handler and at its end, at any priority", () => {
        const atStart = seenAt("commandStack.shape.delete.preExecute", FIRST);
        const inHandler = seenAt("shape.remove", FIRST);
        const atEnd = seenAt("commandStack.postExecuted", LAST);

        modeler.modeling.removeShape(bob);

        expect(atStart).toEqual([true]);
        expect(inHandler).toEqual([true]);
        expect(atEnd.length).toBeGreaterThan(0);
        expect(atEnd.every(Boolean)).toBe(true);
    });

    it("runs one for a listener of an undo and of a redo", () => {
        modeler.modeling.moveShape(alice, { x: 10, y: 0 });
        const inUndo = seenAt("commandStack.shape.move.revert", FIRST);
        const inRedo = seenAt("commandStack.shape.move.execute", FIRST);

        commandStack.undo();
        commandStack.redo();

        expect(inUndo).toEqual([true]);
        expect(inRedo).toEqual([true]);
    });

    it("runs none for a listener of commandStack.changed or elements.changed, which fire once the command ended", () => {
        const atChanged = seenAt("commandStack.changed", FIRST);
        const atElementsChanged = seenAt("elements.changed", FIRST);

        modeler.modeling.moveShape(alice, { x: 10, y: 0 });
        commandStack.undo();

        expect(atChanged).toEqual([false, false]);
        expect(atElementsChanged).toEqual([false, false]);
    });

    it("still runs one after a command that threw, whose execution diagram-js never ends", () => {
        commandStack.register("test.fail", {
            execute: () => {
                throw new Error("injected command failure");
            },
            revert: () => [],
        });

        expect(() => commandStack.execute("test.fail", {})).toThrow(
            "injected command failure",
        );

        expect(isCommandRunning(commandStack)).toBe(true);
    });

    it("counts a command stack whose execution it cannot read as running, so that the import keeps today's swap", () => {
        expect(isCommandRunning({} as CommandStack)).toBe(true);
    });
});

describe("a nested command", () => {
    class MovesBobAfterAlice extends CommandInterceptor {
        static override $inject = ["eventBus", "modeling"];
        readonly seen: boolean[] = [];

        constructor(eventBus: EventBus, modeling: TestModeler["modeling"]) {
            super(eventBus);
            this.postExecute("shape.move", (event) => {
                if (event.context.shape !== alice) return;
                this.seen.push(isCommandRunning(commandStack));
                modeling.moveShape(bob, { x: 10, y: 0 });
                this.seen.push(isCommandRunning(commandStack));
            });
        }
    }

    it("runs inside the outer one, and the outer one still runs once it ended", () => {
        start([moduleWith("movesBobAfterAlice", MovesBobAfterAlice)]);
        const inNested = seenAt("commandStack.shape.move.preExecute", FIRST);

        modeler.modeling.moveShape(alice, { x: 10, y: 0 });

        expect(inNested).toEqual([true, true]);
        expect(
            modeler.get<MovesBobAfterAlice>("movesBobAfterAlice").seen,
        ).toEqual([true, true]);
        expect(isCommandRunning(commandStack)).toBe(false);
    });
});

/**
 * Why the reader reads diagram-js's execution state, not the public
 * `commandStack.*` events: they do not bracket every listener inside a
 * command. The first case fails once diagram-js changes that, and the
 * reader can then follow the public events instead. The generic end event
 * is no reason: it reaches its listeners whatever a hook returns.
 */
describe("the public command events, which do not bracket a command", () => {
    it("reach a listener of the command's own start event before the generic one, at any priority", () => {
        start();
        const order: string[] = [];
        modeler.eventBus.on("commandStack.preExecute", FIRST, () => {
            order.push("generic");
        });
        modeler.eventBus.on("commandStack.shape.move.preExecute", LAST, () => {
            order.push("own");
        });

        modeler.modeling.moveShape(alice, { x: 10, y: 0 });

        expect(order).toEqual(["own", "generic"]);
    });

    it("reach the generic end event even when an interceptor of the command returns a value, whose stop is reported (ADR ARC-10)", () => {
        class ReturnsAValue extends CommandInterceptor {
            static override $inject = ["eventBus"];

            constructor(eventBus: EventBus) {
                super(eventBus);
                this.postExecuted("shape.move", () => true as never);
            }
        }
        const reported = vi.fn();
        vi.stubGlobal("reportError", reported);
        try {
            start([moduleWith("returnsAValue", ReturnsAValue)]);
            const atGenericEnd = seenAt("commandStack.postExecuted", FIRST);

            modeler.modeling.moveShape(alice, { x: 10, y: 0 });

            expect(atGenericEnd).toEqual([true]);
            expect(isCommandRunning(commandStack)).toBe(false);
            expect(reported).toHaveBeenCalledWith(
                expect.objectContaining({
                    message: expect.stringContaining(
                        "An extension module stopped commandStack.shape.move.postExecuted:",
                    ),
                }),
            );
        } finally {
            vi.unstubAllGlobals();
        }
    });
});
