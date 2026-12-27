import { describe, expect, it } from "vitest";
import { ElementType } from "../elementTypes";
import {
    Bounds,
    GROUP_MIN_SIZE,
    clampGroupBounds,
    isForbiddenConnectionAtAnnotation,
    judgeConnection,
    judgeCreation,
    judgeReconnect,
    judgeResize,
} from "../modelingRules";
import { ALLOWED, DENIED, RuleVerdict, allowedAs } from "../ruleVerdict";

/**
 * Verdicts are asserted as whole objects, so one kind silently turning into
 * another (a deferral read as "allowed") cannot pass.
 */

const ELEMENTS = {
    actor: { type: ElementType.ACTOR, id: "actor-1" },
    secondActor: { type: ElementType.ACTOR + "Person", id: "actor-2" },
    workObject: { type: ElementType.WORK_OBJECT, id: "wo-1" },
    secondWorkObject: {
        type: ElementType.WORK_OBJECT + "Document",
        id: "wo-2",
    },
    activity: { type: ElementType.ACTIVITY, id: "activity-1" },
    connection: { type: ElementType.ANNOTATION_LINK, id: "connection-1" },
    annotation: { type: ElementType.ANNOTATION, id: "annotation-1" },
    secondAnnotation: { type: ElementType.ANNOTATION, id: "annotation-2" },
    group: { type: ElementType.GROUP, id: "group-1" },
    secondGroup: { type: ElementType.GROUP, id: "group-2" },
    background: { id: "__implicitroot" },
};

describe("modelingRules", () => {
    describe("judgeConnection", () => {
        const ACTIVITY = allowedAs(ElementType.ACTIVITY);
        const ANNOTATION_LINK = allowedAs(ElementType.ANNOTATION_LINK);

        // Every pair of shape element types, so a guard checked on one end only
        // (a group allowed as a source but not as a target) cannot pass.
        const cases: [
            keyof typeof ELEMENTS,
            keyof typeof ELEMENTS,
            RuleVerdict,
        ][] = [
            ["actor", "secondActor", DENIED],
            ["actor", "workObject", ACTIVITY],
            ["actor", "annotation", ANNOTATION_LINK],
            ["actor", "group", DENIED],
            ["workObject", "actor", ACTIVITY],
            ["workObject", "secondWorkObject", ACTIVITY],
            ["workObject", "annotation", ANNOTATION_LINK],
            ["workObject", "group", DENIED],
            ["annotation", "actor", DENIED],
            ["annotation", "workObject", DENIED],
            ["annotation", "secondAnnotation", ANNOTATION_LINK],
            ["annotation", "group", DENIED],
            ["group", "actor", DENIED],
            ["group", "workObject", DENIED],
            ["group", "annotation", ANNOTATION_LINK],
            ["group", "secondGroup", DENIED],
            ["background", "workObject", DENIED],
            ["workObject", "background", DENIED],
            ["group", "background", DENIED],
            ["activity", "workObject", DENIED],
            ["workObject", "activity", DENIED],
            ["group", "activity", DENIED],
            ["connection", "workObject", DENIED],
            ["workObject", "connection", DENIED],
            ["group", "connection", DENIED],
        ];

        it.each(cases)("%s → %s", (source, target, expected) => {
            expect(judgeConnection(ELEMENTS[source], ELEMENTS[target])).toEqual(
                expected,
            );
        });

        it("denies a self-connection (same element reference)", () => {
            expect(
                judgeConnection(ELEMENTS.workObject, ELEMENTS.workObject),
            ).toEqual(DENIED);
        });

        // A deferral reaches diagram-js as `undefined`, which `Rules.allowed`
        // reads as allowed.
        it("never answers with a deferral", () => {
            const kinds = new Set(
                cases.map(
                    ([source, target]) =>
                        judgeConnection(ELEMENTS[source], ELEMENTS[target])
                            .kind,
                ),
            );
            expect([...kinds].sort()).toEqual(["allowed", "denied"]);
        });
    });

    /**
     * Each connection kind against every pair of shape element types. Pairs
     * the grammar denies anyway are listed too, because `BendpointMove` retries
     * a denied reconnect with the ends swapped and both orientations must hold.
     */
    type ReconnectCase = [
        "activity" | "connection",
        keyof typeof ELEMENTS,
        keyof typeof ELEMENTS,
    ];
    const RECONNECT_PAIRS: ReconnectCase[] = (
        ["activity", "connection"] as const
    ).flatMap((connection) =>
        (
            [
                ["actor", "secondActor"],
                ["actor", "workObject"],
                ["actor", "annotation"],
                ["actor", "group"],
                ["workObject", "actor"],
                ["workObject", "secondWorkObject"],
                ["workObject", "annotation"],
                ["workObject", "group"],
                ["annotation", "actor"],
                ["annotation", "workObject"],
                ["annotation", "secondAnnotation"],
                ["annotation", "group"],
                ["group", "actor"],
                ["group", "workObject"],
                ["group", "annotation"],
                ["group", "secondGroup"],
            ] as [keyof typeof ELEMENTS, keyof typeof ELEMENTS][]
        ).map(([source, target]): ReconnectCase => [
            connection,
            source,
            target,
        ]),
    );

    describe("isForbiddenConnectionAtAnnotation", () => {
        // An activity never touches an annotation; an annotation link runs from
        // the annotated element to its annotation, never out of one.
        const forbidden: Record<string, boolean> = {
            "activity actor → secondActor": false,
            "activity actor → workObject": false,
            "activity actor → annotation": true,
            "activity actor → group": false,
            "activity workObject → actor": false,
            "activity workObject → secondWorkObject": false,
            "activity workObject → annotation": true,
            "activity workObject → group": false,
            "activity annotation → actor": true,
            "activity annotation → workObject": true,
            "activity annotation → secondAnnotation": true,
            "activity annotation → group": true,
            "activity group → actor": false,
            "activity group → workObject": false,
            "activity group → annotation": true,
            "activity group → secondGroup": false,
            "connection actor → secondActor": true,
            "connection actor → workObject": true,
            "connection actor → annotation": false,
            "connection actor → group": true,
            "connection workObject → actor": true,
            "connection workObject → secondWorkObject": true,
            "connection workObject → annotation": false,
            "connection workObject → group": true,
            "connection annotation → actor": true,
            "connection annotation → workObject": true,
            "connection annotation → secondAnnotation": true,
            "connection annotation → group": true,
            "connection group → actor": true,
            "connection group → workObject": true,
            "connection group → annotation": false,
            "connection group → secondGroup": true,
        };

        it.each(RECONNECT_PAIRS)("%s %s → %s", (connection, source, target) => {
            expect(
                isForbiddenConnectionAtAnnotation(
                    ELEMENTS[source],
                    ELEMENTS[target],
                    ELEMENTS[connection],
                ),
            ).toBe(forbidden[`${connection} ${source} → ${target}`]);
        });

        it("forbids nothing for an element that is no connection", () => {
            expect(
                isForbiddenConnectionAtAnnotation(
                    ELEMENTS.annotation,
                    ELEMENTS.actor,
                    ELEMENTS.workObject,
                ),
            ).toBe(false);
        });
    });

    describe("judgeReconnect", () => {
        const ACTIVITY = allowedAs(ElementType.ACTIVITY);
        const ANNOTATION_LINK = allowedAs(ElementType.ANNOTATION_LINK);

        // Must be `denied`, never `noOpinion`: a deferral reaches diagram-js as
        // allowed. A group is never the source of an activity or of an
        // annotation link that does not end at an annotation.
        const verdicts: Record<string, RuleVerdict> = {
            "activity actor → secondActor": DENIED,
            "activity actor → workObject": ACTIVITY,
            "activity actor → annotation": DENIED,
            "activity actor → group": DENIED,
            "activity workObject → actor": ACTIVITY,
            "activity workObject → secondWorkObject": ACTIVITY,
            "activity workObject → annotation": DENIED,
            "activity workObject → group": DENIED,
            "activity annotation → actor": DENIED,
            "activity annotation → workObject": DENIED,
            "activity annotation → secondAnnotation": DENIED,
            "activity annotation → group": DENIED,
            "activity group → actor": DENIED,
            "activity group → workObject": DENIED,
            "activity group → annotation": DENIED,
            "activity group → secondGroup": DENIED,
            "connection actor → secondActor": DENIED,
            "connection actor → workObject": DENIED,
            "connection actor → annotation": ANNOTATION_LINK,
            "connection actor → group": DENIED,
            "connection workObject → actor": DENIED,
            "connection workObject → secondWorkObject": DENIED,
            "connection workObject → annotation": ANNOTATION_LINK,
            "connection workObject → group": DENIED,
            "connection annotation → actor": DENIED,
            "connection annotation → workObject": DENIED,
            "connection annotation → secondAnnotation": DENIED,
            "connection annotation → group": DENIED,
            "connection group → actor": DENIED,
            "connection group → workObject": DENIED,
            "connection group → annotation": ANNOTATION_LINK,
            "connection group → secondGroup": DENIED,
        };

        it.each(RECONNECT_PAIRS)("%s %s → %s", (connection, source, target) => {
            expect(
                judgeReconnect(
                    ELEMENTS[source],
                    ELEMENTS[target],
                    ELEMENTS[connection],
                ),
            ).toEqual(verdicts[`${connection} ${source} → ${target}`]);
        });
    });

    describe("judgeResize", () => {
        it("permits only groups", () => {
            expect(judgeResize(ELEMENTS.group)).toEqual(ALLOWED);
            expect(judgeResize(ELEMENTS.workObject)).toEqual(DENIED);
            expect(judgeResize(null)).toEqual(DENIED);
        });
    });

    describe("judgeCreation", () => {
        it.each([
            ["on the background", "workObject", "background", ALLOWED],
            ["group shape onto anything", "group", "actor", ALLOWED],
            ["anything onto a group", "workObject", "group", ALLOWED],
            [
                "ordinary shape onto ordinary shape",
                "workObject",
                "actor",
                DENIED,
            ],
        ] as [
            string,
            keyof typeof ELEMENTS,
            keyof typeof ELEMENTS,
            RuleVerdict,
        ][])("%s", (_label, shape, target, expected) => {
            expect(judgeCreation(ELEMENTS[shape], ELEMENTS[target])).toEqual(
                expected,
            );
        });

        // Denying here would forbid dragging any non-group across the canvas.
        it("defers with no hover target, unless the shape is a group", () => {
            expect(judgeCreation(ELEMENTS.workObject, undefined)).toEqual({
                kind: "noOpinion",
                reason: "noHoverTarget",
            });
            expect(judgeCreation(ELEMENTS.group, undefined)).toEqual(ALLOWED);
        });
    });

    describe("clampGroupBounds", () => {
        const current: Bounds = { x: 0, y: 0, width: 300, height: 300 };

        it("clamps the upper-left corner past the opposite edge", () => {
            const result = clampGroupBounds(current, {
                x: 250,
                y: 250,
                width: 50,
                height: 50,
            });
            expect(result).toEqual({
                x: 175,
                y: 175,
                width: GROUP_MIN_SIZE,
                height: GROUP_MIN_SIZE,
            });
        });

        it("clamps the lower-left corner in x only", () => {
            const result = clampGroupBounds(current, {
                x: 250,
                y: 0,
                width: 50,
                height: 200,
            });
            expect(result).toEqual({
                x: 175,
                y: 0,
                width: GROUP_MIN_SIZE,
                height: 200,
            });
        });

        it("clamps the upper-right corner in y only", () => {
            const result = clampGroupBounds(current, {
                x: 0,
                y: 250,
                width: 200,
                height: 50,
            });
            expect(result).toEqual({
                x: 0,
                y: 175,
                width: 200,
                height: GROUP_MIN_SIZE,
            });
        });

        it("floors width and height at the minimum size", () => {
            const result = clampGroupBounds(current, {
                x: 0,
                y: 0,
                width: 50,
                height: 50,
            });
            expect(result).toEqual({
                x: 0,
                y: 0,
                width: GROUP_MIN_SIZE,
                height: GROUP_MIN_SIZE,
            });
        });

        it("passes an in-range resize through untouched", () => {
            const requested: Bounds = {
                x: 10,
                y: 10,
                width: 400,
                height: 400,
            };
            expect(clampGroupBounds(current, requested)).toEqual(requested);
        });

        it.each([
            ["a lower-left corner", { x: 50, y: 0, width: 250, height: 300 }],
            ["an upper-right corner", { x: 0, y: 50, width: 300, height: 250 }],
        ])(
            "passes %s dragged within range through untouched",
            (_corner, requested) => {
                expect(clampGroupBounds(current, requested)).toEqual(requested);
            },
        );

        /**
         * A group can be smaller than the minimum size, for example in a story
         * document from an older egon.io. Resizing it grows it to the minimum
         * and keeps the corner opposite the dragged one where it was: here
         * the corners lie at x 40 and 140 and at y 60 and 160.
         */
        describe("a group smaller than the minimum size", () => {
            const undersized: Bounds = {
                x: 40,
                y: 60,
                width: 100,
                height: 100,
            };

            it.each([
                [
                    "lower-right",
                    { x: 40, y: 60, width: 80, height: 90 },
                    { x: 40, y: 60, width: 125, height: 125 },
                ],
                [
                    "lower-left",
                    { x: 70, y: 60, width: 70, height: 100 },
                    { x: 15, y: 60, width: 125, height: 125 },
                ],
                [
                    "upper-right",
                    { x: 40, y: 90, width: 100, height: 70 },
                    { x: 40, y: 35, width: 125, height: 125 },
                ],
                [
                    "upper-left",
                    { x: 70, y: 90, width: 70, height: 70 },
                    { x: 15, y: 35, width: 125, height: 125 },
                ],
            ])(
                "grows to the minimum when its %s corner is dragged inwards",
                (_corner, requested, expected) => {
                    expect(clampGroupBounds(undersized, requested)).toEqual(
                        expected,
                    );
                },
            );
        });

        it("is pure: returns a new object and never mutates its inputs", () => {
            const requested: Bounds = { x: 250, y: 250, width: 50, height: 50 };
            const requestedSnapshot = { ...requested };
            const currentSnapshot = { ...current };

            const result = clampGroupBounds(current, requested);

            expect(result).not.toBe(requested);
            expect(requested).toEqual(requestedSnapshot);
            expect(current).toEqual(currentSnapshot);
        });
    });
});
