import { afterEach, describe, expect, it } from "vitest";

import {
    createTestModeler,
    type TestModeler,
} from "../../../../__tests__/helpers/createTestModeler";
import {
    addActor,
    addGroup,
    addWorkObject,
    connect,
} from "../../../../__tests__/helpers/storyBuilder";

/**
 * How removing a group lifts its members out, through the real commandStack
 * (ADR EDT-6): `GroupTree` names the members a removal keeps and
 * `DomainStoryUpdater` lifts them. Their containment, geometry and export
 * fields must survive the removal and its undo.
 *
 * Browser tier (ADR TST-2): `canvas.addShape` reaches
 * `SVGSVGElement.createSVGTransform`, which jsdom does not implement.
 */
describe("group member keeping (browser)", () => {
    let modeler: TestModeler | undefined;

    afterEach(() => {
        modeler?.cleanup();
        modeler = undefined;
    });

    describe("removing a group", () => {
        it("lifts the members onto the background", () => {
            modeler = createTestModeler();
            const group = addGroup(modeler, { point: { x: 400, y: 300 } });
            const actor = addActor(modeler, { point: { x: 400, y: 300 } });
            modeler.modeling.moveElements([actor], { x: 0, y: 0 }, group);
            expect(actor.parent).toBe(group);

            modeler.modeling.removeElements([group]);

            expect(actor.parent).toBe(modeler.root);
            expect(modeler.elementRegistry.get(actor.id)).toBe(actor);
            expect(group.children).not.toContain(actor);
            // A stale `parent: <deletedGroupId>` would survive into the export.
            expect(actor.businessObject.parent).toBeUndefined();
        });

        it("keeps the members and restores them in one undo step", () => {
            modeler = createTestModeler();
            const group = addGroup(modeler, { point: { x: 400, y: 300 } });
            const actor = addActor(modeler, { point: { x: 400, y: 300 } });
            const workObject = addWorkObject(modeler, {
                point: { x: 460, y: 340 },
            });
            modeler.modeling.moveElements(
                [actor, workObject],
                { x: 0, y: 0 },
                group,
            );

            // Nested commands share one action id, so a single undo must
            // restore everything.
            modeler.modeling.removeElements([group]);

            expect(modeler.elementRegistry.get(group.id)).toBeUndefined();
            expect(modeler.elementRegistry.get(actor.id)).toBe(actor);
            expect(modeler.elementRegistry.get(workObject.id)).toBe(workObject);
            expect(actor.parent).toBe(modeler.root);
            expect(workObject.parent).toBe(modeler.root);

            modeler.commandStack.undo();

            expect(modeler.elementRegistry.get(group.id)).toBe(group);
            expect(actor.parent).toBe(group);
            expect(workObject.parent).toBe(group);
            expect(group.children).toContain(actor);
            expect(group.children).toContain(workObject);
        });

        /** Otherwise the next export drops containment the user never removed. */
        it("undo puts the members back into the restored group", () => {
            modeler = createTestModeler();
            const group = addGroup(modeler, { point: { x: 400, y: 300 } });
            const actor = addActor(modeler, { point: { x: 400, y: 300 } });
            modeler.modeling.moveElements([actor], { x: 0, y: 0 }, group);

            modeler.modeling.removeElements([group]);

            modeler.commandStack.undo();

            expect(actor.parent).toBe(group);
            expect(group.children).toContain(actor);
            // The export reads this field, not the live parent reference.
            expect(actor.businessObject.parent).toBe(group.id);
        });

        it("keeps an activity's bendpoints when its source is lifted out", () => {
            modeler = createTestModeler();
            const group = addGroup(modeler, { point: { x: 400, y: 300 } });
            const actor = addActor(modeler, { point: { x: 400, y: 300 } });
            const workObject = addWorkObject(modeler, {
                point: { x: 900, y: 300 },
            });
            modeler.modeling.moveElements([actor], { x: 0, y: 0 }, group);
            const activity = connect(modeler, actor, workObject)!;
            // With one endpoint moving, `BaseLayouter` would re-layout the
            // activity to two points; the member lift passes `layout: false`.
            modeler.modeling.updateWaypoints(activity, [
                { x: activity.waypoints[0].x, y: activity.waypoints[0].y },
                { x: 650, y: 500 },
                {
                    x: activity.waypoints[activity.waypoints.length - 1].x,
                    y: activity.waypoints[activity.waypoints.length - 1].y,
                },
            ]);
            const waypointsBefore = activity.waypoints.map((point) => ({
                x: point.x,
                y: point.y,
            }));
            expect(waypointsBefore).toHaveLength(3);

            modeler.modeling.removeElements([group]);

            expect(
                activity.waypoints.map((point) => ({
                    x: point.x,
                    y: point.y,
                })),
            ).toEqual(waypointsBefore);
            expect(
                activity.businessObject.waypoints.map(
                    (point: { x: number; y: number }) => ({
                        x: point.x,
                        y: point.y,
                    }),
                ),
            ).toEqual(waypointsBefore);
        });

        it("keeps an activity that lies in the group being removed", () => {
            modeler = createTestModeler();
            const group = addGroup(modeler, { point: { x: 400, y: 300 } });
            const actor = addActor(modeler, { point: { x: 400, y: 300 } });
            const workObject = addWorkObject(modeler, {
                point: { x: 900, y: 300 },
            });
            modeler.modeling.moveElements([actor], { x: 0, y: 0 }, group);
            const activity = connect(modeler, actor, workObject)!;

            // `Modeling.connect` parents a connection to `source.parent`, and
            // `DeleteShapeHandler.preExecute` deletes children.
            expect(activity.parent).toBe(group);

            modeler.modeling.removeElements([group]);

            expect(modeler.elementRegistry.get(activity.id)).toBe(activity);
            expect(activity.parent).toBe(modeler.root);
        });

        /** `recurse: false` keeps `MoveShapeHandler` out of the nested group. */
        it("lifts out a nested group with its own members intact", () => {
            modeler = createTestModeler();
            const actor = addActor(modeler, { point: { x: 400, y: 300 } });
            const nestedGroup = addGroup(modeler, {
                point: { x: 400, y: 300 },
                width: 120,
                height: 100,
            });
            const group = addGroup(modeler, { point: { x: 400, y: 300 } });
            expect(nestedGroup.children).toContain(actor);
            expect(group.children).toContain(nestedGroup);

            modeler.modeling.removeElements([group]);

            expect(modeler.elementRegistry.get(group.id)).toBeUndefined();
            expect(nestedGroup.parent).toBe(modeler.root);
            expect(actor.parent).toBe(nestedGroup);
        });

        it("does not put a shape on the background into the nested group it uncovers", () => {
            modeler = createTestModeler();
            const group = addGroup(modeler, { point: { x: 400, y: 300 } });
            const nestedGroup = addGroup(modeler, {
                point: { x: 400, y: 300 },
                width: 120,
                height: 100,
            });
            // A new group only adopts what it is drawn over; the nudge makes the
            // outer group take in the inner one.
            modeler.modeling.moveElements([group], { x: 0, y: 0 });
            expect(nestedGroup.parent).toBe(group);

            // Inside the nested group's box, but creating a shape does not adopt it.
            const actor = addActor(modeler, { point: { x: 400, y: 300 } });
            expect(actor.parent).toBe(modeler.root);

            modeler.modeling.removeElements([group]);

            // Lifting the nested group must not make it take in the actor in its box.
            expect(actor.parent).toBe(modeler.root);
            expect(nestedGroup.children).not.toContain(actor);

            modeler.commandStack.undo();

            expect(nestedGroup.parent).toBe(group);
        });
    });
});
