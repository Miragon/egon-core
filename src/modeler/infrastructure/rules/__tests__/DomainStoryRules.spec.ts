import { beforeEach, describe, expect, it } from "vitest";
import EventBus from "diagram-js/lib/core/EventBus";

import { DomainStoryRules } from "../DomainStoryRules";
import { ElementType } from "../../../../story/domain/elementTypes";

/**
 * Unit tier with a real EventBus, no diagram: firing
 * `commandStack.<action>.canExecute` with `{ context }` returns the rule's verdict.
 */

const ACTOR = { type: ElementType.ACTOR, id: "actor-1" };
const SECOND_ACTOR = { type: ElementType.ACTOR + "Person", id: "actor-2" };
const WORK_OBJECT = { type: ElementType.WORK_OBJECT, id: "wo-1" };
const ANNOTATION = { type: ElementType.ANNOTATION, id: "anno-1" };
const BACKGROUND = { id: "__implicitroot", type: undefined };
const PASTED_WAYPOINTS = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
];

function group(bounds: {
    x: number;
    y: number;
    width: number;
    height: number;
}) {
    return {
        type: ElementType.GROUP,
        businessObject: { type: ElementType.GROUP },
        ...bounds,
    };
}

describe("DomainStoryRules", () => {
    let eventBus: EventBus;

    beforeEach(() => {
        eventBus = new EventBus();
        new DomainStoryRules(eventBus);
    });

    /** Fire a modeling rule the way diagram-js's Rules service would. */
    function fireRule(action: string, context: unknown) {
        return eventBus.fire(`commandStack.${action}.canExecute`, { context });
    }

    describe("connection.create", () => {
        it("allows an actor→work object connection and types it as an activity", () => {
            expect(
                fireRule("connection.create", {
                    source: ACTOR,
                    target: WORK_OBJECT,
                }),
            ).toEqual({ type: ElementType.ACTIVITY });
        });

        it("types a connection onto an annotation as an annotation connection", () => {
            expect(
                fireRule("connection.create", {
                    source: ACTOR,
                    target: ANNOTATION,
                }),
            ).toEqual({ type: ElementType.ANNOTATION_LINK });
        });

        it("denies a connection between two actors", () => {
            expect(
                fireRule("connection.create", {
                    source: ACTOR,
                    target: SECOND_ACTOR,
                }),
            ).toBe(false);
        });
    });

    describe("shape.resize", () => {
        it("mutates newBounds in place with the clamped group bounds", () => {
            const context = {
                shape: group({ x: 0, y: 0, width: 300, height: 300 }),
                newBounds: { x: 250, y: 250, width: 50, height: 50 },
            };
            const originalNewBounds = context.newBounds;

            const result = fireRule("shape.resize", context);

            expect(result).toBe(true);
            // same object reference, mutated in place (diagram-js contract)
            expect(context.newBounds).toBe(originalNewBounds);
            expect(context.newBounds).toEqual({
                x: 175,
                y: 175,
                width: 125,
                height: 125,
            });
        });

        it("denies resizing a non-group and leaves newBounds untouched", () => {
            const context = {
                shape: {
                    type: ElementType.WORK_OBJECT,
                    businessObject: { type: ElementType.WORK_OBJECT },
                    x: 0,
                    y: 0,
                    width: 50,
                    height: 50,
                },
                newBounds: { x: 0, y: 0, width: 10, height: 10 },
            };

            expect(fireRule("shape.resize", context)).toBe(false);
            expect(context.newBounds).toEqual({
                x: 0,
                y: 0,
                width: 10,
                height: 10,
            });
        });
    });

    describe("elements.move (tri-state)", () => {
        it("does not deny moving a non-group over empty canvas (returns undefined, not false)", () => {
            const result = fireRule("elements.move", {
                shapes: [WORK_OBJECT],
                target: undefined,
            });
            expect(result).toBeUndefined();
            expect(result).not.toBe(false);
        });

        it("allows moving a group over empty canvas", () => {
            expect(
                fireRule("elements.move", {
                    shapes: [group({ x: 0, y: 0, width: 200, height: 200 })],
                    target: undefined,
                }),
            ).toBe(true);
        });

        it("denies moving a non-group onto another ordinary shape", () => {
            expect(
                fireRule("elements.move", {
                    shapes: [WORK_OBJECT],
                    target: ACTOR,
                }),
            ).toBe(false);
        });
    });

    describe("elements.create", () => {
        it("denies a connection element with no source/target", () => {
            expect(
                fireRule("elements.create", {
                    elements: [
                        { type: ElementType.ANNOTATION_LINK, id: "conn-1" },
                    ],
                    target: BACKGROUND,
                }),
            ).toBe(false);
        });

        it("judges a pasted activity by where it lands, not by its ends", () => {
            expect(
                fireRule("elements.create", {
                    elements: [
                        {
                            type: ElementType.ACTIVITY,
                            id: "activity-1",
                            source: ACTOR,
                            target: SECOND_ACTOR,
                            waypoints: PASTED_WAYPOINTS,
                        },
                    ],
                    target: BACKGROUND,
                }),
            ).toBe(true);
        });

        it("judges a pasted annotation link by its ends", () => {
            expect(
                fireRule("elements.create", {
                    elements: [
                        {
                            type: ElementType.ANNOTATION_LINK,
                            id: "link-1",
                            source: ANNOTATION,
                            target: ACTOR,
                            waypoints: PASTED_WAYPOINTS,
                        },
                    ],
                    target: BACKGROUND,
                }),
            ).toBe(false);
        });

        it("allows creating an ordinary shape on the background", () => {
            expect(
                fireRule("elements.create", {
                    elements: [WORK_OBJECT],
                    target: BACKGROUND,
                }),
            ).toBe(true);
        });
    });

    describe("shape.create", () => {
        it("allows a shape on the background and denies it on an ordinary shape", () => {
            expect(
                fireRule("shape.create", {
                    shape: WORK_OBJECT,
                    target: BACKGROUND,
                }),
            ).toBe(true);
            expect(
                fireRule("shape.create", {
                    shape: WORK_OBJECT,
                    target: ACTOR,
                }),
            ).toBe(false);
        });
    });

    describe("connection.reconnect", () => {
        it("denies an annotation connection that does not land on an annotation", () => {
            expect(
                fireRule("connection.reconnect", {
                    connection: { type: ElementType.ANNOTATION_LINK },
                    source: ACTOR,
                    target: WORK_OBJECT,
                }),
            ).toBe(false);
        });

        it("denies an activity reconnect onto an annotation", () => {
            expect(
                fireRule("connection.reconnect", {
                    connection: { type: ElementType.ACTIVITY },
                    source: ACTOR,
                    target: ANNOTATION,
                }),
            ).toBe(false);
        });

        it("denies the swapped orientation BendpointMove retries", () => {
            expect(
                fireRule("connection.reconnect", {
                    connection: { type: ElementType.ACTIVITY },
                    source: ANNOTATION,
                    target: ACTOR,
                }),
            ).toBe(false);
        });

        it("denies reconnecting an annotation connection out of an annotation", () => {
            expect(
                fireRule("connection.reconnect", {
                    connection: {
                        type: ElementType.ANNOTATION_LINK,
                        id: "c-1",
                    },
                    source: ANNOTATION,
                    target: WORK_OBJECT,
                }),
            ).toBe(false);
        });

        it("re-evaluates an allowed reconnect through canConnect", () => {
            expect(
                fireRule("connection.reconnect", {
                    connection: { type: ElementType.ACTIVITY },
                    source: ACTOR,
                    target: WORK_OBJECT,
                }),
            ).toEqual({ type: ElementType.ACTIVITY });
        });
    });

    describe("connection.updateWaypoints", () => {
        it("echoes the connection type", () => {
            expect(
                fireRule("connection.updateWaypoints", {
                    connection: { type: ElementType.ACTIVITY },
                }),
            ).toEqual({ type: ElementType.ACTIVITY });
        });
    });

    describe("element.copy", () => {
        it("is always allowed (CopyPaste requires the rule to exist)", () => {
            expect(fireRule("element.copy", {})).toBe(true);
        });
    });
});
