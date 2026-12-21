import { afterEach, describe, expect, it } from "vitest";
import type { Connection, Shape } from "diagram-js/lib/model/Types";

import {
    createTestModeler,
    type TestModeler,
} from "../../../../__tests__/helpers/createTestModeler";
import { savedRecord } from "../../../../__tests__/helpers/savedRecord";
import {
    addActor,
    addAnnotation,
    addWorkObject,
    connect,
} from "../../../../__tests__/helpers/storyBuilder";
import { ElementType } from "../../../../story/domain/elementTypes";

/**
 * The `DomainStoryUpdateHandler` handlers through the real commandStack: their
 * `revert()` is the only undo for writes on live elements, so only a real graph
 * proves undo leaves the model exportable.
 *
 * Browser tier (ADR TST-2): `canvas.addShape` reaches
 * `SVGSVGElement.createSVGTransform`, which jsdom does not implement.
 */
describe("update-handler commands (browser)", () => {
    let modeler: TestModeler | undefined;

    afterEach(() => {
        modeler?.cleanup();
        modeler = undefined;
    });

    /** Mirrors DomainStoryContextPadProvider.getColorChangeDescription. */
    function changeColor(element: Shape | Connection, newColor: string) {
        modeler!.commandStack.execute("element.colorChange", {
            businessObject: element.businessObject,
            newColor,
            element,
        });
    }

    describe("element.colorChange", () => {
        it("restores an absent colour to undefined, not to a default", () => {
            modeler = createTestModeler();
            const actor = addActor(modeler, { name: "Alice" });
            expect(actor.businessObject.pickedColor).toBeUndefined();

            changeColor(actor, "#ff0000");

            expect(actor.businessObject.pickedColor).toBe("#ff0000");

            modeler.commandStack.undo();

            // A falsy guard on the `undefined` snapshot would keep the red.
            expect(actor.businessObject.pickedColor).toBeUndefined();
        });

        it("restores the previous colour on undo and reapplies it on redo", () => {
            modeler = createTestModeler();
            const workObject = addWorkObject(modeler, {
                pickedColor: "#00ff00",
            });

            changeColor(workObject, "#0000ff");
            expect(workObject.businessObject.pickedColor).toBe("#0000ff");

            modeler.commandStack.undo();
            expect(workObject.businessObject.pickedColor).toBe("#00ff00");

            modeler.commandStack.redo();
            expect(workObject.businessObject.pickedColor).toBe("#0000ff");
        });

        const connectedAnnotationCases = [
            {
                name: "different annotation and connection colours",
                annotationColor: "#111111",
                connectionColor: "#222222",
            },
            {
                name: "an annotation colour that was undefined",
                annotationColor: undefined,
                connectionColor: "#222222",
            },
            {
                name: "a connection colour that was undefined",
                annotationColor: "#111111",
                connectionColor: undefined,
            },
        ];

        for (const {
            name,
            annotationColor,
            connectionColor,
        } of connectedAnnotationCases) {
            it(`independently restores ${name} through repeated undo`, () => {
                modeler = createTestModeler();
                const workObject = addWorkObject(modeler, {
                    point: { x: 200, y: 200 },
                });
                const annotation = addAnnotation(modeler, {
                    point: { x: 500, y: 200 },
                    pickedColor: annotationColor,
                });
                // An annotation target gets a CONNECTION, not an ACTIVITY.
                const connection = connect(
                    modeler,
                    workObject,
                    annotation,
                    ElementType.ANNOTATION_LINK,
                )!;
                connection.businessObject.pickedColor = connectionColor;
                expect(annotation.incoming[0]).toBe(connection);

                changeColor(annotation, "#123456");
                expect(annotation.businessObject.pickedColor).toBe("#123456");
                expect(connection.businessObject.pickedColor).toBe("#123456");

                modeler.commandStack.undo();
                expect(annotation.businessObject.pickedColor).toBe(
                    annotationColor,
                );
                expect(connection.businessObject.pickedColor).toBe(
                    connectionColor,
                );

                modeler.commandStack.redo();
                expect(annotation.businessObject.pickedColor).toBe("#123456");
                expect(connection.businessObject.pickedColor).toBe("#123456");

                modeler.commandStack.undo();
                expect(annotation.businessObject.pickedColor).toBe(
                    annotationColor,
                );
                expect(connection.businessObject.pickedColor).toBe(
                    connectionColor,
                );
            });
        }

        it("recolours and restores an annotation without a connection", () => {
            modeler = createTestModeler();
            const annotation = addAnnotation(modeler, {
                pickedColor: "#111111",
            });

            changeColor(annotation, "#123456");
            expect(annotation.businessObject.pickedColor).toBe("#123456");

            modeler.commandStack.undo();
            expect(annotation.businessObject.pickedColor).toBe("#111111");

            modeler.commandStack.redo();
            expect(annotation.businessObject.pickedColor).toBe("#123456");

            modeler.commandStack.undo();
            expect(annotation.businessObject.pickedColor).toBe("#111111");
        });
    });

    describe("activity.directionChange", () => {
        /** Mirrors DomainStoryContextPadProvider.changeDirection. */
        function changeDirection(activity: Connection) {
            modeler!.commandStack.execute("activity.directionChange", {
                businessObject: activity.businessObject,
                element: activity,
            });
        }

        it("swaps both ends, reverses the waypoints and drops the number", () => {
            modeler = createTestModeler();
            const actor = addActor(modeler, { point: { x: 150, y: 200 } });
            const workObject = addWorkObject(modeler, {
                point: { x: 550, y: 200 },
            });
            const activity = connect(modeler, actor, workObject)!;
            const waypointsBefore = activity.waypoints.map((point) => ({
                x: point.x,
                y: point.y,
            }));
            // Minted by the `connection.create` interceptor (ADR ARC-4).
            expect(activity.businessObject.number).toBe(1);

            // After the swap the source is a work object, so no number.
            changeDirection(activity);

            expect(activity.source).toBe(workObject);
            expect(activity.target).toBe(actor);
            expect(
                activity.waypoints.map((point) => ({
                    x: point.x,
                    y: point.y,
                })),
            ).toEqual([...waypointsBefore].reverse());
            expect(savedRecord(modeler, activity.id)).toMatchObject({
                source: workObject.id,
                target: actor.id,
                waypoints: [...waypointsBefore]
                    .reverse()
                    .map((point) => expect.objectContaining(point)),
            });
            // `null`, never `0`, so the export writes `"number": null`.
            expect(activity.businessObject.number).toBeNull();
        });

        it("mints the lowest free sequence number when the swap makes an actor the source", () => {
            modeler = createTestModeler();
            const actor = addActor(modeler, { point: { x: 150, y: 200 } });
            const workObject = addWorkObject(modeler, {
                point: { x: 550, y: 200 },
            });
            const otherWorkObject = addWorkObject(modeler, {
                point: { x: 550, y: 400 },
            });
            // Occupies 1, so the swap visibly mints the next one.
            connect(modeler, actor, otherWorkObject);
            const activity = connect(modeler, workObject, actor)!;
            expect(activity.businessObject.number).toBeNull();

            changeDirection(activity);

            expect(activity.source).toBe(actor);
            expect(savedRecord(modeler, activity.id)["source"]).toBe(actor.id);
            expect(activity.businessObject.number).toBe(2);
        });

        it("undo restores ends, waypoints, name and number together", () => {
            modeler = createTestModeler();
            const actor = addActor(modeler, { point: { x: 150, y: 200 } });
            const workObject = addWorkObject(modeler, {
                point: { x: 550, y: 200 },
            });
            const activity = connect(modeler, actor, workObject)!;
            modeler.modeling.updateLabel(activity, "orders");
            const waypointsBefore = activity.waypoints.map((point) => ({
                x: point.x,
                y: point.y,
            }));
            // Read after the rename: renaming must not touch the number.
            const numberBefore = activity.businessObject.number;
            expect(numberBefore).toBe(1);

            changeDirection(activity);
            modeler.commandStack.undo();

            expect(activity.source).toBe(actor);
            expect(activity.target).toBe(workObject);
            expect(
                activity.waypoints.map((point) => ({
                    x: point.x,
                    y: point.y,
                })),
            ).toEqual(waypointsBefore);
            expect(savedRecord(modeler, activity.id)).toMatchObject({
                source: actor.id,
                target: workObject.id,
                waypoints: waypointsBefore.map((point) =>
                    expect.objectContaining(point),
                ),
            });
            expect(activity.businessObject.number).toBe(numberBefore);
            expect(activity.businessObject.name).toBe("orders");
        });
    });
});
