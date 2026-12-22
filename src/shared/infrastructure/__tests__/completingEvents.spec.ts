import CommandStack from "diagram-js/lib/command/CommandStack";
import EventBus from "diagram-js/lib/core/EventBus";
import type { Injector } from "didi";
import { describe, expect, it } from "vitest";

import { installCompletingEvents } from "../completingEvents";

/**
 * Unit tier (ADR TST-2): the real diagram-js event bus and command stack,
 * no canvas. The first cases pin the diagram-js internals the installer
 * relies on, so an update of diagram-js that changes them fails here. Raw
 * `eventBus.on` probes stand for listeners of an extension module, which
 * the core's `listen()` does not reach.
 */

interface StoppableEvent {
    type?: string;
    cancelBubble?: boolean;
    defaultPrevented?: boolean;
    stopPropagation(): void;
    preventDefault(): void;
}

type Stop = (event: StoppableEvent) => unknown;

const STOPS: [string, Stop][] = [
    ["returns a value", () => ({ stopped: true })],
    [
        "calls stopPropagation",
        (event) => {
            event.stopPropagation();
        },
    ],
    [
        "calls preventDefault",
        (event) => {
            event.preventDefault();
        },
    ],
    ["returns false", () => false],
];

function installed(): { eventBus: EventBus; reported: string[] } {
    const eventBus = new EventBus();
    const reported: string[] = [];
    installCompletingEvents(eventBus, (eventName) => {
        reported.push(eventName);
    });
    return { eventBus, reported };
}

/** The order of `Dragging`'s own `fire`, which a cleanup listener cannot reorder. */
function fireLikeDragging(
    eventBus: EventBus,
    prefix: string,
    type: string,
): unknown {
    const event = eventBus.createEvent({ isTouch: false });
    if (eventBus.fire(`drag.${type}`, event) === false) {
        return false;
    }
    return eventBus.fire(`${prefix}.${type}`, event);
}

describe("the diagram-js event bus the installer relies on", () => {
    it("fire passes an event it is given through and restores its type", () => {
        const eventBus = new EventBus();
        const event = eventBus.createEvent({ type: "element.changed" });
        const heard: unknown[] = [];
        eventBus.on("shape.changed", (inner: StoppableEvent) => {
            heard.push(inner, inner.type);
        });

        eventBus.fire("shape.changed", event);

        expect(heard).toEqual([event, "shape.changed"]);
        expect((event as StoppableEvent).type).toBe("element.changed");
    });

    it("a stop during a nested fire persists on the outer event without the installer", () => {
        const eventBus = new EventBus();
        const ran: string[] = [];
        eventBus.on("element.changed", (event: StoppableEvent) => {
            eventBus.fire("shape.changed", event);
        });
        eventBus.on("shape.changed", 2000, () => ({ stopped: true }));
        eventBus.on("element.changed", 500, () => {
            ran.push("element.changed 500");
        });

        eventBus.fire("element.changed", { element: {} });

        expect(ran).toEqual([]);
    });

    it("a prevented drag.cleanup skips the prefixed cleanup without the installer", () => {
        const eventBus = new EventBus();
        const ran: string[] = [];
        eventBus.on("drag.cleanup", 3000, (event: StoppableEvent) => {
            event.preventDefault();
        });
        eventBus.on("hand.move.cleanup", () => {
            ran.push("hand.move.cleanup");
        });

        fireLikeDragging(eventBus, "hand.move", "cleanup");

        expect(ran).toEqual([]);
    });
});

describe("installCompletingEvents", () => {
    it("a stop during a nested fire of a completing event does not reach the outer event", () => {
        const { eventBus } = installed();
        const ran: string[] = [];
        eventBus.on("element.changed", (event: StoppableEvent) => {
            eventBus.fire("shape.changed", event);
        });
        eventBus.on("shape.changed", 2000, () => ({ stopped: true }));
        eventBus.on("shape.changed", () => {
            ran.push("shape.changed 1000");
        });
        eventBus.on("element.changed", 500, () => {
            ran.push("element.changed 500");
        });

        eventBus.fire("element.changed", { element: {} });

        expect(ran).toEqual(["shape.changed 1000", "element.changed 500"]);
    });

    it.each(STOPS)(
        "a completing event reaches every listener after one that %s",
        (_, stop) => {
            const { eventBus } = installed();
            const ran: string[] = [];
            eventBus.on("diagram.destroy", 2000, stop);
            eventBus.on("diagram.destroy", () => {
                ran.push("1000");
            });
            eventBus.on("diagram.destroy", 1, () => {
                ran.push("1");
            });

            eventBus.fire("diagram.destroy");

            expect(ran).toEqual(["1000", "1"]);
        },
    );

    it.each(STOPS)(
        "fire returns undefined for a completing event whose listener %s",
        (_, stop) => {
            const { eventBus } = installed();
            eventBus.on("commandStack.changed", stop);

            expect(eventBus.fire("commandStack.changed")).toBeUndefined();
        },
    );

    it("a completing event reads as neither stopped nor prevented to its listeners", () => {
        const { eventBus } = installed();
        const seen: unknown[] = [];
        eventBus.on("selection.changed", 2000, (event: StoppableEvent) => {
            event.stopPropagation();
            event.preventDefault();
        });
        eventBus.on("selection.changed", (event: StoppableEvent) => {
            seen.push(event.cancelBubble, event.defaultPrevented);
        });

        eventBus.fire("selection.changed", {});

        expect(seen).toEqual([false, false]);
    });

    it("a Dragging-style chain fires the prefixed cleanup after a prevented drag.cleanup", () => {
        const { eventBus } = installed();
        const ran: string[] = [];
        eventBus.on("drag.cleanup", 3000, (event: StoppableEvent) => {
            event.preventDefault();
        });
        eventBus.on("hand.move.cleanup", () => {
            ran.push("hand.move.cleanup");
        });

        fireLikeDragging(eventBus, "hand.move", "cleanup");

        expect(ran).toEqual(["hand.move.cleanup"]);
    });

    it("a Dragging-style chain fires the prefixed cleanup after a last drag.cleanup listener that returns false", () => {
        const { eventBus } = installed();
        const ran: string[] = [];
        eventBus.on("drag.cleanup", () => false);
        eventBus.on("bendpoint.move.cleanup", () => {
            ran.push("bendpoint.move.cleanup");
        });

        fireLikeDragging(eventBus, "bendpoint.move", "cleanup");

        expect(ran).toEqual(["bendpoint.move.cleanup"]);
    });

    it("a CommandStack-style loop reaches the generic hook after a stopped per-command hook", () => {
        const { eventBus } = installed();
        const ran: string[] = [];
        const commandStack = new CommandStack(eventBus, {} as Injector);
        commandStack.register("story.edit", {
            execute: () => [],
            revert: () => [],
        });
        eventBus.on("commandStack.story.edit.postExecute", 3000, () => ({
            stopped: true,
        }));
        eventBus.on("commandStack.postExecute", () => {
            ran.push("commandStack.postExecute");
        });

        commandStack.execute("story.edit", {});

        expect(ran).toEqual(["commandStack.postExecute"]);
    });

    it("a stoppable event keeps its semantics", () => {
        const { eventBus, reported } = installed();
        const ran: string[] = [];
        const event = eventBus.createEvent({}) as StoppableEvent;
        eventBus.on("drag.move", 2000, () => false);
        eventBus.on("drag.move", () => {
            ran.push("1000");
        });

        const result = eventBus.fire("drag.move", event);

        expect(result).toBe(false);
        expect(ran).toEqual([]);
        expect(event.cancelBubble).toBe(true);
        expect(event.defaultPrevented).toBe(true);
        expect(reported).toEqual([]);
    });

    it("a stoppable event returns the value of its last listener", () => {
        const { eventBus } = installed();
        eventBus.on("element.mousedown", () => "handled");

        expect(eventBus.fire("element.mousedown", {})).toBe("handled");
    });

    it("a stoppable event keeps a stop it was created with", () => {
        const { eventBus } = installed();
        const ran: string[] = [];
        eventBus.on("drag.move", () => {
            ran.push("1000");
        });

        const result = eventBus.fire(
            "drag.move",
            eventBus.createEvent({
                cancelBubble: true,
                defaultPrevented: true,
            }),
        );

        expect(ran).toEqual([]);
        expect(result).toBe(false);
    });

    it("a canExecute verdict still stops the command", () => {
        const { eventBus, reported } = installed();
        const commandStack = new CommandStack(eventBus, {} as Injector);
        commandStack.register("story.edit", {
            execute: () => [],
            revert: () => [],
        });
        eventBus.on("commandStack.story.edit.canExecute", () => false);

        expect(commandStack.canExecute("story.edit", {})).toBe(false);
        expect(reported).toEqual([]);
    });

    it("fire({ type }) is classified by its type", () => {
        const { eventBus, reported } = installed();
        const ran: string[] = [];
        eventBus.on("dst.import.committed", 2000, () => ({ stopped: true }));
        eventBus.on("dst.import.committed", () => {
            ran.push("1000");
        });
        eventBus.on("drag.move", () => false);

        const completing = eventBus.fire({ type: "dst.import.committed" });
        const stoppable = eventBus.fire({ type: "drag.move" });

        expect(ran).toEqual(["1000"]);
        expect(completing).toBeUndefined();
        expect(stoppable).toBe(false);
        expect(reported).toEqual(["dst.import.committed"]);
    });

    it("reports the stopped event by name", () => {
        const { eventBus, reported } = installed();
        eventBus.on("diagram.destroy", () => ({ stopped: true }));

        eventBus.fire("diagram.destroy");

        expect(reported).toEqual(["diagram.destroy"]);
    });

    it("reports once per event name", () => {
        const { eventBus, reported } = installed();
        eventBus.on("commandStack.changed", () => false);
        eventBus.on("canvas.resized", () => ({ stopped: true }));

        eventBus.fire("commandStack.changed");
        eventBus.fire("commandStack.changed");
        eventBus.fire("canvas.resized");

        expect(reported).toEqual(["commandStack.changed", "canvas.resized"]);
    });

    it("a throwing report is swallowed", () => {
        const eventBus = new EventBus();
        const ran: string[] = [];
        installCompletingEvents(eventBus, () => {
            throw new Error("the host's reporter failed");
        });
        eventBus.on("diagram.clear", 2000, () => ({ stopped: true }));
        eventBus.on("diagram.clear", () => {
            ran.push("1000");
        });

        expect(() => eventBus.fire("diagram.clear")).not.toThrow();
        expect(ran).toEqual(["1000"]);
    });

    it("leaves every other event bus as diagram-js made it", () => {
        installed();
        const other = new EventBus();
        const ran: string[] = [];
        other.on("diagram.clear", 2000, () => ({ stopped: true }));
        other.on("diagram.clear", () => {
            ran.push("1000");
        });

        expect(other.fire("diagram.clear")).toEqual({ stopped: true });
        expect(ran).toEqual([]);
    });
});
