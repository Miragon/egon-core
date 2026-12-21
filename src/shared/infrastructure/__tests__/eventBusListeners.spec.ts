import CommandStack from "diagram-js/lib/command/CommandStack";
import EventBus from "diagram-js/lib/core/EventBus";
import type { Injector } from "didi";
import { describe, expect, it } from "vitest";

import {
    QuietCommandInterceptor,
    listen,
    listenOnce,
} from "../eventBusListeners";

/**
 * Unit tier (ADR TST-2): a bare diagram-js event bus and command stack, no
 * canvas. The raw `eventBus.on` probes stand for diagram-js's own listeners,
 * such as `Canvas._clear`, which the module must never skip.
 */
describe("listen", () => {
    it("lets every later listener run after one that returns a value", () => {
        const eventBus = new EventBus();
        const ran: string[] = [];
        listen(eventBus, "diagram.clear", () => ({ old: "clipboard" }));
        eventBus.on("diagram.clear", 500, () => {
            ran.push("500");
        });
        eventBus.on("diagram.clear", () => {
            ran.push("later 1000");
        });

        eventBus.fire("diagram.clear");

        expect(ran).toEqual(["later 1000", "500"]);
    });

    it("does not cancel an event for a listener that returns false", () => {
        const eventBus = new EventBus();
        const event = eventBus.createEvent({});
        listen(eventBus, "element.click", () => false);

        const result = eventBus.fire("element.click", event);

        expect(result).toBeUndefined();
        expect(event.defaultPrevented).toBeFalsy();
    });

    it("stops an event only when the listener calls stopPropagation", () => {
        const eventBus = new EventBus();
        const ran: string[] = [];
        listen(
            eventBus,
            "diagram.clear",
            (event: { stopPropagation(): void }) => event.stopPropagation(),
        );
        eventBus.on("diagram.clear", 500, () => {
            ran.push("500");
        });

        eventBus.fire("diagram.clear");

        expect(ran).toEqual([]);
    });

    it("hands the listener the event", () => {
        const eventBus = new EventBus();
        const heard: unknown[] = [];
        listen(eventBus, "shape.added", (event: { id: string }) => {
            heard.push(event.id);
        });

        eventBus.fire("shape.added", { id: "alice" });

        expect(heard).toEqual(["alice"]);
    });

    it("listens to every name it is given", () => {
        const eventBus = new EventBus();
        const heard: string[] = [];
        listen(
            eventBus,
            ["shape.remove", "connection.remove"],
            (event: { type: string }) => {
                heard.push(event.type);
            },
        );

        eventBus.fire("shape.remove");
        eventBus.fire("connection.remove");

        expect(heard).toEqual(["shape.remove", "connection.remove"]);
    });

    it("runs at the priority it is given", () => {
        const eventBus = new EventBus();
        const ran: string[] = [];
        eventBus.on("diagram.clear", () => {
            ran.push("1000");
        });
        listen(
            eventBus,
            "diagram.clear",
            () => {
                ran.push("1500");
            },
            1500,
        );

        eventBus.fire("diagram.clear");

        expect(ran).toEqual(["1500", "1000"]);
    });

    it("runs at the default priority of diagram-js without one", () => {
        const eventBus = new EventBus();
        const ran: string[] = [];
        eventBus.on("diagram.clear", 1001, () => {
            ran.push("1001");
        });
        listen(eventBus, "diagram.clear", () => {
            ran.push("listened");
        });
        eventBus.on("diagram.clear", 999, () => {
            ran.push("999");
        });

        eventBus.fire("diagram.clear");

        expect(ran).toEqual(["1001", "listened", "999"]);
    });

    it("hears nothing more once unsubscribed, on any of its names", () => {
        const eventBus = new EventBus();
        const heard: string[] = [];
        const unsubscribe = listen(eventBus, ["a", "b"], () => {
            heard.push("heard");
        });

        unsubscribe();
        eventBus.fire("a");
        eventBus.fire("b");

        expect(heard).toEqual([]);
    });

    it("unsubscribes only its own registration of the same listener", () => {
        const eventBus = new EventBus();
        const heard: string[] = [];
        const listener = (): void => {
            heard.push("heard");
        };
        const unsubscribe = listen(eventBus, "a", listener);
        listen(eventBus, "a", listener);

        unsubscribe();
        eventBus.fire("a");

        expect(heard).toEqual(["heard"]);
    });
});

describe("listenOnce", () => {
    it("runs the listener for the first event only", () => {
        const eventBus = new EventBus();
        const heard: string[] = [];
        listenOnce(eventBus, ["a", "b"], (event: { type: string }) => {
            heard.push(event.type);
        });

        eventBus.fire("b");
        eventBus.fire("a");
        eventBus.fire("b");

        expect(heard).toEqual(["b"]);
    });

    it("lets every later listener run after one that returns a value", () => {
        const eventBus = new EventBus();
        const ran: string[] = [];
        listenOnce(eventBus, "a", () => "a value");
        eventBus.on("a", 500, () => {
            ran.push("500");
        });

        eventBus.fire("a");

        expect(ran).toEqual(["500"]);
    });

    it("runs at the priority it is given", () => {
        const eventBus = new EventBus();
        const ran: string[] = [];
        eventBus.on("a", () => {
            ran.push("1000");
        });
        listenOnce(
            eventBus,
            "a",
            () => {
                ran.push("1500");
            },
            1500,
        );

        eventBus.fire("a");

        expect(ran).toEqual(["1500", "1000"]);
    });

    it("never runs when unsubscribed before its event", () => {
        const eventBus = new EventBus();
        const heard: string[] = [];
        const unsubscribe = listenOnce(eventBus, "a", () => {
            heard.push("heard");
        });

        unsubscribe();
        eventBus.fire("a");

        expect(heard).toEqual([]);
    });
});

class Recorder extends QuietCommandInterceptor {
    readonly ran: string[] = [];
}

function commandStackWith(eventBus: EventBus): CommandStack {
    const commandStack = new CommandStack(eventBus, {} as Injector);
    commandStack.register("story.edit", {
        execute: () => [],
        revert: () => [],
    });
    return commandStack;
}

describe("QuietCommandInterceptor", () => {
    it("runs every hook of a command after one that returns a value", () => {
        const eventBus = new EventBus();
        const commandStack = commandStackWith(eventBus);
        const interceptor = new Recorder(eventBus);
        const ran: string[] = [];
        interceptor.executed(["story.edit"], () => {
            ran.push("first");
            return { changed: true };
        });
        interceptor.executed(["story.edit"], () => {
            ran.push("second");
        });
        eventBus.on("commandStack.executed", () => {
            ran.push("generic");
        });

        commandStack.execute("story.edit", {});

        expect(ran).toEqual(["first", "second", "generic"]);
    });

    it.each([
        ["preExecute"],
        ["preExecuted"],
        ["execute"],
        ["executed"],
        ["postExecute"],
        ["postExecuted"],
    ] as const)(
        "lets the generic %s hook run after one that returns false",
        (hook) => {
            const eventBus = new EventBus();
            const commandStack = commandStackWith(eventBus);
            const interceptor = new Recorder(eventBus);
            const ran: string[] = [];
            interceptor[hook](["story.edit"], () => false);
            eventBus.on(`commandStack.${hook}`, () => {
                ran.push("generic");
            });

            commandStack.execute("story.edit", {});

            expect(ran).toEqual(["generic"]);
        },
    );

    it.each([["revert"], ["reverted"]] as const)(
        "lets the generic %s hook run after one that returns a value",
        (hook) => {
            const eventBus = new EventBus();
            const commandStack = commandStackWith(eventBus);
            const interceptor = new Recorder(eventBus);
            const ran: string[] = [];
            interceptor[hook](["story.edit"], () => "a value");
            eventBus.on(`commandStack.${hook}`, () => {
                ran.push("generic");
            });

            commandStack.execute("story.edit", {});
            commandStack.undo();

            expect(ran).toEqual(["generic"]);
        },
    );

    it("hands an unwrapped hook the context, the command and the event", () => {
        const eventBus = new EventBus();
        const commandStack = commandStackWith(eventBus);
        const interceptor = new Recorder(eventBus);
        const heard: unknown[] = [];
        interceptor.executed(
            "story.edit",
            // diagram-js types a hook with the context alone.
            (...hookArgs: unknown[]) => {
                const [context, command, event] = hookArgs;
                heard.push(context, command, (event as { type: string }).type);
            },
            true,
        );

        commandStack.execute("story.edit", { label: "pays" });

        expect(heard).toEqual([
            { label: "pays" },
            "story.edit",
            "commandStack.story.edit.executed",
        ]);
    });

    it("keeps the receiver passed as that", () => {
        const eventBus = new EventBus();
        const commandStack = commandStackWith(eventBus);
        const interceptor = new Recorder(eventBus);
        interceptor.executed(
            "story.edit",
            function (this: Recorder) {
                this.ran.push("bound");
            },
            true,
            interceptor,
        );

        commandStack.execute("story.edit", {});

        expect(interceptor.ran).toEqual(["bound"]);
    });

    it("keeps the receiver of a hook that is not unwrapped", () => {
        const eventBus = new EventBus();
        const commandStack = commandStackWith(eventBus);
        const interceptor = new Recorder(eventBus);
        interceptor.on(
            "story.edit",
            "executed",
            function (this: Recorder) {
                this.ran.push("bound");
            },
            false,
            interceptor,
        );

        commandStack.execute("story.edit", {});

        expect(interceptor.ran).toEqual(["bound"]);
    });

    it("runs at the priority it is given", () => {
        const eventBus = new EventBus();
        const commandStack = commandStackWith(eventBus);
        const interceptor = new Recorder(eventBus);
        const ran: string[] = [];
        interceptor.executed("story.edit", () => {
            ran.push("1000");
        });
        interceptor.executed("story.edit", 1500, () => {
            ran.push("1500");
        });

        commandStack.execute("story.edit", {});

        expect(ran).toEqual(["1500", "1000"]);
    });

    it("hears every command through a hook without command names", () => {
        const eventBus = new EventBus();
        const commandStack = commandStackWith(eventBus);
        const interceptor = new Recorder(eventBus);
        const ran: string[] = [];
        interceptor.executed(() => {
            ran.push("any command");
            return "a value";
        });
        eventBus.on("commandStack.executed", 500, () => {
            ran.push("500");
        });

        commandStack.execute("story.edit", {});

        expect(ran).toEqual(["any command", "500"]);
    });

    it("leaves a canExecute verdict to diagram-js", () => {
        const eventBus = new EventBus();
        const commandStack = commandStackWith(eventBus);
        const interceptor = new Recorder(eventBus);
        interceptor.canExecute(["story.edit"], () => false);

        expect(commandStack.canExecute("story.edit", {})).toBe(false);
    });
});
