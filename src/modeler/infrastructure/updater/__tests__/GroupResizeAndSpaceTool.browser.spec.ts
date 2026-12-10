import "diagram-js/assets/diagram-js.css";
import "../../../../styles.scss";

import { afterEach, describe, expect, it } from "vitest";
import type Selection from "diagram-js/lib/features/selection/Selection";
import type { Element, Shape } from "diagram-js/lib/model/Types";
import type { Point } from "diagram-js/lib/util/Types";

import {
    createTestModeler,
    type TestModeler,
} from "../../../../__tests__/helpers/createTestModeler";
import {
    centreOf,
    clickOn,
    clientPointOf,
    pressOn,
} from "../../../../__tests__/helpers/pointer";
import {
    addActor,
    addGroup,
    addWorkObject,
} from "../../../../__tests__/helpers/storyBuilder";
import type { DomainStoryExportService } from "../../../../story/service";

/**
 * Which elements a group holds as members after the user resizes it by a
 * handle or moves and widens it with the space tool. Both gestures run
 * through diagram-js's own pointer handling, so the group's minimum size,
 * the elements the space tool picks and the order of its nested commands are
 * the ones a user gets.
 *
 * Browser tier (ADR TST-2): the gestures press real resize handles and the
 * canvas, and every element is drawn with `canvas.addShape`.
 */

/** Distance of a drag, in canvas units; the canvas starts unzoomed. */
const DRAG = 100;
/** Past Dragging's threshold of 5 px, so the drag has started. */
const PAST_THRESHOLD = 20;

interface Box {
    x: number;
    y: number;
    width: number;
    height: number;
}

let modeler: TestModeler | undefined;

afterEach(() => {
    modeler?.cleanup();
    modeler = undefined;
});

function boxOf(element: Shape): Box {
    return {
        x: element.x,
        y: element.y,
        width: element.width,
        height: element.height,
    };
}

function moved(box: Box, by: Point): Box {
    return { ...box, x: box.x + by.x, y: box.y + by.y };
}

function lies(inner: Box, outer: Box): boolean {
    return (
        inner.x >= outer.x &&
        inner.y >= outer.y &&
        inner.x + inner.width <= outer.x + outer.width &&
        inner.y + inner.height <= outer.y + outer.height
    );
}

/** The group the story document names for the element, if any. */
function exportedGroupOf(booted: TestModeler, element: Element) {
    const elementRecords = booted
        .get<DomainStoryExportService>("domainStoryExportService")
        .createDocument().domainStory.businessObjects as readonly {
        id: string;
        parent?: string;
    }[];
    return elementRecords.find((record) => record.id === element.id)?.parent;
}

/**
 * Whether the group or the element is drawn first. diagram-js keeps children
 * in drawing order, and the space tool moves elements in that order.
 */
type DrawingOrder = "group first" | "element first";

function drawInOrder(
    drawingOrder: DrawingOrder,
    drawGroup: () => Shape,
    drawElement: () => Shape,
): { group: Shape; element: Shape } {
    if (drawingOrder === "group first") {
        const group = drawGroup();
        return { group, element: drawElement() };
    }
    const element = drawElement();
    return { group: drawGroup(), element };
}

function addMember(booted: TestModeler, group: Shape, member: Shape): void {
    booted.modeling.moveElements([member], { x: 0, y: 0 }, group);
    expect(member.parent).toBe(group);
}

/** Drags the group's south-east resize handle by `by` and drops it. */
function dragSouthEastHandle(booted: TestModeler, group: Shape, by: Point) {
    booted.get<Selection>("selection").select(group);
    const handle = booted.container.querySelector(
        `.djs-resizer-${group.id}.djs-resizer-se .djs-resizer-hit`,
    )!;
    const at = centreOf(handle);
    const drag = pressOn(handle, at);
    drag.moveTo({
        clientX: at.clientX + Math.sign(by.x) * PAST_THRESHOLD,
        clientY: at.clientY + Math.sign(by.y) * PAST_THRESHOLD,
    });
    drag.moveTo({ clientX: at.clientX + by.x, clientY: at.clientY + by.y });
    drag.release();
}

/**
 * Arms the space tool from the palette and drags it by `by` along the x axis
 * from a line at `lineX`, pressed on empty canvas above every element. A drag
 * to the east adds space and a drag to the west removes it; either way the
 * space tool moves the elements east of the line.
 */
function dragSpaceTool(booted: TestModeler, lineX: number, by: number): void {
    const background = booted.elementRegistry.getGraphics(booted.root);
    const start = clientPointOf(booted.canvas, { x: lineX, y: 50 });
    const armed = clickOn(
        booted.container.querySelector(
            '.djs-palette [data-action="space-tool"]',
        )!,
    );
    armed.moveTo(start, background);

    const drag = pressOn(background, start);
    drag.moveTo(
        clientPointOf(booted.canvas, {
            x: lineX + Math.sign(by) * PAST_THRESHOLD,
            y: 50,
        }),
        background,
    );
    drag.moveTo(
        clientPointOf(booted.canvas, { x: lineX + by, y: 50 }),
        background,
    );
    drag.release();
}

/** Adds space with the space tool: a drag to the east by `DRAG`. */
function addSpaceEastOf(booted: TestModeler, lineX: number): void {
    dragSpaceTool(booted, lineX, DRAG);
}

/** Removes space with the space tool: a drag to the west by `DRAG`. */
function removeSpaceEastOf(booted: TestModeler, lineX: number): void {
    dragSpaceTool(booted, lineX, -DRAG);
}

describe("shrinking a group by its resize handle", () => {
    it("stops at its members, which stay inside and stay members", () => {
        modeler = createTestModeler();
        const group = addGroup(modeler, {
            point: { x: 300, y: 300 },
            width: 200,
            height: 200,
        });
        const member = addActor(modeler, { point: { x: 300, y: 300 } });
        addMember(modeler, group, member);
        const groupBefore = boxOf(group);
        const memberBefore = boxOf(member);

        // Far enough that the group would end above and left of the member.
        dragSouthEastHandle(modeler, group, { x: -180, y: -180 });

        expect(group.width).toBeLessThan(groupBefore.width);
        expect(group.height).toBeLessThan(groupBefore.height);
        expect(boxOf(member)).toEqual(memberBefore);
        expect(lies(boxOf(member), boxOf(group))).toBe(true);
        expect(member.parent).toBe(group);
        expect(exportedGroupOf(modeler, member)).toBe(group.id);
    });

    it("takes in an element on the background that the smaller group still covers, in one undo step", () => {
        modeler = createTestModeler();
        const group = addGroup(modeler, {
            point: { x: 300, y: 300 },
            width: 200,
            height: 200,
        });
        // Drawn after the group, so it lies inside it without being a member.
        const covered = addWorkObject(modeler, { point: { x: 260, y: 260 } });
        expect(covered.parent).toBe(modeler.root);
        const groupBefore = boxOf(group);

        dragSouthEastHandle(modeler, group, { x: -40, y: -40 });

        expect(boxOf(group)).toEqual({
            ...groupBefore,
            width: groupBefore.width - 40,
            height: groupBefore.height - 40,
        });
        expect(covered.parent).toBe(group);
        expect(exportedGroupOf(modeler, covered)).toBe(group.id);

        modeler.commandStack.undo();

        expect(boxOf(group)).toEqual(groupBefore);
        expect(covered.parent).toBe(modeler.root);
        expect(exportedGroupOf(modeler, covered)).toBeUndefined();
    });

    it("leaves an element on the background that the smaller group no longer covers", () => {
        modeler = createTestModeler();
        const group = addGroup(modeler, {
            point: { x: 300, y: 300 },
            width: 200,
            height: 200,
        });
        // Top-left corner at (352, 352), inside the group before the shrink.
        const uncovered = addWorkObject(modeler, {
            point: { x: 390, y: 390 },
        });
        expect(uncovered.parent).toBe(modeler.root);

        // The group's south-east corner goes from (400, 400) to (340, 340).
        dragSouthEastHandle(modeler, group, { x: -60, y: -60 });

        expect(group.width).toBe(140);
        expect(group.height).toBe(140);
        expect(uncovered.parent).toBe(modeler.root);
        expect(exportedGroupOf(modeler, uncovered)).toBeUndefined();
    });
});

describe("the space tool and groups", () => {
    it("moves a group with its members, which stay members", () => {
        modeler = createTestModeler();
        const group = addGroup(modeler, {
            point: { x: 300, y: 300 },
            width: 200,
            height: 200,
        });
        const actor = addActor(modeler, { point: { x: 260, y: 300 } });
        const workObject = addWorkObject(modeler, {
            point: { x: 350, y: 300 },
        });
        addMember(modeler, group, actor);
        addMember(modeler, group, workObject);
        const before = [group, actor, workObject].map(boxOf);

        addSpaceEastOf(modeler, 100);

        expect([group, actor, workObject].map(boxOf)).toEqual(
            before.map((box) => moved(box, { x: DRAG, y: 0 })),
        );
        expect(actor.parent).toBe(group);
        expect(workObject.parent).toBe(group);
        expect(exportedGroupOf(modeler, actor)).toBe(group.id);
        expect(exportedGroupOf(modeler, workObject)).toBe(group.id);
    });

    it("widens a group the line crosses and keeps its members on both sides of the line", () => {
        modeler = createTestModeler();
        // Spans x 200 to 400; the line runs at x 300.
        const group = addGroup(modeler, {
            point: { x: 300, y: 300 },
            width: 200,
            height: 200,
        });
        const westOfLine = addActor(modeler, { point: { x: 250, y: 300 } });
        const eastOfLine = addWorkObject(modeler, {
            point: { x: 360, y: 300 },
        });
        addMember(modeler, group, westOfLine);
        addMember(modeler, group, eastOfLine);
        const groupBefore = boxOf(group);
        const westBefore = boxOf(westOfLine);
        const eastBefore = boxOf(eastOfLine);

        addSpaceEastOf(modeler, 300);

        expect(boxOf(group)).toEqual({
            ...groupBefore,
            width: groupBefore.width + DRAG,
        });
        expect(boxOf(westOfLine)).toEqual(westBefore);
        expect(boxOf(eastOfLine)).toEqual(moved(eastBefore, { x: DRAG, y: 0 }));
        expect(westOfLine.parent).toBe(group);
        expect(eastOfLine.parent).toBe(group);
        expect(exportedGroupOf(modeler, westOfLine)).toBe(group.id);
        expect(exportedGroupOf(modeler, eastOfLine)).toBe(group.id);
    });

    it("leaves an element beyond a group it widens on the background, in one undo step", () => {
        modeler = createTestModeler();
        const group = addGroup(modeler, {
            point: { x: 300, y: 300 },
            width: 200,
            height: 200,
        });
        // Top-left corner at (422, 262), just east of the group's edge.
        const beyond = addWorkObject(modeler, { point: { x: 460, y: 300 } });
        const groupBefore = boxOf(group);
        const beyondBefore = boxOf(beyond);

        addSpaceEastOf(modeler, 300);

        expect(boxOf(group).width).toBe(groupBefore.width + DRAG);
        expect(boxOf(beyond)).toEqual(moved(beyondBefore, { x: DRAG, y: 0 }));
        expect(beyond.parent).toBe(modeler.root);
        expect(exportedGroupOf(modeler, beyond)).toBeUndefined();

        modeler.commandStack.undo();

        expect(boxOf(group)).toEqual(groupBefore);
        expect(boxOf(beyond)).toEqual(beyondBefore);
    });

    function addGroupAndElementBeside(
        booted: TestModeler,
        drawingOrder: DrawingOrder,
    ): { group: Shape; beside: Shape } {
        const { group, element } = drawInOrder(
            drawingOrder,
            () =>
                addGroup(booted, {
                    point: { x: 300, y: 300 },
                    width: 200,
                    height: 200,
                }),
            // Top-left corner at (422, 262), just east of the group's edge.
            () => addWorkObject(booted, { point: { x: 460, y: 300 } }),
        );
        return { group, beside: element };
    }

    it.each<DrawingOrder>(["group first", "element first"])(
        "moves an element beside a group together with it and leaves it on the background (%s)",
        (drawingOrder) => {
            modeler = createTestModeler();
            const { group, beside } = addGroupAndElementBeside(
                modeler,
                drawingOrder,
            );
            const groupBefore = boxOf(group);
            const besideBefore = boxOf(beside);

            addSpaceEastOf(modeler, 100);

            expect(boxOf(group)).toEqual(moved(groupBefore, { x: DRAG, y: 0 }));
            expect(boxOf(beside)).toEqual(
                moved(besideBefore, { x: DRAG, y: 0 }),
            );
            expect(beside.parent).toBe(modeler.root);
            expect(exportedGroupOf(modeler, beside)).toBeUndefined();
        },
    );

    it("keeps the element beside a moved group on the background through undo and redo", () => {
        modeler = createTestModeler();
        const { group, beside } = addGroupAndElementBeside(
            modeler,
            "group first",
        );
        const groupBefore = boxOf(group);
        const besideBefore = boxOf(beside);

        addSpaceEastOf(modeler, 100);
        modeler.commandStack.undo();

        expect(boxOf(group)).toEqual(groupBefore);
        expect(boxOf(beside)).toEqual(besideBefore);
        expect(beside.parent).toBe(modeler.root);
        expect(exportedGroupOf(modeler, beside)).toBeUndefined();

        modeler.commandStack.redo();

        expect(boxOf(group)).toEqual(moved(groupBefore, { x: DRAG, y: 0 }));
        expect(boxOf(beside)).toEqual(moved(besideBefore, { x: DRAG, y: 0 }));
        expect(beside.parent).toBe(modeler.root);
        expect(exportedGroupOf(modeler, beside)).toBeUndefined();
    });

    it("keeps a member of an outer group out of an inner group that it lies beside", () => {
        modeler = createTestModeler();
        // Spans x 150 to 450.
        const outer = addGroup(modeler, {
            point: { x: 300, y: 300 },
            width: 300,
            height: 300,
        });
        // Spans x 210 to 310.
        const inner = addGroup(modeler, {
            point: { x: 260, y: 300 },
            width: 100,
            height: 100,
        });
        addMember(modeler, outer, inner);
        // Drawn after the inner group; top-left corner at (320, 262), just
        // east of the inner group's edge.
        const member = addWorkObject(modeler, { point: { x: 358, y: 300 } });
        addMember(modeler, outer, member);
        const before = [outer, inner, member].map(boxOf);

        addSpaceEastOf(modeler, 100);

        expect([outer, inner, member].map(boxOf)).toEqual(
            before.map((box) => moved(box, { x: DRAG, y: 0 })),
        );
        expect(inner.parent).toBe(outer);
        expect(member.parent).toBe(outer);
        expect(exportedGroupOf(modeler, inner)).toBe(outer.id);
        expect(exportedGroupOf(modeler, member)).toBe(outer.id);
    });

    it.each<DrawingOrder>(["group first", "element first"])(
        "makes an element a member of a group it moves over, in one undo step (%s)",
        (drawingOrder) => {
            modeler = createTestModeler();
            const booted = modeler;
            const { group: movedGroup, element: covered } = drawInOrder(
                drawingOrder,
                // Spans x 200 to 400 and moves to x 100 to 300.
                () =>
                    addGroup(booted, {
                        point: { x: 300, y: 300 },
                        width: 200,
                        height: 200,
                    }),
                // Top-left corner at (112, 262), west of the line, so it stays.
                () => addWorkObject(booted, { point: { x: 150, y: 300 } }),
            );
            expect(covered.parent).toBe(modeler.root);
            const groupBefore = boxOf(movedGroup);
            const coveredBefore = boxOf(covered);

            removeSpaceEastOf(modeler, 195);

            expect(boxOf(movedGroup)).toEqual(
                moved(groupBefore, { x: -DRAG, y: 0 }),
            );
            expect(boxOf(covered)).toEqual(coveredBefore);
            expect(covered.parent).toBe(movedGroup);
            expect(exportedGroupOf(modeler, covered)).toBe(movedGroup.id);

            modeler.commandStack.undo();

            expect(boxOf(movedGroup)).toEqual(groupBefore);
            expect(covered.parent).toBe(modeler.root);
            expect(exportedGroupOf(modeler, covered)).toBeUndefined();
        },
    );

    it.each<DrawingOrder>(["group first", "element first"])(
        "makes an element a member of a group it moves into, in one undo step (%s)",
        (drawingOrder) => {
            modeler = createTestModeler();
            const booted = modeler;
            const { group: stationary, element: arriving } = drawInOrder(
                drawingOrder,
                // Spans x 100 to 300, west of the line, so it stays.
                () =>
                    addGroup(booted, {
                        point: { x: 200, y: 300 },
                        width: 200,
                        height: 200,
                    }),
                // Top-left corner at (322, 262); it moves to (222, 262).
                () => addWorkObject(booted, { point: { x: 360, y: 300 } }),
            );
            expect(arriving.parent).toBe(modeler.root);
            const groupBefore = boxOf(stationary);
            const arrivingBefore = boxOf(arriving);

            removeSpaceEastOf(modeler, 310);

            expect(boxOf(stationary)).toEqual(groupBefore);
            expect(boxOf(arriving)).toEqual(
                moved(arrivingBefore, { x: -DRAG, y: 0 }),
            );
            expect(arriving.parent).toBe(stationary);
            expect(exportedGroupOf(modeler, arriving)).toBe(stationary.id);

            modeler.commandStack.undo();

            expect(boxOf(arriving)).toEqual(arrivingBefore);
            expect(arriving.parent).toBe(modeler.root);
            expect(exportedGroupOf(modeler, arriving)).toBeUndefined();
        },
    );
});
