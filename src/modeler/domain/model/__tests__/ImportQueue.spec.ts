import { describe, expect, it } from "vitest";

import { ImportQueue } from "../ImportQueue";

/**
 * The imports of a collaborative client: one at a time, in call order, and
 * none during a user action, which a delivery of the client's listeners
 * stands for (ADR API-4).
 */

interface Request {
    readonly text: string;
}

const first: Request = { text: "first" };
const second: Request = { text: "second" };
const third: Request = { text: "third" };

describe("the import queue of a collaborative client", () => {
    it("runs an import at rest at once", () => {
        const queue = new ImportQueue<Request>();

        expect(queue.request(first, false)).toBe("now");
        expect(queue.takeNext()).toBeUndefined();
    });

    it("lets an import requested during a delivery wait, also with nothing else queued", () => {
        const queue = new ImportQueue<Request>();

        expect(queue.request(first, true)).toBe("later");
        expect(queue.takeNext()).toBe(first);
    });

    it("lets an import requested while another runs wait until that one has finished", () => {
        const queue = new ImportQueue<Request>();
        queue.request(first, false);

        expect(queue.request(second, false)).toBe("later");
        expect(queue.takeNext()).toBeUndefined();

        queue.finished();
        expect(queue.takeNext()).toBe(second);
    });

    it("lets an import requested at rest wait while an earlier one waits", () => {
        const queue = new ImportQueue<Request>();
        queue.request(first, true);

        expect(queue.request(second, false)).toBe("later");
        expect(queue.takeNext()).toBe(first);
    });

    it("hands the waiting imports out in call order, one at a time", () => {
        const queue = new ImportQueue<Request>();
        queue.request(first, true);
        queue.request(second, true);
        queue.request(third, false);
        const handedOut: (Request | undefined)[] = [];

        handedOut.push(queue.takeNext());
        handedOut.push(queue.takeNext());
        queue.finished();
        handedOut.push(queue.takeNext());
        queue.finished();
        handedOut.push(queue.takeNext());
        queue.finished();
        handedOut.push(queue.takeNext());

        expect(handedOut).toEqual([first, undefined, second, third, undefined]);
    });

    it("runs an import at rest at once again once the queue has emptied", () => {
        const queue = new ImportQueue<Request>();
        queue.request(first, true);
        queue.takeNext();
        queue.finished();

        expect(queue.takeNext()).toBeUndefined();
        expect(queue.request(second, false)).toBe("now");
    });

    it("tells whether an import runs, from its turn until it has finished", () => {
        const queue = new ImportQueue<Request>();
        expect(queue.running).toBe(false);

        queue.request(first, false);
        expect(queue.running).toBe(true);

        queue.request(second, false);
        queue.finished();
        expect(queue.running).toBe(false);

        queue.takeNext();
        expect(queue.running).toBe(true);
    });

    it("runs no import while every requested one waits", () => {
        const queue = new ImportQueue<Request>();

        queue.request(first, true);

        expect(queue.running).toBe(false);
    });

    it("cannot finish an import when none runs", () => {
        const queue = new ImportQueue<Request>();

        expect(() => queue.finished()).toThrow(new Error("No import runs"));
    });

    it("hands back the waiting imports in call order when it closes, and nothing afterwards", () => {
        const queue = new ImportQueue<Request>();
        queue.request(first, true);
        queue.request(second, true);

        expect(queue.close()).toEqual([first, second]);
        expect(queue.takeNext()).toBeUndefined();
        expect(queue.close()).toEqual([]);
    });

    it("hands nothing back when an import finishes while it is open", () => {
        const queue = new ImportQueue<Request>();
        queue.request(first, false);
        queue.request(second, false);

        expect(queue.finished()).toEqual([]);
        expect(queue.takeNext()).toBe(second);
    });

    it("hands back the waiting imports only once the import that runs has finished, when it closes during that import", () => {
        const queue = new ImportQueue<Request>();
        queue.request(first, false);
        queue.request(second, false);
        queue.request(third, false);

        expect(queue.close()).toEqual([]);
        expect(queue.takeNext()).toBeUndefined();

        expect(queue.finished()).toEqual([second, third]);
        expect(queue.takeNext()).toBeUndefined();
        expect(queue.close()).toEqual([]);
    });

    it("refuses an import once it is closed", () => {
        const queue = new ImportQueue<Request>();
        queue.close();

        expect(() => queue.request(first, false)).toThrow(
            new Error("The import queue is closed"),
        );
        expect(queue.takeNext()).toBeUndefined();
    });
});
