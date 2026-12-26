import { afterEach, describe, expect, it } from "vitest";
import type CommandStack from "diagram-js/lib/command/CommandStack";
import type Canvas from "diagram-js/lib/core/Canvas";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type EventBus from "diagram-js/lib/core/EventBus";
import type { Point } from "diagram-js/lib/util/Types";

import {
    createTestDiagram,
    type TestDiagram,
} from "../../../../__tests__/helpers/createTestDiagram";
import { importFixture } from "../../../../__tests__/helpers/importFixture";
import { expectUndoRedoSymmetry } from "../../../../__tests__/helpers/undoRedoSymmetry";
import type { DomainStoryDocument } from "../../../../story/domain/DomainStoryDocument";
import { ElementType } from "../../../../story/domain/elementTypes";

/**
 * Aligning the story to the origin (ADR EDT-1): how far it moves, that it is
 * one undo step, and that the story stays where the user sees it.
 *
 * Browser tier (ADR TST-2): a story import and the move draw on the canvas,
 * and the bounds of the content come from the browser's layout.
 */

/** The alignment moves the content's top left corner here. */
const OFFSET = { x: 150, y: 75 };

interface ExportedElement {
    readonly id: string;
    readonly x?: number;
    readonly y?: number;
    readonly waypoints?: readonly {
        readonly x: number;
        readonly y: number;
        readonly original?: Point;
    }[];
}

/** One group, whose outline alone makes the bounds of the content. */
function groupAt(topLeft: Point): DomainStoryDocument {
    return {
        domainStory: {
            businessObjects: [
                {
                    id: "group_office",
                    type: ElementType.GROUP,
                    name: "Office",
                    ...topLeft,
                    width: 300,
                    height: 200,
                },
            ],
            title: "Office",
            description: "",
            version: "4.0.0",
        },
    } as unknown as DomainStoryDocument;
}

function elementsOf(story: DomainStoryDocument): readonly ExportedElement[] {
    return story.domainStory.businessObjects as readonly ExportedElement[];
}

/** The elements of the story, each moved by `delta` and otherwise the same. */
function movedBy(
    story: DomainStoryDocument,
    delta: Point,
): readonly ExportedElement[] {
    const move = <P extends { x: number; y: number }>(point: P): P => ({
        ...point,
        x: point.x + delta.x,
        y: point.y + delta.y,
    });
    return elementsOf(story).map((element) => ({
        ...element,
        ...(element.x === undefined || element.y === undefined
            ? {}
            : move({ x: element.x, y: element.y })),
        ...(element.waypoints && {
            waypoints: element.waypoints.map((waypoint) => ({
                ...move(waypoint),
                ...(waypoint.original && { original: move(waypoint.original) }),
            })),
        }),
    }));
}

describe("aligning the story to the origin (browser)", () => {
    let diagram: TestDiagram | undefined;

    afterEach(() => {
        diagram?.cleanup();
        diagram = undefined;
    });

    async function show(story: DomainStoryDocument): Promise<TestDiagram> {
        diagram = await createTestDiagram();
        diagram.client.import(story);
        return diagram;
    }

    const canvas = (): Canvas => diagram!.services.get<Canvas>("canvas");
    const commandStack = (): CommandStack =>
        diagram!.services.get<CommandStack>("commandStack");

    function contentOrigin(): Point {
        const { x, y } = canvas().viewbox().inner;
        return { x, y };
    }

    /** Where the user sees the element, in screen px. */
    function onScreen(id: string): Point {
        const { x, y } = canvas()
            .getGraphics(id)
            .querySelector(".djs-visual")!
            .getBoundingClientRect();
        return { x, y };
    }

    function expectAt(actual: Point, expected: Point): void {
        expect(actual.x).toBeCloseTo(expected.x, 1);
        expect(actual.y).toBeCloseTo(expected.y, 1);
    }

    describe("how far the story moves", () => {
        it.each([
            ["left of and above it", { x: -400, y: -300 }, OFFSET],
            ["right of and below it", { x: 900, y: 700 }, OFFSET],
            // Per axis: 100.5 and 199.5 lie 49.5 from 150, 100 and 200 lie 50.
            ["49.5 before x and y", { x: 100.5, y: 25.5 }, undefined],
            ["49.5 after x and y", { x: 199.5, y: 124.5 }, undefined],
            ["50 before x and y", { x: 100, y: 25 }, OFFSET],
            ["50 after x and y", { x: 200, y: 125 }, OFFSET],
            ["off on x only", { x: -400, y: 80 }, { x: 150, y: 80 }],
            ["off on y only", { x: 160, y: -300 }, { x: 160, y: 75 }],
        ])(
            "a story %s, at %j, lands on %j",
            async (_where, topLeft, expected) => {
                await show(groupAt(topLeft));
                expectAt(contentOrigin(), topLeft);

                diagram!.client.alignToOrigin();

                expectAt(contentOrigin(), expected ?? topLeft);
                expect(commandStack().canUndo()).toBe(expected !== undefined);
            },
        );

        it("moves every element by the same distance and changes nothing else", async () => {
            await show(
                importFixture("egonio_annotations_and_nested_groups.egn"),
            );
            expectAt(contentOrigin(), { x: 350, y: 260 });
            const before = diagram!.client.export();

            diagram!.client.alignToOrigin();

            // 150 - 350 and 75 - 260.
            expect(elementsOf(diagram!.client.export())).toEqual(
                movedBy(before, { x: -200, y: -185 }),
            );
        });

        // The alignment is a move to the groups: like one of the user's, it
        // has a group take in what lies inside it.
        it("has a group take in an element that lies inside it, in the same undo step", async () => {
            const story = groupAt({ x: -400, y: -300 });
            await show({
                ...story,
                domainStory: {
                    ...story.domainStory,
                    businessObjects: [
                        ...story.domainStory.businessObjects,
                        {
                            id: "annotation_inside",
                            type: ElementType.ANNOTATION,
                            name: "",
                            text: "opens at nine",
                            x: -350,
                            y: -250,
                            width: 100,
                            height: 30,
                        },
                    ],
                },
            } as DomainStoryDocument);
            const inside = () =>
                elementsOf(diagram!.client.export()).find(
                    ({ id }) => id === "annotation_inside",
                );
            expect(inside()).not.toHaveProperty("parent");

            diagram!.client.alignToOrigin();

            expect(inside()).toMatchObject({
                parent: "group_office",
                x: 200,
                y: 125,
            });

            commandStack().undo();

            expect(inside()).toMatchObject({ x: -350, y: -250 });
            expect(inside()).not.toHaveProperty("parent");
            expect(commandStack().canUndo()).toBe(false);
        });

        it("leaves an empty canvas alone", async () => {
            diagram = await createTestDiagram();
            const viewport = diagram.client.getViewport();

            await diagram.events.none("story.changed", () =>
                diagram!.client.alignToOrigin(),
            );

            expect(commandStack().canUndo()).toBe(false);
            expect(diagram.client.getViewport()).toEqual(viewport);
        });

        it("leaves an aligned story alone", async () => {
            await show(groupAt({ x: -400, y: -300 }));
            diagram!.client.alignToOrigin();
            commandStack().clear();
            await diagram!.events.flush();

            await diagram!.events.none("story.changed", () =>
                diagram!.client.alignToOrigin(),
            );

            expect(commandStack().canUndo()).toBe(false);
        });
    });

    it("is one undo step", async () => {
        await show(importFixture("egonio_annotations_and_nested_groups.egn"));

        await expectUndoRedoSymmetry(diagram!, () =>
            diagram!.client.alignToOrigin(),
        );

        expect(commandStack().canUndo()).toBe(false);
    });

    describe("what the user sees", () => {
        it.each([
            ["at scale 1", 800],
            ["zoomed out to a half", 1600],
            ["zoomed in by two", 400],
        ])("stays in place %s, also on undo and redo", async (_zoom, width) => {
            await show(groupAt({ x: -400, y: -300 }));
            const view = { x: -450, y: -350, width, height: width * 0.75 };
            diagram!.client.setViewport(view);
            const seen = onScreen("group_office");

            diagram!.client.alignToOrigin();

            // The content moved by (550, 375).
            const followed = { ...view, x: 100, y: 25 };
            expectAt(onScreen("group_office"), seen);
            expect(diagram!.client.getViewport()).toEqual(followed);

            commandStack().undo();
            expectAt(onScreen("group_office"), seen);
            expect(diagram!.client.getViewport()).toEqual(view);

            commandStack().redo();
            expectAt(onScreen("group_office"), seen);
            expect(diagram!.client.getViewport()).toEqual(followed);
        });

        it("is not moved by a later command", async () => {
            await show(groupAt({ x: -400, y: -300 }));
            diagram!.client.alignToOrigin();
            const viewport = diagram!.client.getViewport();
            const group = diagram!.services
                .get<ElementRegistry>("elementRegistry")
                .get("group_office");

            diagram!.services
                .get<{
                    removeElements(elements: unknown[]): void;
                }>("modeling")
                .removeElements([group]);

            expect(diagram!.client.getViewport()).toEqual(viewport);
        });

        it("has moved by the time a listener after the editor's hears of the command", async () => {
            await show(groupAt({ x: -400, y: -300 }));
            const AFTER_THE_EDITOR = 500;
            const views: unknown[] = [];
            diagram!.services
                .get<EventBus>("eventBus")
                .on("commandStack.changed", AFTER_THE_EDITOR, () => {
                    views.push(diagram!.client.getViewport());
                });

            diagram!.client.alignToOrigin();

            expect(views).toEqual([
                { x: 550, y: 375, width: 800, height: 600 },
            ]);
        });
    });
});
