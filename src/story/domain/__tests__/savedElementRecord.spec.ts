import { describe, expect, it } from "vitest";

import type {
    ConnectionRecord,
    GroupRecord,
    LiveElementRecord,
} from "../elementRecord";
import {
    savedElementRecord,
    type DrawnConnection,
    type DrawnPlacedElement,
} from "../savedElementRecord";

function recordOf(fields: Record<string, unknown>): LiveElementRecord {
    return fields as unknown as LiveElementRecord;
}

const BACKGROUND = { id: "__implicitroot" };
const GROUP = { id: "shape_group", type: "domainStory:group" };

function placed(
    type: string,
    fields: Partial<DrawnPlacedElement> = {},
): DrawnPlacedElement {
    return {
        type,
        x: 0,
        y: 0,
        width: 75,
        height: 75,
        container: BACKGROUND,
        ...fields,
    };
}

function routed(fields: Partial<DrawnConnection> = {}): DrawnConnection {
    return {
        type: "domainStory:activity",
        sourceId: "shape_alice",
        targetId: "shape_invoice",
        waypoints: [
            { x: 1, y: 2 },
            { x: 3, y: 4 },
        ],
        ...fields,
    };
}

describe("savedElementRecord", () => {
    describe("an element that is no connection", () => {
        it("saves the position the canvas holds, in the place the record keeps it", () => {
            const record = recordOf({
                x: 10,
                id: "shape_alice",
                "x-vendor": "kept",
                type: "domainStory:actorPerson",
                y: 20,
                name: "Alice",
            });

            const saved = savedElementRecord(
                record,
                placed("domainStory:actorPerson", { x: 110, y: 220 }),
            );

            expect(saved).toStrictEqual({
                x: 110,
                id: "shape_alice",
                "x-vendor": "kept",
                type: "domainStory:actorPerson",
                y: 220,
                name: "Alice",
            });
            expect(Object.keys(saved)).toEqual([
                "x",
                "id",
                "x-vendor",
                "type",
                "y",
                "name",
            ]);
        });

        it("adds the position after every field when the record has none", () => {
            const saved = savedElementRecord(
                recordOf({
                    id: "shape_alice",
                    type: "domainStory:actorPerson",
                }),
                placed("domainStory:actorPerson", { x: 110, y: 220 }),
            );

            expect(Object.keys(saved)).toEqual(["id", "type", "x", "y"]);
            expect(saved).toStrictEqual({
                id: "shape_alice",
                type: "domainStory:actorPerson",
                x: 110,
                y: 220,
            });
        });

        it.each([
            ["an annotation", "domainStory:textAnnotation"],
            ["a group", "domainStory:group"],
        ])("saves %s with the size of its shape", (_, type) => {
            const record = recordOf({
                id: "shape_1",
                type,
                width: 100,
                height: 30,
                text: "kept",
            });

            const saved = savedElementRecord(
                record,
                placed(type, { x: 5, y: 6, width: 240, height: 80 }),
            );

            expect(saved).toStrictEqual({
                id: "shape_1",
                type,
                width: 240,
                height: 80,
                text: "kept",
                x: 5,
                y: 6,
            });
            expect(Object.keys(saved)).toEqual([
                "id",
                "type",
                "width",
                "height",
                "text",
                "x",
                "y",
            ]);
        });

        it("gives an annotation whose record has no size the size of its shape, last", () => {
            const saved = savedElementRecord(
                recordOf({
                    id: "shape_note",
                    type: "domainStory:textAnnotation",
                    x: 10,
                    y: 20,
                }),
                placed("domainStory:textAnnotation", {
                    x: 10,
                    y: 20,
                    width: 100,
                    height: 30,
                }),
            );

            expect(Object.keys(saved)).toEqual([
                "id",
                "type",
                "x",
                "y",
                "width",
                "height",
            ]);
            expect(saved).toMatchObject({ width: 100, height: 30 });
        });

        it.each([
            ["an actor", "domainStory:actorPerson"],
            ["a work object", "domainStory:workObjectDocument"],
        ])("saves %s with the record's own size, or none", (_, type) => {
            expect(
                savedElementRecord(
                    recordOf({ id: "shape_1", type, x: 0, y: 0, width: 75 }),
                    placed(type, { width: 300, height: 200 }),
                ),
            ).toStrictEqual({ id: "shape_1", type, x: 0, y: 0, width: 75 });
        });

        it("names the group it lies in, in the place the record keeps it", () => {
            const saved = savedElementRecord(
                recordOf({
                    id: "shape_alice",
                    parent: "shape_old_group",
                    type: "domainStory:actorPerson",
                    x: 0,
                    y: 0,
                }),
                placed("domainStory:actorPerson", { container: GROUP }),
            );

            expect(saved).toStrictEqual({
                id: "shape_alice",
                parent: "shape_group",
                type: "domainStory:actorPerson",
                x: 0,
                y: 0,
            });
            expect(Object.keys(saved)).toEqual([
                "id",
                "parent",
                "type",
                "x",
                "y",
            ]);
        });

        it("adds the group it lies in after every field when the record names none", () => {
            const saved = savedElementRecord(
                recordOf({
                    id: "shape_inner",
                    type: "domainStory:group",
                    x: 0,
                    y: 0,
                    width: 300,
                    height: 200,
                }),
                placed("domainStory:group", {
                    width: 300,
                    height: 200,
                    container: GROUP,
                }),
            );

            expect(Object.keys(saved)).toEqual([
                "id",
                "type",
                "x",
                "y",
                "width",
                "height",
                "parent",
            ]);
            expect((saved as GroupRecord).parent).toBe("shape_group");
        });

        it.each([
            ["on the background", BACKGROUND],
            [
                "in an element that is no group",
                { id: "shape_bob", type: "domainStory:actorPerson" },
            ],
        ])("names no group for an element that lies %s", (_, container) => {
            const saved = savedElementRecord(
                recordOf({
                    id: "shape_alice",
                    type: "domainStory:actorPerson",
                    x: 0,
                    y: 0,
                    parent: "shape_group",
                }),
                placed("domainStory:actorPerson", { container }),
            );

            expect(saved).toStrictEqual({
                id: "shape_alice",
                type: "domainStory:actorPerson",
                x: 0,
                y: 0,
            });
        });
    });

    describe("a connection", () => {
        it("saves the ends and the waypoints the canvas holds, in the places the record keeps them", () => {
            const record = recordOf({
                id: "connection_1",
                type: "domainStory:activity",
                name: "writes",
                waypoints: [],
                number: 1,
                target: "shape_old_target",
                source: "shape_old_source",
                multipleNumberAllowed: false,
                "x-vendor": "kept",
            });

            const saved = savedElementRecord(record, routed());

            expect(saved).toStrictEqual({
                id: "connection_1",
                type: "domainStory:activity",
                name: "writes",
                waypoints: [
                    { x: 1, y: 2 },
                    { x: 3, y: 4 },
                ],
                number: 1,
                target: "shape_invoice",
                source: "shape_alice",
                multipleNumberAllowed: false,
                "x-vendor": "kept",
            });
            expect(Object.keys(saved)).toEqual([
                "id",
                "type",
                "name",
                "waypoints",
                "number",
                "target",
                "source",
                "multipleNumberAllowed",
                "x-vendor",
            ]);
        });

        it("adds its waypoints and then its ends after every field when the record has none", () => {
            const saved = savedElementRecord(
                recordOf({
                    id: "connection_1",
                    type: "domainStory:connection",
                }),
                routed({ type: "domainStory:connection" }),
            );

            expect(Object.keys(saved)).toEqual([
                "id",
                "type",
                "waypoints",
                "source",
                "target",
            ]);
        });

        it("saves no position, size or group, and keeps a group the record names", () => {
            const record = recordOf({
                id: "connection_1",
                type: "domainStory:activity",
                parent: "shape_group",
                source: "shape_alice",
                target: "shape_invoice",
                waypoints: [],
            });

            expect(savedElementRecord(record, routed())).toStrictEqual({
                id: "connection_1",
                type: "domainStory:activity",
                parent: "shape_group",
                source: "shape_alice",
                target: "shape_invoice",
                waypoints: [
                    { x: 1, y: 2 },
                    { x: 3, y: 4 },
                ],
            });
        });

        it("saves each waypoint as the canvas holds it, every field in its own order", () => {
            const saved = savedElementRecord(
                recordOf({ id: "connection_1", type: "domainStory:activity" }),
                routed({
                    waypoints: [
                        {
                            curve: "smooth",
                            y: 2,
                            original: { snapped: true, y: 4, x: 3 },
                            x: 1,
                        },
                        { x: 5, y: 6 },
                    ],
                }),
            );

            const [first, second] = (saved as ConnectionRecord)
                .waypoints as Record<string, unknown>[];
            expect(first).toStrictEqual({
                curve: "smooth",
                y: 2,
                original: { snapped: true, y: 4, x: 3 },
                x: 1,
            });
            expect(Object.keys(first!)).toEqual([
                "curve",
                "y",
                "original",
                "x",
            ]);
            expect(Object.keys(first!["original"] as object)).toEqual([
                "snapped",
                "y",
                "x",
            ]);
            expect(second).toStrictEqual({ x: 5, y: 6 });
        });

        it("shares nothing with the canvas points, which diagram-js moves in place", () => {
            const point = {
                x: 1,
                y: 2,
                original: { x: 3, y: 4 },
                meta: { tags: ["a"] },
            };
            const waypoints = [point, { x: 5, y: 6 }];

            const saved = savedElementRecord(
                recordOf({ id: "connection_1", type: "domainStory:activity" }),
                routed({ waypoints }),
            );
            point.x = 10;
            point.original.x = 30;
            point.meta.tags.push("b");
            waypoints.pop();

            expect((saved as ConnectionRecord).waypoints).toStrictEqual([
                { x: 1, y: 2, original: { x: 3, y: 4 }, meta: { tags: ["a"] } },
                { x: 5, y: 6 },
            ]);
        });
    });

    it("leaves the record it was given as it was", () => {
        const record = recordOf({
            id: "shape_note",
            type: "domainStory:textAnnotation",
            x: 1,
            y: 2,
            width: 100,
            height: 30,
            parent: "shape_group",
        });

        const saved = savedElementRecord(
            record,
            placed("domainStory:textAnnotation", {
                x: 50,
                y: 60,
                width: 240,
                height: 80,
            }),
        );
        saved.name = "changed";

        expect(saved).not.toBe(record);
        expect(record).toStrictEqual({
            id: "shape_note",
            type: "domainStory:textAnnotation",
            x: 1,
            y: 2,
            width: 100,
            height: 30,
            parent: "shape_group",
        });
    });
});
