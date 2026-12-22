import "diagram-js/assets/diagram-js.css";
import "../../../../styles.scss";

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type CommandStack from "diagram-js/lib/command/CommandStack";
import type Selection from "diagram-js/lib/features/selection/Selection";
import type { Connection, Shape } from "diagram-js/lib/model/Types";
import type { Point } from "diagram-js/lib/util/Types";

import {
    createTestModeler,
    type TestModeler,
} from "../../../../__tests__/helpers/createTestModeler";
import {
    clientPointOf,
    pressOn,
    type ClientPoint,
} from "../../../../__tests__/helpers/pointer";
import {
    addActor,
    addWorkObject,
    connect,
} from "../../../../__tests__/helpers/storyBuilder";
import { BendpointHandles } from "../BendpointHandles";

/**
 * The bendpoint handles of an activity behave as diagram-js's own: they
 * appear on hover and for a selected activity, move a bendpoint or a
 * segment, follow a new id and leave with their activity. Browser tier
 * (ADR TST-2): every case draws activities with `canvas.addConnection` and
 * drives diagram-js's own pointer handling with DOM events.
 */

let modeler: TestModeler;

beforeEach(() => {
    modeler = createTestModeler();
});

afterEach(() => {
    modeler.cleanup();
});

/** An actor at (200, 200) writes a work object at (450, 200) or lower. */
function anActivity(y = 200): Connection {
    const actor = addActor(modeler, { point: { x: 200, y } });
    const workObject = addWorkObject(modeler, { point: { x: 450, y } });
    return connect(modeler, actor, workObject)!;
}

function containers(): SVGElement[] {
    return [
        ...modeler.canvas
            .getLayer("overlays")
            .querySelectorAll<SVGElement>(".djs-bendpoints"),
    ];
}

function onlyContainer(): SVGElement {
    const all = containers();
    expect(all).toHaveLength(1);
    return all[0];
}

function hitOf(element: Shape | Connection): Element {
    return modeler.elementRegistry
        .getGraphics(element)
        .querySelector(".djs-hit")!;
}

function canvasPoint(point: Point): ClientPoint {
    return clientPointOf(modeler.canvas, point);
}

function pointer(type: string, target: Element, at: ClientPoint): void {
    target.dispatchEvent(
        new MouseEvent(type, { bubbles: true, cancelable: true, ...at }),
    );
}

function hover(connection: Connection, at = canvasPoint(midOf(connection))) {
    pointer("mouseover", hitOf(connection), at);
}

function leave(connection: Connection) {
    pointer("mouseout", hitOf(connection), canvasPoint({ x: 0, y: 0 }));
}

function midOf(connection: Connection): Point {
    const [start, end] = connection.waypoints;
    return { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
}

/** The handles of a container: one per waypoint and the floating one. */
function bendpointsIn(container: SVGElement): number {
    return container.querySelectorAll(".djs-bendpoint").length;
}

function dragOn(connection: Connection, from: Point, by: Point): void {
    const start = canvasPoint(from);
    const pointerDown = pressOn(hitOf(connection), start);
    const step = (fraction: number) => ({
        clientX: start.clientX + by.x * fraction,
        clientY: start.clientY + by.y * fraction,
    });
    pointerDown.moveTo(step(0.5));
    pointerDown.moveTo(step(1));
    pointerDown.release();
}

describe("the bendpoint handles of an activity", () => {
    it("are the core's own service, not diagram-js's", () => {
        expect(modeler.get("bendpoints")).toBeInstanceOf(BendpointHandles);
    });

    it("appear on hover, one per waypoint and a floating one", () => {
        const activity = anActivity();
        expect(containers()).toEqual([]);

        hover(activity);

        const container = onlyContainer();
        expect(container.getAttribute("data-element-id")).toBe(activity.id);
        expect(container.classList.contains("hover")).toBe(true);
        expect(bendpointsIn(container)).toBe(activity.waypoints.length + 1);
    });

    it("appear on a pointer move that no hover came before", () => {
        const first = anActivity(200);
        const second = anActivity(400);
        const selection = modeler.get<Selection>("selection");
        selection.select([first.source!, first, second]);

        pointer("mousemove", hitOf(second), canvasPoint(midOf(second)));

        const container = onlyContainer();
        expect(bendpointsIn(container)).toBe(second.waypoints.length + 1);
        expect(container.classList.contains("selected")).toBe(true);
    });

    it("are reported as null while they are not drawn, as diagram-js reports them", () => {
        const activity = anActivity();
        const bendpoints = modeler.get<BendpointHandles>("bendpoints");

        expect(bendpoints.getBendpointsContainer(activity)).toBeNull();
    });

    it("lose the hover marker and hide the floating bendpoint when the pointer leaves", () => {
        const activity = anActivity();
        hover(activity);
        pointer("mousemove", hitOf(activity), canvasPoint(midOf(activity)));
        const floating = onlyContainer().querySelector(".floating")!;
        expect(floating.classList.contains("positioned")).toBe(true);

        leave(activity);

        expect(onlyContainer().classList.contains("hover")).toBe(false);
        expect(floating.classList.contains("positioned")).toBe(false);
    });

    it("appear for an activity selected alone, marked as selected until it is deselected", () => {
        const activity = anActivity();
        const selection = modeler.get<Selection>("selection");

        selection.select(activity);
        expect(onlyContainer().classList.contains("selected")).toBe(true);

        selection.select([]);
        expect(onlyContainer().classList.contains("selected")).toBe(false);
    });

    it("are not drawn for the activities of a multi-selection until the pointer reaches one", () => {
        const first = anActivity(200);
        const second = anActivity(400);
        const selection = modeler.get<Selection>("selection");

        selection.select([first.source!, first, second]);
        expect(containers()).toEqual([]);

        hover(second);
        const container = onlyContainer();
        expect(container.getAttribute("data-element-id")).toBe(second.id);
        expect(container.classList.contains("selected")).toBe(true);
    });

    it("drop a marker that was removed before they were drawn", () => {
        const first = anActivity(200);
        const second = anActivity(400);
        const selection = modeler.get<Selection>("selection");
        selection.select([first.source!, first, second]);
        selection.select([]);

        hover(second);

        expect(onlyContainer().classList.contains("selected")).toBe(false);
    });

    it("insert a bendpoint where the user drags the activity outside its middle", () => {
        const activity = anActivity();
        const [start, end] = activity.waypoints;
        const nearStart = { x: start.x + (end.x - start.x) / 8, y: start.y };
        hover(activity, canvasPoint(nearStart));

        dragOn(activity, nearStart, { x: 0, y: 80 });

        expect(activity.waypoints).toHaveLength(3);
        expect(activity.waypoints[1].y).toBeGreaterThan(start.y + 40);
        expect(bendpointsIn(onlyContainer())).toBe(4);
    });

    it("move the whole segment where the user drags the middle of an aligned one", () => {
        const activity = anActivity();
        const mid = midOf(activity);
        hover(activity);

        dragOn(activity, mid, { x: 0, y: 30 });

        const moved = activity.waypoints.filter(({ y }) => y > mid.y + 20);
        expect(moved.length).toBeGreaterThanOrEqual(2);
    });

    it("follow a new id of their activity", () => {
        const activity = anActivity();
        hover(activity);

        modeler.elementRegistry.updateId(activity, "renamed_activity");
        hover(activity);

        expect(onlyContainer().getAttribute("data-element-id")).toBe(
            "renamed_activity",
        );
    });

    it("keep the markers of an activity whose id changed before they were drawn", () => {
        const first = anActivity(200);
        const second = anActivity(400);
        modeler
            .get<Selection>("selection")
            .select([first.source!, first, second]);

        modeler.elementRegistry.updateId(second, "renamed_activity");
        hover(second);

        const container = onlyContainer();
        expect(container.getAttribute("data-element-id")).toBe(
            "renamed_activity",
        );
        expect(container.classList.contains("selected")).toBe(true);
    });

    it("are redrawn when their activity's waypoints change", () => {
        const activity = anActivity();
        hover(activity);
        const [start, end] = activity.waypoints;

        modeler.modeling.updateWaypoints(activity, [
            start,
            { x: start.x + 50, y: start.y + 60 },
            end,
        ]);

        expect(bendpointsIn(onlyContainer())).toBe(4);
    });

    it("leave with their activity and come back with its undo", () => {
        const activity = anActivity();
        hover(activity);

        modeler.modeling.removeConnection(activity);
        expect(containers()).toEqual([]);

        modeler.get<CommandStack>("commandStack").undo();
        hover(activity);
        expect(onlyContainer().getAttribute("data-element-id")).toBe(
            activity.id,
        );
    });
});
