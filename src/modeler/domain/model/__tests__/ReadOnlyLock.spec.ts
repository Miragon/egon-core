import { describe, expect, it } from "vitest";

import { ReadOnlyLock } from "../ReadOnlyLock";

/** A lock whose every announced change is recorded, then answered. */
function followedLock(
    readOnlyAtTheStart: boolean,
    answer: (
        readOnly: boolean,
        change: (to: boolean) => void,
    ) => void = () => {},
) {
    const lock = new ReadOnlyLock(readOnlyAtTheStart);
    const announced: boolean[] = [];
    const change = (to: boolean): void =>
        lock.changeTo(to, (readOnly) => {
            announced.push(readOnly);
            answer(readOnly, change);
        });
    return { lock, announced, change };
}

describe("the read-only lock of a client", () => {
    it("starts as it was built and announces nothing for it", () => {
        const { lock, announced, change } = followedLock(true);

        expect(lock.readOnly).toBe(true);
        change(true);
        expect(announced).toEqual([]);
    });

    it("announces each real change once", () => {
        const { lock, announced, change } = followedLock(false);

        change(false);
        change(true);
        change(true);
        expect(lock.readOnly).toBe(true);
        change(false);

        expect(lock.readOnly).toBe(false);
        expect(announced).toEqual([true, false]);
    });

    it("holds before anyone hears of it", () => {
        const lock = new ReadOnlyLock(false);
        let readInside: boolean | undefined;

        lock.changeTo(true, () => {
            readInside = lock.readOnly;
        });

        expect(readInside).toBe(true);
    });

    it("holds a change made inside an announcement at once, and announces it after that one", () => {
        const steps: string[] = [];
        const { lock, change } = followedLock(false, (readOnly, changeTo) => {
            steps.push(`${readOnly} starts`);
            if (readOnly) {
                changeTo(false);
                steps.push(`reads ${lock.readOnly}`);
            }
            steps.push(`${readOnly} ends`);
        });

        change(true);

        expect(steps).toEqual([
            "true starts",
            "reads false",
            "true ends",
            "false starts",
            "false ends",
        ]);
    });

    it("announces nothing for a change that was taken back inside the announcement", () => {
        const { lock, announced, change } = followedLock(
            false,
            (_readOnly, changeTo) => {
                changeTo(false);
                changeTo(true);
            },
        );

        change(true);

        expect(lock.readOnly).toBe(true);
        expect(announced).toEqual([true]);
    });

    it("announces the next change after an announcement that threw", () => {
        const lock = new ReadOnlyLock(false);
        const announced: boolean[] = [];

        expect(() =>
            lock.changeTo(true, () => {
                throw new Error("a follower failed");
            }),
        ).toThrow("a follower failed");
        expect(lock.readOnly).toBe(true);

        lock.changeTo(false, (readOnly) => announced.push(readOnly));
        expect(announced).toEqual([false]);
    });
});
