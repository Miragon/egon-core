import EventBus from "diagram-js/lib/core/EventBus";
import { describe, expect, it } from "vitest";

import { listenOnPage } from "../pageListeners";

/**
 * Unit tier (ADR TST-2): a bare diagram-js event bus stands for the editor
 * session, and the jsdom document for the page. That the teardown of a real
 * client removes what the user had open left on the page,
 * `ClientTeardown.browser.spec.ts` pins against real diagram-js.
 */

interface ListenerNode {
    next?: ListenerNode;
}

/** diagram-js keeps the listeners of one event as a linked list. */
function destroyListeners(eventBus: EventBus): number {
    const listeners = (
        eventBus as unknown as { _listeners: Record<string, ListenerNode> }
    )._listeners;
    let count = 0;
    for (
        let node: ListenerNode | undefined = listeners["diagram.destroy"];
        node;
        node = node.next
    ) {
        count += 1;
    }
    return count;
}

function click(target: EventTarget = document.body): void {
    target.dispatchEvent(new MouseEvent("click", { bubbles: true }));
}

describe("listenOnPage", () => {
    it("hears the event on the page until it is released", () => {
        const eventBus = new EventBus();
        const heard: string[] = [];
        const release = listenOnPage(eventBus, document, "click", (event) =>
            heard.push(event.type),
        );

        click();
        release();
        click();

        expect(heard).toEqual(["click"]);
    });

    it("stops hearing it once the editor session is destroyed, released or not", () => {
        const eventBus = new EventBus();
        const heard: string[] = [];
        listenOnPage(eventBus, window, "click", (event) =>
            heard.push(event.type),
        );

        click();
        eventBus.fire("diagram.destroy");
        click();

        expect(heard).toEqual(["click"]);
    });

    it("leaves nothing on the session's bus once released", () => {
        const eventBus = new EventBus();
        const before = destroyListeners(eventBus);
        const release = listenOnPage(eventBus, document, "click", () => {});
        expect(destroyListeners(eventBus)).toBe(before + 1);

        release();

        expect(destroyListeners(eventBus)).toBe(before);
    });

    it("may be released again after the session is destroyed", () => {
        const eventBus = new EventBus();
        const release = listenOnPage(eventBus, document, "click", () => {});
        eventBus.fire("diagram.destroy");

        expect(() => release()).not.toThrow();
        expect(() => release()).not.toThrow();
    });

    it("hears in the capture phase when asked to, before the target", () => {
        const eventBus = new EventBus();
        const order: string[] = [];
        const target = document.createElement("button");
        document.body.appendChild(target);
        target.addEventListener("click", () => order.push("target"));
        const release = listenOnPage(
            eventBus,
            document,
            "click",
            () => order.push("page"),
            { capture: true },
        );

        click(target);
        release();
        target.remove();

        expect(order).toEqual(["page", "target"]);
    });
});
