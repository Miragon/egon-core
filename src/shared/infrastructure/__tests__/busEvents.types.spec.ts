import type EventBus from "diagram-js/lib/core/EventBus";
import { describe, expectTypeOf, it } from "vitest";

import type {
    BusEventName,
    CompletingEventName,
    StoppableEventName,
} from "../busEvents";
import {
    askBusEvent,
    fireBusEvent,
    listen,
    listenOnce,
} from "../eventBusListeners";

// The checks run in `yarn typecheck`; at runtime expectTypeOf is a no-op.
// `element.hover` is a real diagram-js event the core neither listens to
// nor fires, so the catalogue does not classify it (ADR ARC-10).
const eventBus = {} as EventBus;
const listener = (): void => {};

describe("the bus event names", () => {
    it("listen refuses an unclassified name", () => {
        expectTypeOf(listen).toBeCallableWith(
            eventBus,
            "diagram.clear",
            listener,
        );
        expectTypeOf(listen).toBeCallableWith(
            eventBus,
            // @ts-expect-error the catalogue classifies no such name
            "element.click",
            listener,
        );
        expectTypeOf(listenOnce).toBeCallableWith(
            eventBus,
            // @ts-expect-error the catalogue classifies no such name
            "element.click",
            listener,
        );
    });

    it("listen refuses an unclassified name inside an array", () => {
        expectTypeOf(listen).toBeCallableWith(
            eventBus,
            ["shape.remove", "connection.remove"],
            listener,
        );
        expectTypeOf(listen).toBeCallableWith(
            eventBus,
            // @ts-expect-error the catalogue classifies no such name
            ["shape.remove", "element.click"],
            listener,
        );
    });

    it("fireBusEvent refuses an unclassified name", () => {
        expectTypeOf(fireBusEvent).toBeCallableWith(
            eventBus,
            "element.changed",
            { element: {} },
        );
        // @ts-expect-error the catalogue classifies no such name
        expectTypeOf(fireBusEvent).toBeCallableWith(eventBus, "element.click");
    });

    it("askBusEvent refuses a completing name, whose answers the bus ignores", () => {
        expectTypeOf(askBusEvent).toBeCallableWith(
            eventBus,
            "activityPopup.open.allowed",
            { element: {} },
        );
        expectTypeOf(askBusEvent).toBeCallableWith(
            eventBus,
            // @ts-expect-error a completing event asks nothing
            "elements.changed",
            {},
        );
    });

    it("a per-command canExecute is stoppable", () => {
        expectTypeOf<"commandStack.canExecute">().toExtend<StoppableEventName>();
        expectTypeOf<"commandStack.canExecute">().not.toExtend<CompletingEventName>();
        expectTypeOf<"commandStack.shape.create.canExecute">().toExtend<StoppableEventName>();
        expectTypeOf<"commandStack.shape.create.canExecute">().not.toExtend<CompletingEventName>();
    });

    it("every other command hook is completing, generic and per command", () => {
        expectTypeOf<"commandStack.postExecuted">().toExtend<CompletingEventName>();
        expectTypeOf<"commandStack.connection.create.executed">().toExtend<CompletingEventName>();
        expectTypeOf<"commandStack.shape.create.postExecuted">().not.toExtend<StoppableEventName>();
    });

    it("every core signal is completing", () => {
        expectTypeOf<"dst.anything.new">().toExtend<CompletingEventName>();
    });

    it("a stoppable name the core listens to is not completing", () => {
        expectTypeOf<"create.end">().toExtend<StoppableEventName>();
        expectTypeOf<"create.end">().not.toExtend<CompletingEventName>();
        expectTypeOf<"error">().toExtend<BusEventName>();
        expectTypeOf<"error">().not.toExtend<CompletingEventName>();
    });
});
