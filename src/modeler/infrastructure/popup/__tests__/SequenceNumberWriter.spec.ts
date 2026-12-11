import { describe, expect, it, vi } from "vitest";
import EventBus from "diagram-js/lib/core/EventBus";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type { CommandContext } from "diagram-js/lib/command/CommandStack";
import type { Element } from "diagram-js/lib/model/Types";

import { SequenceNumberWriter } from "../SequenceNumberWriter";
import type { SequenceNumberChange } from "../../../../story/domain/activitySequence";

/**
 * Unit tier: the writer only reads the element registry and fires on the
 * event bus, and never makes the canvas run (ADR TST-2). The commands that
 * call it are held by ActivityNumbering.browser.spec.ts.
 */
type Activity = Element & {
    businessObject: { id: string; number?: number | null };
};

function activity(id: string, number?: number | null): Activity {
    const businessObject: Activity["businessObject"] =
        number === undefined ? { id } : { id, number };
    return { id, businessObject } as unknown as Activity;
}

function makeSut(activities: Activity[]) {
    const byId = new Map(activities.map((each) => [each.id, each]));
    const elementRegistry = {
        get: (id: string) => byId.get(id),
    } as unknown as ElementRegistry;
    const eventBus = new EventBus();
    const changed: string[] = [];
    eventBus.on("element.changed", (event: { element: Element }) => {
        changed.push(event.element.id);
    });
    const writer = new SequenceNumberWriter(elementRegistry, eventBus);
    return { writer, changed, byId };
}

const change = (
    activityId: string,
    before: number | null | undefined,
    after: number | null,
): SequenceNumberChange => ({ activityId, before, after });

describe("SequenceNumberWriter", () => {
    describe("apply", () => {
        it("writes each decided sequence number onto its activity", () => {
            const subject = activity("subject");
            const other = activity("other", 2);
            const { writer } = makeSut([subject, other]);

            writer.apply({} as CommandContext, subject, () => [
                change("subject", undefined, 2),
                change("other", 2, 3),
            ]);

            expect(subject.businessObject.number).toBe(2);
            expect(other.businessObject.number).toBe(3);
        });

        it("announces only the activities other than the subject, whose command redraws it", () => {
            const subject = activity("subject", 1);
            const first = activity("first", 1);
            const second = activity("second", 2);
            const { writer, changed } = makeSut([subject, first, second]);

            writer.apply({} as CommandContext, subject, () => [
                change("subject", 3, 1),
                change("first", 1, 2),
                change("second", 2, 3),
            ]);

            expect(changed).toEqual(["first", "second"]);
        });

        it("decides once per command, so a redo applies the first decision again", () => {
            const subject = activity("subject");
            const { writer } = makeSut([subject]);
            const context = {} as CommandContext;
            const decide = vi.fn(() => [change("subject", undefined, 1)]);

            writer.apply(context, subject, decide);
            writer.revert(context);
            writer.apply(context, subject, () => [
                change("subject", undefined, 9),
            ]);

            expect(decide).toHaveBeenCalledTimes(1);
            expect(subject.businessObject.number).toBe(1);
        });

        it("writes null as the sequence number of an unnumbered activity", () => {
            const subject = activity("subject", 4);
            const { writer } = makeSut([subject]);

            writer.apply({} as CommandContext, subject, () => [
                change("subject", 4, null),
            ]);

            expect(subject.businessObject).toStrictEqual({
                id: "subject",
                number: null,
            });
        });
    });

    describe("revert", () => {
        it.each([
            { what: "a missing field missing", before: undefined },
            { what: "a null sequence number null", before: null },
            { what: "a sequence number as it was", before: 4 },
        ])("leaves $what", ({ before }) => {
            const subject = activity("subject", before);
            const original = structuredClone(subject.businessObject);
            const { writer } = makeSut([subject]);
            const context = {} as CommandContext;

            writer.apply(context, subject, () => [
                change("subject", before, 7),
            ]);
            writer.revert(context);

            expect(subject.businessObject).toStrictEqual(original);
        });

        it("restores the activities in reverse, so one changed twice ends at its first value", () => {
            const subject = activity("subject", 1);
            const { writer } = makeSut([subject]);
            const context = {} as CommandContext;

            writer.apply(context, subject, () => [
                change("subject", 1, 2),
                change("subject", 2, 3),
            ]);
            writer.revert(context);

            expect(subject.businessObject.number).toBe(1);
        });

        it("reaches an activity that has already left the registry, as an undone create has", () => {
            const subject = activity("subject");
            const other = activity("other", 1);
            const { writer, byId } = makeSut([subject, other]);
            const context = {} as CommandContext;

            writer.apply(context, subject, () => [
                change("subject", undefined, 1),
                change("other", 1, 2),
            ]);
            byId.clear();
            writer.revert(context);

            expect(subject.businessObject).not.toHaveProperty("number");
            expect(other.businessObject.number).toBe(1);
        });

        it("announces only the activities other than the subject", () => {
            const subject = activity("subject", 3);
            const other = activity("other", 1);
            const { writer, changed } = makeSut([subject, other]);
            const context = {} as CommandContext;
            writer.apply(context, subject, () => [
                change("subject", 3, 1),
                change("other", 1, 2),
            ]);
            changed.length = 0;

            writer.revert(context);

            expect(changed).toEqual(["other"]);
        });

        it("does nothing for a command that applied no change", () => {
            const subject = activity("subject", 1);
            const { writer, changed } = makeSut([subject]);
            const context = {} as CommandContext;

            writer.apply(context, subject, () => []);
            writer.revert(context);

            expect(subject.businessObject.number).toBe(1);
            expect(changed).toEqual([]);
        });
    });
});
