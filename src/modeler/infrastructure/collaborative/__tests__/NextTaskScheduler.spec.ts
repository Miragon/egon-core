import { afterEach, describe, expect, it, vi } from "vitest";

import { NextTaskScheduler } from "../NextTaskScheduler";

/**
 * Unit tier: the scheduler only posts messages and never touches a canvas
 * (ADR TST-2).
 */

function ranAll(count: number, ran: string[]): Promise<void> {
    return new Promise((resolve) => {
        const check = (): void => {
            if (ran.length >= count) resolve();
            else setTimeout(check, 1);
        };
        check();
    });
}

/** Counts the channels the scheduler opens, each still a real one. */
function countOpenedChannels(): { opened(): number } {
    let opened = 0;
    class CountedMessageChannel extends MessageChannel {
        constructor() {
            super();
            opened += 1;
        }
    }
    vi.stubGlobal("MessageChannel", CountedMessageChannel);
    return { opened: () => opened };
}

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("the next-task scheduler of a collaborative client", () => {
    it("runs nothing within the call or in a microtask after it", async () => {
        const scheduler = new NextTaskScheduler();
        const ran: string[] = [];

        scheduler.schedule(() => ran.push("run"));
        expect(ran).toEqual([]);
        await Promise.resolve();
        await Promise.resolve();

        expect(ran).toEqual([]);
        await ranAll(1, ran);
        expect(ran).toEqual(["run"]);
    });

    it("runs in call order, each run in a task of its own", async () => {
        const scheduler = new NextTaskScheduler();
        const ran: string[] = [];

        scheduler.schedule(() => {
            ran.push("first");
            queueMicrotask(() => ran.push("a reaction to the first"));
        });
        scheduler.schedule(() => ran.push("second"));
        await ranAll(3, ran);

        expect(ran).toEqual(["first", "a reaction to the first", "second"]);
    });

    it("runs again what is scheduled once everything before it has run", async () => {
        const scheduler = new NextTaskScheduler();
        const ran: string[] = [];
        scheduler.schedule(() => ran.push("first"));
        await ranAll(1, ran);

        scheduler.schedule(() => ran.push("second"));
        await ranAll(2, ran);

        expect(ran).toEqual(["first", "second"]);
    });

    it("keeps one channel while runs wait, and lets it go once nothing waits", async () => {
        const channels = countOpenedChannels();
        const scheduler = new NextTaskScheduler();
        const ran: string[] = [];
        scheduler.schedule(() => ran.push("first"));
        scheduler.schedule(() => ran.push("second"));
        await ranAll(2, ran);

        expect(channels.opened()).toBe(1);

        scheduler.schedule(() => ran.push("third"));
        await ranAll(3, ran);

        expect(channels.opened()).toBe(2);
    });

    it("runs what a run schedules after it", async () => {
        const scheduler = new NextTaskScheduler();
        const ran: string[] = [];
        scheduler.schedule(() => {
            ran.push("first");
            scheduler.schedule(() => ran.push("scheduled by the first"));
        });

        await ranAll(2, ran);

        expect(ran).toEqual(["first", "scheduled by the first"]);
    });

    it("keeps each scheduler's runs to itself", async () => {
        const ran: string[] = [];
        const one = new NextTaskScheduler();
        const other = new NextTaskScheduler();

        one.schedule(() => ran.push("one"));
        other.schedule(() => ran.push("other"));
        await ranAll(2, ran);

        expect([...ran].sort()).toEqual(["one", "other"]);
    });
});
