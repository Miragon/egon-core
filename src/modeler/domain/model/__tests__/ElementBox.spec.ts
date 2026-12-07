import { describe, expect, it } from "vitest";

import {
    contentBounds,
    elementBox,
    listedElementBoxes,
    unionOfBoxes,
} from "../ElementBox";

describe("the box of an element", () => {
    it.each([
        ["an actor", "domainStory:actorPerson"],
        ["a work object", "domainStory:workObjectDocument"],
        ["an annotation", "domainStory:textAnnotation"],
        ["a group", "domainStory:group"],
    ])("is the shape's own box for %s", (_case, type) => {
        expect(
            elementBox({
                id: "element_1",
                type,
                box: { x: 100, y: 50.5, width: 75, height: 40 },
                waypoints: [{ x: 0, y: 0 }],
            }),
        ).toStrictEqual({ x: 100, y: 50.5, width: 75, height: 40 });
    });

    it("keeps only the four fields of a shape's box", () => {
        const drawnBox = { x: 1, y: 2, width: 3, height: 4, right: 4 };

        expect(
            elementBox({
                id: "actor_1",
                type: "domainStory:actorPerson",
                box: drawnBox,
            }),
        ).toStrictEqual({ x: 1, y: 2, width: 3, height: 4 });
    });

    it.each([
        ["an activity", "domainStory:activity"],
        ["an annotation link", "domainStory:connection"],
    ])("is the box around the waypoints for %s", (_case, type) => {
        // x runs from 40 to 300 and y from 20 to 180.
        expect(
            elementBox({
                id: "line_1",
                type,
                box: { x: 0, y: 0, width: 1, height: 1 },
                waypoints: [
                    { x: 300, y: 180 },
                    { x: 40, y: 90 },
                    { x: 120, y: 20 },
                ],
            }),
        ).toStrictEqual({ x: 40, y: 20, width: 260, height: 160 });
    });

    it("has no width for a vertical activity", () => {
        expect(
            elementBox({
                id: "activity_1",
                type: "domainStory:activity",
                waypoints: [
                    { x: 75, y: 210 },
                    { x: 75, y: 90 },
                ],
            }),
        ).toStrictEqual({ x: 75, y: 90, width: 0, height: 120 });
    });

    it("has no height for a horizontal activity", () => {
        expect(
            elementBox({
                id: "activity_1",
                type: "domainStory:activity",
                waypoints: [
                    { x: -20, y: 60 },
                    { x: 130, y: 60 },
                ],
            }),
        ).toStrictEqual({ x: -20, y: 60, width: 150, height: 0 });
    });

    it("is a zero-sized box for a shape without size", () => {
        expect(
            elementBox({
                id: "actor_1",
                type: "domainStory:actorPerson",
                box: { x: 5, y: 6, width: 0, height: 0 },
            }),
        ).toStrictEqual({ x: 5, y: 6, width: 0, height: 0 });
    });

    it.each([
        ["a shape without a box", { type: "domainStory:actorPerson" }],
        ["an activity without waypoints", { type: "domainStory:activity" }],
        [
            "an activity with an empty list of waypoints",
            { type: "domainStory:activity", waypoints: [] },
        ],
        [
            "a negative width",
            {
                type: "domainStory:actorPerson",
                box: { x: 0, y: 0, width: -1, height: 10 },
            },
        ],
        [
            "a negative height",
            {
                type: "domainStory:actorPerson",
                box: { x: 0, y: 0, width: 10, height: -1 },
            },
        ],
        [
            "a position that is not a number",
            {
                type: "domainStory:actorPerson",
                box: { x: Number.NaN, y: 0, width: 10, height: 10 },
            },
        ],
        [
            "an infinite position",
            {
                type: "domainStory:actorPerson",
                box: {
                    x: 0,
                    y: Number.NEGATIVE_INFINITY,
                    width: 10,
                    height: 10,
                },
            },
        ],
        [
            "an infinite width",
            {
                type: "domainStory:actorPerson",
                box: { x: 0, y: 0, width: Number.POSITIVE_INFINITY, height: 1 },
            },
        ],
        [
            "a height that is not a number",
            {
                type: "domainStory:actorPerson",
                box: { x: 0, y: 0, width: 10, height: Number.NaN },
            },
        ],
        [
            "an infinite height",
            {
                type: "domainStory:actorPerson",
                box: {
                    x: 0,
                    y: 0,
                    width: 10,
                    height: Number.POSITIVE_INFINITY,
                },
            },
        ],
        [
            "a waypoint that is not a number",
            {
                type: "domainStory:activity",
                waypoints: [
                    { x: 0, y: 0 },
                    { x: Number.NaN, y: 10 },
                ],
            },
        ],
    ])("is unknown for %s", (_case, snapshot) => {
        expect(elementBox({ id: "element_1", ...snapshot })).toBeUndefined();
    });
});

describe("the union of boxes", () => {
    it("is the box itself for one box", () => {
        expect(
            unionOfBoxes([{ x: 10, y: 20, width: 30, height: 40 }]),
        ).toStrictEqual({ x: 10, y: 20, width: 30, height: 40 });
    });

    it("spans every box", () => {
        // x runs from -50 to 400 and y from 10 to 260.
        expect(
            unionOfBoxes([
                { x: 100, y: 200, width: 300, height: 60 },
                { x: -50, y: 40, width: 20, height: 20 },
                { x: 0, y: 10, width: 0, height: 100 },
            ]),
        ).toStrictEqual({ x: -50, y: 10, width: 450, height: 250 });
    });

    it("skips a box that is not finite or has a negative size", () => {
        expect(
            unionOfBoxes([
                { x: Number.NaN, y: 0, width: 10, height: 10 },
                { x: 10, y: 20, width: 30, height: 40 },
                { x: -100, y: -100, width: -1, height: 10 },
            ]),
        ).toStrictEqual({ x: 10, y: 20, width: 30, height: 40 });
    });

    it("is unknown for no boxes", () => {
        expect(unionOfBoxes([])).toBeUndefined();
    });

    it("is unknown when no box can be measured", () => {
        expect(
            unionOfBoxes([{ x: 0, y: 0, width: 10, height: -5 }]),
        ).toBeUndefined();
    });
});

describe("the content bounds of a story", () => {
    const actorBox = { x: 100, y: 100, width: 50, height: 60 };
    const workObjectBox = { x: 300, y: 120, width: 40, height: 40 };

    it("is the drawn layer's measured box, which includes the labels, when it covers every element box", () => {
        expect(
            contentBounds({ x: 80, y: 95, width: 290, height: 90 }, [
                actorBox,
                workObjectBox,
            ]),
        ).toStrictEqual({ x: 80, y: 95, width: 290, height: 90 });
    });

    it("keeps only the four fields of the measured box", () => {
        const measured = { x: 1, y: 2, width: 300, height: 400, bottom: 402 };

        expect(contentBounds(measured, [actorBox])).toStrictEqual({
            x: 1,
            y: 2,
            width: 300,
            height: 400,
        });
    });

    it.each([
        [
            "right and below",
            { x: 500, y: 300, width: 50, height: 60 },
            // x runs from 80 to 550 and y from 95 to 360.
            { x: 80, y: 95, width: 470, height: 265 },
        ],
        [
            "left and above",
            { x: -20, y: 40, width: 50, height: 60 },
            // x runs from -20 to 370 and y from 40 to 185.
            { x: -20, y: 40, width: 390, height: 145 },
        ],
    ])(
        "covers an element box that lies %s of the measured box, as an element the drawn layer hides",
        (_case, hiddenActorBox, expected) => {
            expect(
                contentBounds({ x: 80, y: 95, width: 290, height: 90 }, [
                    actorBox,
                    hiddenActorBox,
                ]),
            ).toStrictEqual(expected);
        },
    );

    it("is the union of the element boxes when the canvas has no size to measure in", () => {
        // x runs from 100 to 340 and y from 100 to 160.
        expect(
            contentBounds(undefined, [actorBox, workObjectBox]),
        ).toStrictEqual({ x: 100, y: 100, width: 240, height: 60 });
    });

    it.each([
        ["without width", { x: 0, y: 0, width: 0, height: 90 }],
        ["without height", { x: 0, y: 0, width: 290, height: 0 }],
        ["with a negative width", { x: 0, y: 0, width: -5, height: 90 }],
        [
            "with a position that is not a number",
            { x: Number.NaN, y: 0, width: 290, height: 90 },
        ],
        [
            "with an infinite position",
            { x: 0, y: Number.POSITIVE_INFINITY, width: 290, height: 90 },
        ],
        [
            "with an infinite width",
            { x: 0, y: 0, width: Number.POSITIVE_INFINITY, height: 90 },
        ],
        [
            "with a height that is not a number",
            { x: 0, y: 0, width: 290, height: Number.NaN },
        ],
    ])(
        "is the union of the element boxes when the measured box is %s",
        (_case, measured) => {
            expect(contentBounds(measured, [actorBox])).toStrictEqual(actorBox);
        },
    );

    it("is unknown for an empty story that a hidden canvas cannot measure", () => {
        expect(contentBounds(undefined, [])).toBeUndefined();
    });

    it("is unknown for an empty story whose drawn layer measures empty", () => {
        expect(
            contentBounds({ x: 0, y: 0, width: 0, height: 0 }, []),
        ).toBeUndefined();
    });
});

describe("the boxes of the listed elements", () => {
    it("gives the box of each element, in the order of the snapshots", () => {
        expect(
            listedElementBoxes([
                {
                    id: "actor_1",
                    type: "domainStory:actorPerson",
                    box: { x: 100, y: 100, width: 75, height: 75 },
                },
                {
                    id: "activity_1",
                    type: "domainStory:activity",
                    waypoints: [
                        { x: 175, y: 138 },
                        { x: 500, y: 138 },
                    ],
                },
            ]),
        ).toStrictEqual([
            { x: 100, y: 100, width: 75, height: 75 },
            { x: 175, y: 138, width: 325, height: 0 },
        ]);
    });

    it("leaves out what is no element and an element without a measurable box", () => {
        expect(
            listedElementBoxes([
                {
                    id: "__implicitroot_7f2a",
                    box: { x: 0, y: 0, width: 10, height: 10 },
                },
                {
                    id: "label_1",
                    type: "label",
                    box: { x: 0, y: 0, width: 10, height: 10 },
                },
                {
                    id: "actor_2",
                    type: "domainStory:actorPerson",
                    box: { x: 0, y: 0, width: -1, height: 10 },
                },
                { id: "actor_3", type: "domainStory:actorPerson" },
            ]),
        ).toStrictEqual([]);
    });
});
