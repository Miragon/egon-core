import EventBus from "diagram-js/lib/core/EventBus";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
    listenOnPage,
    observeMutations,
    observeSize,
    untilDestroyed,
} from "../pageListeners";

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

function mutationsDelivered(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, 0));
}

describe("observeMutations", () => {
    it("hears changes on the page until its signal aborts", async () => {
        const ending = new AbortController();
        const heard: string[] = [];
        observeMutations(
            document.body,
            { childList: true },
            () => heard.push("changed"),
            ending.signal,
        );

        const first = document.body.appendChild(document.createElement("i"));
        await mutationsDelivered();
        ending.abort();
        const second = document.body.appendChild(document.createElement("i"));
        await mutationsDelivered();
        first.remove();
        second.remove();

        expect(heard).toEqual(["changed"]);
    });

    it("observes nothing when its signal has already aborted", async () => {
        const heard: string[] = [];
        observeMutations(
            document.body,
            { childList: true },
            () => heard.push("changed"),
            AbortSignal.abort(),
        );

        document.body.appendChild(document.createElement("i")).remove();
        await mutationsDelivered();

        expect(heard).toEqual([]);
    });
});

/**
 * jsdom has no ResizeObserver, so a recording one stands in for the
 * browser's; the browser specs of the canvas run the real one.
 */
class RecordingResizeObserver {
    static readonly made: RecordingResizeObserver[] = [];
    readonly observed: Element[] = [];
    disconnected = false;

    constructor(readonly callback: () => void) {
        RecordingResizeObserver.made.push(this);
    }

    observe(target: Element): void {
        this.observed.push(target);
    }

    disconnect(): void {
        this.disconnected = true;
    }
}

describe("observeSize", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        RecordingResizeObserver.made.length = 0;
    });

    it("observes the target in its own window until its signal aborts", () => {
        vi.stubGlobal("ResizeObserver", RecordingResizeObserver);
        const ending = new AbortController();
        const target = document.createElement("div");
        const heard: string[] = [];

        observeSize(target, () => heard.push("resized"), ending.signal);
        const [observer] = RecordingResizeObserver.made;
        observer?.callback();
        const disconnectedBefore = observer?.disconnected;
        ending.abort();

        expect(RecordingResizeObserver.made).toHaveLength(1);
        expect(observer?.observed).toEqual([target]);
        expect(heard).toEqual(["resized"]);
        expect(disconnectedBefore).toBe(false);
        expect(observer?.disconnected).toBe(true);
    });

    it("observes nothing when its signal has already aborted", () => {
        vi.stubGlobal("ResizeObserver", RecordingResizeObserver);

        observeSize(
            document.createElement("div"),
            () => {},
            AbortSignal.abort(),
        );

        expect(RecordingResizeObserver.made).toEqual([]);
    });

    it("observes nothing in a window without a ResizeObserver", () => {
        vi.stubGlobal("ResizeObserver", undefined);

        expect(() =>
            observeSize(
                document.createElement("div"),
                () => {},
                new AbortController().signal,
            ),
        ).not.toThrow();
    });
});

describe("untilDestroyed", () => {
    it("aborts once the editor session is destroyed", () => {
        const eventBus = new EventBus();
        const signal = untilDestroyed(eventBus);
        const abortedBefore = signal.aborted;

        eventBus.fire("diagram.destroy");

        expect(abortedBefore).toBe(false);
        expect(signal.aborted).toBe(true);
    });
});
