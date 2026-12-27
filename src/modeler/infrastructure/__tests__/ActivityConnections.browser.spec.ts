import { afterEach, describe, expect, it } from "vitest";
import type { Connection, Shape } from "diagram-js/lib/model/Types";
import type { Point } from "diagram-js/lib/util/Types";
import type BendpointMove from "diagram-js/lib/features/bendpoints/BendpointMove";
import type Dragging from "diagram-js/lib/features/dragging/Dragging";

import {
    createTestModeler,
    type TestModeler,
} from "../../../__tests__/helpers/createTestModeler";
import { canvasEvent } from "../../../__tests__/helpers/canvasEvent";
import { savedRecord } from "../../../__tests__/helpers/savedRecord";
import {
    addActor,
    addAnnotation,
    addGroup,
    addWorkObject,
    connect,
} from "../../../__tests__/helpers/storyBuilder";
import { ElementType } from "../../../story/domain/elementTypes";
import { isForbiddenConnectionAtAnnotation } from "../../../story/domain/modelingRules";

/**
 * Activities and annotation links through a real commandStack.
 * `DomainStoryRules.spec.ts` checks the verdicts; this checks that modeling and
 * the updater honour them (endpoint ids, cropping, reconnect undo).
 *
 * Browser tier (ADR TST-2): `canvas.addConnection` reaches
 * `SVGSVGElement.createSVGTransform`, which jsdom lacks, and cropping needs real
 * SVG geometry.
 */
describe("activity connections (browser)", () => {
    let modeler: TestModeler | undefined;

    afterEach(() => {
        modeler?.cleanup();
        modeler = undefined;
    });

    /** A horizontal actor → work object pair, far enough apart to stay disjoint. */
    function addHorizontalPair(current: TestModeler): {
        actor: Shape;
        workObject: Shape;
    } {
        return {
            actor: addActor(current, { point: { x: 150, y: 200 } }),
            workObject: addWorkObject(current, { point: { x: 450, y: 200 } }),
        };
    }

    describe("connection.create", () => {
        it("types an actor→work object connection as an activity and saves the ids of its ends", () => {
            modeler = createTestModeler();
            const { actor, workObject } = addHorizontalPair(modeler);

            // Connect reads the connection type off the rule, so don't hard-code it.
            const verdict = typedVerdict(
                modeler.rules.allowed("connection.create", {
                    source: actor,
                    target: workObject,
                }),
            );
            expect(verdict).toEqual({ type: ElementType.ACTIVITY });

            const activity = connect(modeler, actor, workObject, verdict.type)!;

            expect(activity["type"]).toBe(ElementType.ACTIVITY);
            expect(activity.businessObject.type).toBe(ElementType.ACTIVITY);
            // Ids, not element references, as a story document names them.
            expect(savedRecord(modeler, activity.id)).toMatchObject({
                source: actor.id,
                target: workObject.id,
            });
            expect(actor.outgoing).toContain(activity);
            expect(workObject.incoming).toContain(activity);
            // Keyed on the diagram-js *factory* type, as in ModelingCommands.
            expect(activity.id).toMatch(/^connection_[a-z][a-z0-9]{11}$/);
        });

        it("types a connection onto an annotation as an annotation link", () => {
            modeler = createTestModeler();
            const workObject = addWorkObject(modeler, {
                point: { x: 200, y: 200 },
            });
            const annotation = addAnnotation(modeler, {
                point: { x: 500, y: 200 },
            });

            const verdict = typedVerdict(
                modeler.rules.allowed("connection.create", {
                    source: workObject,
                    target: annotation,
                }),
            );
            expect(verdict).toEqual({ type: ElementType.ANNOTATION_LINK });

            const connection = connect(
                modeler,
                workObject,
                annotation,
                verdict.type,
            )!;

            expect(connection["type"]).toBe(ElementType.ANNOTATION_LINK);
            expect(savedRecord(modeler, connection.id)).toMatchObject({
                source: workObject.id,
                target: annotation.id,
            });
        });

        it("refuses an actor→actor connection at the rule layer", () => {
            modeler = createTestModeler();
            const alice = addActor(modeler, { point: { x: 150, y: 200 } });
            const bob = addActor(modeler, { point: { x: 450, y: 200 } });

            expect(
                modeler.rules.allowed("connection.create", {
                    source: alice,
                    target: bob,
                }),
            ).toBe(false);

            // Asserts the rule, not `modeling`: `CommandStack.execute` never
            // checks `canExecute`, so a direct `modeling.connect(alice, bob)` would
            // succeed. In diagram-js, rules guard only the interaction layer.
            expect(
                modeler.elementRegistry
                    .getAll()
                    .filter((element) =>
                        String(element["type"] ?? "").startsWith(
                            ElementType.ACTIVITY,
                        ),
                    ),
            ).toEqual([]);
        });
    });

    describe("connection.reconnect", () => {
        /**
         * `false`, not `undefined` (which `Rules.allowed` maps to `true`). Both
         * orientations, because `BendpointMove` retries a denied reconnect swapped.
         */
        it("refuses an activity→annotation reconnect in either orientation", () => {
            modeler = createTestModeler();
            const { actor, workObject } = addHorizontalPair(modeler);
            const annotation = addAnnotation(modeler, {
                point: { x: 450, y: 450 },
            });
            const activity = connect(modeler, actor, workObject)!;

            expect(
                isForbiddenConnectionAtAnnotation(actor, annotation, activity),
            ).toBe(true);

            expect(
                modeler.rules.allowed("connection.reconnect", {
                    connection: activity,
                    source: actor,
                    target: annotation,
                }),
            ).toBe(false);
            expect(
                modeler.rules.allowed("connection.reconnect", {
                    connection: activity,
                    source: annotation,
                    target: actor,
                }),
            ).toBe(false);
        });

        /**
         * Proves the verdict above governs the real drag: with a target-only
         * clause the swap retry would land `annotation --ACTIVITY--> actor`.
         */
        it("refuses a bendpoint drag of an activity's end onto an annotation", () => {
            modeler = createTestModeler();
            const { actor, workObject } = addHorizontalPair(modeler);
            const annotation = addAnnotation(modeler, {
                point: { x: 450, y: 450 },
            });
            const activity = connect(modeler, actor, workObject)!;

            dragEndpointOnto(modeler, activity, "end", annotation);

            expect(activity.source).toBe(actor);
            expect(activity.target).toBe(workObject);
            expect(annotation.incoming).toHaveLength(0);
            expect(annotation.outgoing).toHaveLength(0);
        });

        /**
         * A group is never the source of an activity. The end drop is denied
         * as `actor → group`, so only a group-source guard stops the swap
         * retry from landing `group → actor`; the start drop asks
         * `group → work object` directly.
         */
        it.each(["start", "end"] as const)(
            "refuses a bendpoint drag of an activity's %s onto a group",
            (end) => {
                modeler = createTestModeler();
                const { actor, workObject } = addHorizontalPair(modeler);
                const group = addGroup(modeler, {
                    point: { x: 300, y: 500 },
                    width: 300,
                    height: 200,
                });
                const activity = connect(modeler, actor, workObject)!;

                dragEndpointOnto(modeler, activity, end, group);

                expect(activity.source).toBe(actor);
                expect(activity.target).toBe(workObject);
                expect(group.incoming).toHaveLength(0);
                expect(group.outgoing).toHaveLength(0);
            },
        );

        it("refuses a bendpoint drag of an annotation link's annotation end onto a group", () => {
            modeler = createTestModeler();
            const workObject = addWorkObject(modeler, {
                point: { x: 150, y: 200 },
            });
            const annotation = addAnnotation(modeler, {
                point: { x: 450, y: 200 },
            });
            const group = addGroup(modeler, {
                point: { x: 300, y: 500 },
                width: 300,
                height: 200,
            });
            const annotationLink = connect(
                modeler,
                workObject,
                annotation,
                ElementType.ANNOTATION_LINK,
            )!;

            dragEndpointOnto(modeler, annotationLink, "end", group);

            expect(annotationLink.source).toBe(workObject);
            expect(annotationLink.target).toBe(annotation);
            expect(annotationLink["type"]).toBe(ElementType.ANNOTATION_LINK);
            expect(group.outgoing).toHaveLength(0);
        });

        // The counterpart of the refusals above: the drag reaches the rules, and
        // a group may still be annotated.
        it("moves an annotation link's start onto a group", () => {
            modeler = createTestModeler();
            const workObject = addWorkObject(modeler, {
                point: { x: 150, y: 200 },
            });
            const annotation = addAnnotation(modeler, {
                point: { x: 450, y: 200 },
            });
            const group = addGroup(modeler, {
                point: { x: 300, y: 500 },
                width: 300,
                height: 200,
            });
            const annotationLink = connect(
                modeler,
                workObject,
                annotation,
                ElementType.ANNOTATION_LINK,
            )!;

            dragEndpointOnto(modeler, annotationLink, "start", group);

            expect(annotationLink.source).toBe(group);
            expect(annotationLink.target).toBe(annotation);
            expect(savedRecord(modeler, annotationLink.id)["source"]).toBe(
                group.id,
            );
        });

        it("moves the target and saves it; undo restores it", () => {
            modeler = createTestModeler();
            const { actor, workObject } = addHorizontalPair(modeler);
            const secondWorkObject = addWorkObject(modeler, {
                point: { x: 450, y: 450 },
            });
            const activity = connect(modeler, actor, workObject)!;

            modeler.modeling.reconnectEnd(activity, secondWorkObject, {
                x: secondWorkObject.x + secondWorkObject.width / 2,
                y: secondWorkObject.y + secondWorkObject.height / 2,
            });

            expect(activity.target).toBe(secondWorkObject);
            expect(savedRecord(modeler, activity.id)["target"]).toBe(
                secondWorkObject.id,
            );
            expect(workObject.incoming).toHaveLength(0);

            modeler.commandStack.undo();

            expect(activity.target).toBe(workObject);
            expect(savedRecord(modeler, activity.id)["target"]).toBe(
                workObject.id,
            );
            expect(secondWorkObject.incoming).toHaveLength(0);
        });

        it("moves the source and saves it; undo restores it", () => {
            modeler = createTestModeler();
            const { actor, workObject } = addHorizontalPair(modeler);
            const secondActor = addActor(modeler, {
                point: { x: 150, y: 450 },
            });
            const activity = connect(modeler, actor, workObject)!;

            modeler.modeling.reconnectStart(activity, secondActor, {
                x: secondActor.x + secondActor.width / 2,
                y: secondActor.y + secondActor.height / 2,
            });

            expect(activity.source).toBe(secondActor);
            expect(savedRecord(modeler, activity.id)["source"]).toBe(
                secondActor.id,
            );

            modeler.commandStack.undo();

            expect(activity.source).toBe(actor);
            expect(savedRecord(modeler, activity.id)["source"]).toBe(actor.id);
        });
    });

    describe("waypoint cropping", () => {
        it("docks both ends on the outline instead of the shape centres", () => {
            modeler = createTestModeler();
            const { actor, workObject } = addHorizontalPair(modeler);

            const activity = connect(modeler, actor, workObject)!;

            // Two waypoints cropped or not; only the positions prove the crop.
            expect(activity.waypoints).toHaveLength(2);
            const [start, end] = croppedWaypoints(activity.waypoints);

            expect(start.original).toEqual({ x: 150, y: 200 });
            expect(start).not.toEqual(
                expect.objectContaining({ x: 150, y: 200 }),
            );

            expectPointOnOutlineOf(start, actor);
            expectPointOnOutlineOf(end, workObject);
            expect(start.x).toBeGreaterThan(actor.x + actor.width / 2);
            expect(end.x).toBeLessThan(workObject.x + workObject.width / 2);

            expect(start.x).toBeLessThan(end.x);
        });

        it("saves the cropped waypoints", () => {
            modeler = createTestModeler();
            const { actor, workObject } = addHorizontalPair(modeler);

            const activity = connect(modeler, actor, workObject)!;

            // With the `original` anchor, which the import docks the ends by.
            expect(savedRecord(modeler, activity.id)["waypoints"]).toEqual(
                croppedWaypoints(activity.waypoints).map((point) => ({
                    x: point.x,
                    y: point.y,
                    original: { ...point.original },
                })),
            );
        });

        it("re-crops after the target moves", () => {
            modeler = createTestModeler();
            const { actor, workObject } = addHorizontalPair(modeler);
            const activity = connect(modeler, actor, workObject)!;

            modeler.modeling.moveElements([workObject], { x: 0, y: 300 });

            const [start, end] = croppedWaypoints(activity.waypoints);
            expectPointOnOutlineOf(start, actor);
            expectPointOnOutlineOf(end, workObject);
            expect(start.y).toBeLessThan(end.y);
            expect(start.x).toBeLessThan(end.x);
        });
    });
});

/**
 * Drives the real `BendpointMove` drag, swap retry included, and drops one end
 * of the connection on the shape's centre. The first waypoint is the start
 * bendpoint (RECONNECT_START), the last one the end bendpoint (RECONNECT_END).
 */
function dragEndpointOnto(
    current: TestModeler,
    connection: Connection,
    end: "start" | "end",
    shape: Shape,
): void {
    const dragging = current.get<Dragging>("dragging");
    dragging.setOptions({ manual: true });
    const bendpointMove = current.get<BendpointMove>("bendpointMove");
    const waypoints = connection.waypoints;
    const index = end === "start" ? 0 : waypoints.length - 1;

    bendpointMove.start(
        canvasEvent(current.canvas, waypoints[index]),
        connection,
        index,
        undefined,
    );
    dragging.hover({
        element: shape,
        gfx: current.canvas.getGraphics(shape),
    } as never);
    (dragging.move as (event: unknown) => void)(
        canvasEvent(current.canvas, {
            x: shape.x + shape.width / 2,
            y: shape.y + shape.height / 2,
        }),
    );
    (dragging.end as () => void)();
}

/** `Rules.allowed` is typed `boolean | null`; connection rules return a type. */
function typedVerdict(verdict: unknown): { type: ElementType } {
    return verdict as { type: ElementType };
}

/** diagram-js' `Point` type omits the `original` anchor that docking adds. */
type CroppedPoint = Point & { original: Point };

function croppedWaypoints(waypoints: readonly Point[]): CroppedPoint[] {
    return waypoints as CroppedPoint[];
}

/**
 * Checks the rendered outline, not the bounding box: `getRectPath` uses
 * `width / 2 + 5` per half-edge from the top-left, so the outline overshoots the
 * right and bottom by 10 to keep the arrowhead clear of the icon.
 */
function expectPointOnOutlineOf(point: Point, shape: Shape): void {
    const outlineOvershoot = 10;
    expect(point.x).toBeGreaterThanOrEqual(shape.x);
    expect(point.x).toBeLessThanOrEqual(
        shape.x + shape.width + outlineOvershoot,
    );
    expect(point.y).toBeGreaterThanOrEqual(shape.y);
    expect(point.y).toBeLessThanOrEqual(
        shape.y + shape.height + outlineOvershoot,
    );
}
