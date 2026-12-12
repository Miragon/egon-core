import { describe, expect, it, vi } from "vitest";
import {
    ActivityChangedHandler,
    ActivityDirectionChangedHandler,
} from "../activityUpdateHandler";
import type EventBus from "diagram-js/lib/core/EventBus";
import type { CommandContext } from "diagram-js/lib/command/CommandStack";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type { Connection, Element } from "diagram-js/lib/model/Types";
import type { StoryGraphPort } from "../../../../../story/domain/ports/StoryGraphPort";
import type { StoryGraphElement } from "../../../../../story/domain/storyGraph";
import { SequenceNumberWriter } from "../../../popup/SequenceNumberWriter";

const ACTOR_TYPE = "domainStory:actorPerson";
const WORK_OBJECT_TYPE = "domainStory:workObjectDocument";

interface EditedRecord {
    id: string;
    name: string;
    number?: number | null;
    multipleNumberAllowed?: boolean;
}

/** Starts at an actor, and so is a numbered activity, unless `startsAt` says otherwise. */
function editedActivity(
    id: string,
    number: number | null | "missing",
    options: {
        name?: string;
        startsAt?: "actor" | "workObject";
        allowsParallelActivities?: boolean;
    } = {},
): Connection {
    const businessObject: EditedRecord = {
        id,
        name: options.name ?? "",
        multipleNumberAllowed: options.allowsParallelActivities ?? false,
    };
    if (number !== "missing") {
        businessObject.number = number;
    }
    return {
        id,
        type: "domainStory:activity",
        source: {
            id: `${id}_source`,
            type:
                (options.startsAt ?? "actor") === "actor"
                    ? ACTOR_TYPE
                    : WORK_OBJECT_TYPE,
        },
        businessObject,
    } as unknown as Connection;
}

/**
 * The story graph of the given activities and the elements they start at,
 * read afresh on every call as `DiagramJsStoryGraph` reads the canvas, so a
 * handler's snapshot shows a swap it made before asking.
 */
function storyGraphOf(activities: readonly Connection[]): StoryGraphPort {
    const graphElementsOf = (activity: Connection): StoryGraphElement[] => {
        const source = activity.source!;
        const record = activity.businessObject;
        return [
            {
                id: source.id,
                type: source["type"],
                label: undefined,
                containerId: "root",
                stackIndex: 0,
                bounds: { x: 0, y: 0, width: 50, height: 50 },
            },
            {
                id: activity.id,
                type: activity["type"],
                label: record.name,
                containerId: "root",
                stackIndex: 0,
                sourceId: source.id,
                targetId: activity.target?.id ?? "",
                sequenceNumber: record.number,
                allowsParallelActivities: record.multipleNumberAllowed,
            },
        ];
    };
    return {
        storyGraph: () => ({
            backgroundId: "root",
            elements: activities.flatMap(graphElementsOf),
        }),
    };
}

/**
 * A real `SequenceNumberWriter` over the given activities: the edit and the
 * sequence numbers it leads to are what is under test, and the event bus and
 * the story graph port are the only collaborators stood in for. No canvas, so
 * unit tier (ADR TST-2).
 */
function makeEditSut(activities: Connection[]) {
    const eventBus = { fire: vi.fn() } as unknown as EventBus;
    const byId = new Map(activities.map((each) => [each.id, each]));
    const writer = new SequenceNumberWriter(
        { get: (id: string) => byId.get(id) } as unknown as ElementRegistry,
        eventBus,
    );
    const handler = new ActivityChangedHandler(
        storyGraphOf(activities),
        eventBus,
        writer,
    );
    return { handler, eventBus };
}

/** The context `DomainStoryPopupService.handleUpdate` builds, nothing more. */
function editContext(
    edited: Connection,
    options: {
        newLabel: string;
        newNumber?: number;
        newMultipleNumberAllowed?: boolean;
    },
): CommandContext {
    return {
        businessObject: edited.businessObject,
        element: edited,
        newLabel: options.newLabel,
        newNumber: options.newNumber,
        newMultipleNumberAllowed: options.newMultipleNumberAllowed,
    } as unknown as CommandContext;
}

const sequenceNumbersOf = (activities: Connection[]) =>
    activities.map((each) => each.businessObject.number);

function run(handler: ActivityChangedHandler, context: CommandContext): void {
    handler.preExecute!(context);
    handler.execute!(context);
}

describe("ActivityChangedHandler", () => {
    describe("preExecute", () => {
        it("leaves the model untouched", () => {
            const edited = editedActivity("a3", 3, { name: "old label" });
            const { handler } = makeEditSut([edited]);

            handler.preExecute!(
                editContext(edited, { newLabel: "third", newNumber: 1 }),
            );

            expect(edited.businessObject).toStrictEqual({
                id: "a3",
                name: "old label",
                number: 3,
                multipleNumberAllowed: false,
            });
        });
    });

    describe("execute", () => {
        it("claims the sequence number and moves the other activities out of the way", () => {
            const first = editedActivity("a1", 1);
            const second = editedActivity("a2", 2);
            const edited = editedActivity("a3", 3);
            const { handler } = makeEditSut([first, second, edited]);

            run(
                handler,
                editContext(edited, { newLabel: "third", newNumber: 1 }),
            );

            expect(sequenceNumbersOf([edited, first, second])).toEqual([
                1, 2, 3,
            ]);
            expect(edited.businessObject.name).toBe("third");
        });

        it("redraws the edited activity and each moved one once", () => {
            const first = editedActivity("a1", 1);
            const untouched = editedActivity("a2", 5, {
                startsAt: "workObject",
            });
            const edited = editedActivity("a3", 3);
            const { handler, eventBus } = makeEditSut([
                first,
                untouched,
                edited,
            ]);

            run(
                handler,
                editContext(edited, { newLabel: "third", newNumber: 1 }),
            );

            expect(vi.mocked(eventBus.fire).mock.calls).toEqual([
                ["element.changed", { element: first }],
                ["element.changed", { element: edited }],
            ]);
        });

        it("returns only the edited activity", () => {
            const first = editedActivity("a1", 1);
            const edited = editedActivity("a2", 2);
            const { handler } = makeEditSut([first, edited]);
            const context = editContext(edited, {
                newLabel: "second",
                newNumber: 1,
            });

            handler.preExecute!(context);

            expect(handler.execute!(context)).toEqual([edited]);
        });

        // diagram-js' redo re-runs `execute` alone, so the cascade must live there.
        it("re-applies the whole cascade on redo", () => {
            const first = editedActivity("a1", 1);
            const second = editedActivity("a2", 2);
            const edited = editedActivity("a3", 3);
            const { handler } = makeEditSut([first, second, edited]);
            const context = editContext(edited, {
                newLabel: "third",
                newNumber: 1,
            });

            run(handler, context);
            handler.revert!(context);
            // The same context object, as the command stack replays it.
            handler.execute!(context);

            expect(sequenceNumbersOf([edited, first, second])).toEqual([
                1, 2, 3,
            ]);
            expect(edited.businessObject.name).toBe("third");
        });

        it("renumbers nothing on a label-only edit, not even across a gap", () => {
            const first = editedActivity("a1", 1);
            const edited = editedActivity("a2", 2);
            const afterGap = editedActivity("a5", 5);
            const { handler } = makeEditSut([first, edited, afterGap]);

            run(
                handler,
                editContext(edited, { newLabel: "renamed", newNumber: 2 }),
            );

            expect(sequenceNumbersOf([first, edited, afterGap])).toEqual([
                1, 2, 5,
            ]);
            expect(edited.businessObject.name).toBe("renamed");
        });

        // The allowance is written after the decision, so the gate sees the
        // allowance the activity had before the edit.
        it("cascades when only the allowance is withdrawn", () => {
            const sharing = editedActivity("a1", 1, {
                allowsParallelActivities: true,
            });
            const edited = editedActivity("a2", 1, {
                allowsParallelActivities: true,
            });
            const { handler } = makeEditSut([sharing, edited]);

            run(
                handler,
                editContext(edited, {
                    newLabel: "",
                    newNumber: 1,
                    newMultipleNumberAllowed: false,
                }),
            );

            expect(sequenceNumbersOf([edited, sharing])).toEqual([1, 2]);
            expect(edited.businessObject.multipleNumberAllowed).toBe(false);
        });

        it("re-mints the lowest free sequence number when the field of a numbered activity is cleared", () => {
            const first = editedActivity("a1", 1);
            const edited = editedActivity("a3", 3);
            const { handler } = makeEditSut([first, edited]);
            const context = editContext(edited, { newLabel: "third" });

            run(handler, context);

            expect(sequenceNumbersOf([first, edited])).toEqual([1, 2]);

            handler.revert!(context);

            expect(edited.businessObject.number).toBe(3);
        });

        it("keeps an unnumbered activity without a sequence number when its field is cleared", () => {
            const first = editedActivity("a1", 1);
            const edited = editedActivity("a2", null, {
                startsAt: "workObject",
            });
            const { handler } = makeEditSut([first, edited]);

            run(handler, editContext(edited, { newLabel: "response" }));

            expect(sequenceNumbersOf([first, edited])).toEqual([1, null]);
            expect(edited.businessObject.name).toBe("response");
        });

        it("writes no typed sequence number onto an unnumbered activity", () => {
            const edited = editedActivity("a2", null, {
                startsAt: "workObject",
            });
            const { handler } = makeEditSut([edited]);

            run(handler, editContext(edited, { newLabel: "x", newNumber: 4 }));

            expect(edited.businessObject.number).toBeNull();
        });

        it("records the allowance and lets parallel activities share the sequence number", () => {
            const first = editedActivity("a1", 1);
            const edited = editedActivity("a2", 2);
            const { handler } = makeEditSut([first, edited]);

            run(
                handler,
                editContext(edited, {
                    newLabel: "second",
                    newNumber: 1,
                    newMultipleNumberAllowed: true,
                }),
            );

            expect(sequenceNumbersOf([edited, first])).toEqual([1, 1]);
            expect(edited.businessObject.multipleNumberAllowed).toBe(true);
        });

        // `false`, not `undefined`: `JSON.stringify` drops `undefined`, and
        // every element record persists the key, so a command that leaves the
        // allowance out still has to write one.
        it("records a missing allowance as false", () => {
            const edited = editedActivity("a1", 1, {
                allowsParallelActivities: true,
            });
            const { handler } = makeEditSut([edited]);

            run(handler, editContext(edited, { newLabel: "", newNumber: 1 }));

            expect(edited.businessObject.multipleNumberAllowed).toBe(false);
        });
    });

    describe("revert", () => {
        it("restores every sequence number, the label and the allowance", () => {
            const first = editedActivity("a1", 1);
            const second = editedActivity("a2", 2);
            const edited = editedActivity("a3", 3, { name: "third" });
            const { handler } = makeEditSut([first, second, edited]);
            const context = editContext(edited, {
                newLabel: "edited",
                newNumber: 1,
                newMultipleNumberAllowed: true,
            });

            run(handler, context);
            handler.revert!(context);

            expect(sequenceNumbersOf([first, second, edited])).toEqual([
                1, 2, 3,
            ]);
            expect(edited.businessObject.name).toBe("third");
            expect(edited.businessObject.multipleNumberAllowed).toBe(false);
        });

        it("redraws the edited activity and each restored one once", () => {
            const first = editedActivity("a1", 1);
            const edited = editedActivity("a3", 3);
            const { handler, eventBus } = makeEditSut([first, edited]);
            const context = editContext(edited, {
                newLabel: "third",
                newNumber: 1,
            });
            run(handler, context);
            vi.mocked(eventBus.fire).mockClear();

            handler.revert!(context);

            expect(vi.mocked(eventBus.fire).mock.calls).toEqual([
                ["element.changed", { element: first }],
                ["element.changed", { element: edited }],
            ]);
        });

        it("returns only the edited activity", () => {
            const edited = editedActivity("a1", 1);
            const { handler } = makeEditSut([edited]);
            const context = editContext(edited, { newLabel: "renamed" });
            run(handler, context);

            expect(handler.revert!(context)).toEqual([edited]);
        });

        // Undo must not add a key to a record from an older story document.
        it("leaves a missing sequence number missing", () => {
            const edited = editedActivity("a2", "missing", {
                startsAt: "workObject",
            });
            const before = structuredClone(edited.businessObject);
            const { handler } = makeEditSut([edited]);
            const context = editContext(edited, { newLabel: "x" });

            run(handler, context);
            expect(edited.businessObject.number).toBeNull();
            handler.revert!(context);
            expect(edited.businessObject).toStrictEqual(before);
            handler.execute!(context);
            handler.revert!(context);

            expect(edited.businessObject).toStrictEqual(before);
        });
    });
});

type TestWaypoint = {
    x: number;
    y: number;
    original?: { x: number; y: number };
};

function directionContext(element: Connection): CommandContext {
    return {
        businessObject: element.businessObject,
        element,
    } as unknown as CommandContext;
}

/** Starts at an actor unless `startsAt` says otherwise. */
function directionActivity(
    waypoints: TestWaypoint[],
    startsAt: "actor" | "workObject" = "actor",
): Connection {
    const actor = { id: "actor_1", type: ACTOR_TYPE } as unknown as Element;
    const workObject = {
        id: "work_object_1",
        type: WORK_OBJECT_TYPE,
    } as unknown as Element;
    const [source, target] =
        startsAt === "actor" ? [actor, workObject] : [workObject, actor];
    const businessObject = {
        id: "activity_1",
        source: source.id,
        target: target.id,
        number: startsAt === "actor" ? 1 : null,
        waypoints,
    };

    return {
        id: businessObject.id,
        type: "domainStory:activity",
        source,
        target,
        waypoints,
        businessObject,
    } as unknown as Connection;
}

/**
 * A real `SequenceNumberWriter` over a story that holds only `element` and the
 * element it starts at: the sequence the swap leads to is what is under test.
 * No canvas, so unit tier (ADR TST-2).
 */
function makeDirectionSut(element: Connection) {
    const eventBus = { fire: vi.fn() } as unknown as EventBus;
    const writer = new SequenceNumberWriter(
        { get: () => element } as unknown as ElementRegistry,
        eventBus,
    );
    return new ActivityDirectionChangedHandler(
        eventBus,
        writer,
        storyGraphOf([element]),
    );
}

describe("ActivityDirectionChangedHandler", () => {
    it.each([
        {
            name: "straight activity",
            waypoints: [
                { x: 150, y: 200, original: { x: 140, y: 200 } },
                { x: 550, y: 200, original: { x: 560, y: 200 } },
            ],
        },
        {
            name: "activity with bendpoints",
            waypoints: [
                { x: 150, y: 200, original: { x: 140, y: 200 } },
                { x: 300, y: 320 },
                { x: 450, y: 320 },
                { x: 550, y: 200, original: { x: 560, y: 200 } },
            ],
        },
    ])(
        "keeps complete persisted geometry synchronized through execute → undo → redo → undo ($name)",
        ({ waypoints }) => {
            const element = directionActivity(waypoints);
            const handler = makeDirectionSut(element);
            const originalArray = element.waypoints;
            const originalPoints = originalArray.map((point) => point);
            const originalGeometry = structuredClone(waypoints);
            const context = directionContext(element);

            handler.preExecute!(context);
            handler.execute!(context);

            expect(element.source?.id).toBe("work_object_1");
            expect(element.target?.id).toBe("actor_1");
            expect(element.businessObject.source).toBe("work_object_1");
            expect(element.businessObject.target).toBe("actor_1");
            expect(element.waypoints).toEqual([...originalGeometry].reverse());
            expect(element.businessObject.waypoints).toEqual(
                [...originalGeometry].reverse(),
            );
            expect(element.waypoints).not.toBe(originalArray);
            expect(element.businessObject.waypoints).not.toBe(
                element.waypoints,
            );
            // The undo snapshot must survive reversal unmutated.
            expect(originalArray).toEqual(originalGeometry);
            expect(originalArray).toEqual(originalPoints);
            const liveWaypoints = element.waypoints as TestWaypoint[];
            const persistedWaypoints = element.businessObject
                .waypoints as TestWaypoint[];
            liveWaypoints.forEach((point, index) => {
                expect(persistedWaypoints[index]).not.toBe(point);
                if (point.original) {
                    expect(persistedWaypoints[index].original).not.toBe(
                        point.original,
                    );
                }
            });

            handler.revert!(context);
            expect(element.source?.id).toBe("actor_1");
            expect(element.target?.id).toBe("work_object_1");
            expect(element.businessObject.source).toBe("actor_1");
            expect(element.businessObject.target).toBe("work_object_1");
            expect(element.waypoints).toEqual(originalGeometry);
            expect(element.businessObject.waypoints).toEqual(originalGeometry);
            expect(element.businessObject.waypoints).not.toBe(
                element.waypoints,
            );

            handler.execute!(context);
            expect(element.waypoints).toEqual([...originalGeometry].reverse());
            expect(element.businessObject.waypoints).toEqual(
                [...originalGeometry].reverse(),
            );

            handler.revert!(context);
            expect(element.source?.id).toBe("actor_1");
            expect(element.target?.id).toBe("work_object_1");
            expect(element.businessObject.waypoints).toEqual(originalGeometry);
        },
    );

    it("restores the original direction after two consecutive changes", () => {
        const element = directionActivity([
            { x: 150, y: 200, original: { x: 140, y: 200 } },
            { x: 300, y: 320 },
            { x: 550, y: 200, original: { x: 560, y: 200 } },
        ]);
        const handler = makeDirectionSut(element);
        const expected = structuredClone(element.waypoints);

        const first = directionContext(element);
        handler.preExecute!(first);
        handler.execute!(first);

        const second = directionContext(element);
        handler.preExecute!(second);
        handler.execute!(second);

        expect(element.source?.id).toBe("actor_1");
        expect(element.target?.id).toBe("work_object_1");
        expect(element.businessObject.source).toBe("actor_1");
        expect(element.businessObject.target).toBe("work_object_1");
        expect(element.waypoints).toEqual(expected);
        expect(element.businessObject.waypoints).toEqual(expected);
        expect(element.businessObject.waypoints).not.toBe(element.waypoints);
    });

    it.each([
        {
            what: "a missing field missing",
            number: "missing" as const,
            startsAt: "workObject" as const,
            reversed: 1,
        },
        {
            what: "a null sequence number null",
            number: null,
            startsAt: "workObject" as const,
            reversed: 1,
        },
        {
            what: "a sequence number as it was",
            number: 4,
            startsAt: "actor" as const,
            reversed: null,
        },
    ])(
        "asks the sequence after the swap, redo repeats it, and undo leaves $what",
        ({ number, startsAt, reversed }) => {
            const element = directionActivity(
                [
                    { x: 150, y: 200 },
                    { x: 550, y: 200 },
                ],
                startsAt,
            );
            const handler = makeDirectionSut(element);
            if (number === "missing") {
                delete element.businessObject.number;
            } else {
                element.businessObject.number = number;
            }
            const before = structuredClone(element.businessObject);
            const context = directionContext(element);

            handler.preExecute!(context);
            handler.execute!(context);
            expect(element.businessObject.number).toBe(reversed);
            handler.revert!(context);
            expect(element.businessObject).toStrictEqual(before);
            handler.execute!(context);
            expect(element.businessObject.number).toBe(reversed);
            handler.revert!(context);

            expect(element.businessObject).toStrictEqual(before);
        },
    );

    it("keeps the sequence number of an activity reversed between two actors", () => {
        const element = directionActivity([
            { x: 150, y: 200 },
            { x: 550, y: 200 },
        ]);
        (element.target as unknown as { type: string }).type = ACTOR_TYPE;
        element.businessObject.number = 3;
        const handler = makeDirectionSut(element);
        const context = directionContext(element);

        handler.preExecute!(context);
        handler.execute!(context);

        expect(element.businessObject.number).toBe(3);
    });
});
