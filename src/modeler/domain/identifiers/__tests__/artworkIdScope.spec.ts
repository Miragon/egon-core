import { describe, expect, it } from "vitest";

import { ArtworkIdScope } from "../artworkIdScope";

/**
 * One drawing of an artwork gets ids of its own, and every reference in it
 * follows (ADR ARC-12).
 */
describe("ArtworkIdScope", () => {
    const scope = new ArtworkIdScope({
        rendererId: "r1",
        elementId: "actor_1",
    });

    describe("an id", () => {
        it("is spelled with the renderer and the element that draws it", () => {
            expect(scope.attributeValue("id", "clip0")).toBe(
                "egon-artwork-r1-actor_5f_1-clip0",
            );
        });

        it("keeps two ids apart that differ only in case or punctuation", () => {
            expect([
                scope.attributeValue("id", "a.b"),
                scope.attributeValue("id", "a_b"),
                scope.attributeValue("id", "A.b"),
            ]).toEqual([
                "egon-artwork-r1-actor_5f_1-a_2e_b",
                "egon-artwork-r1-actor_5f_1-a_5f_b",
                "egon-artwork-r1-actor_5f_1-A_2e_b",
            ]);
        });

        it.each([
            [
                { rendererId: "r2", elementId: "actor_1" },
                "egon-artwork-r2-actor_5f_1-a",
            ],
            [
                { rendererId: "r1", elementId: "actor_2" },
                "egon-artwork-r1-actor_5f_2-a",
            ],
        ])("differs in another drawing %j", (drawing, expected) => {
            expect(new ArtworkIdScope(drawing).attributeValue("id", "a")).toBe(
                expected,
            );
        });
    });

    describe("a link", () => {
        it("to a fragment follows the id", () => {
            expect(scope.attributeValue("href", "#b")).toBe(
                "#egon-artwork-r1-actor_5f_1-b",
            );
        });

        it.each(["data:image/png;base64,iVBORw0KGgo=", "b#c", ""])(
            "to anything else, %j, stays",
            (value) => {
                expect(scope.attributeValue("href", value)).toBe(value);
            },
        );
    });

    describe("a url()", () => {
        it.each([
            ["url(#a)", "url(#egon-artwork-r1-actor_5f_1-a)"],
            ['url("#a")', "url(#egon-artwork-r1-actor_5f_1-a)"],
            ["url('#a')", "url(#egon-artwork-r1-actor_5f_1-a)"],
            ["url(  #a  )", "url(#egon-artwork-r1-actor_5f_1-a)"],
            [
                "url(#a.b:c-d)",
                "url(#egon-artwork-r1-actor_5f_1-a_2e_b_3a_c_2d_d)",
            ],
        ])(
            "in a presentation attribute, %j, follows the id",
            (value, expected) => {
                expect(scope.attributeValue("stroke", value)).toBe(expected);
            },
        );

        it("in a style follows the id, every one of them, and the rest stays", () => {
            expect(
                scope.attributeValue(
                    "style",
                    'stroke: url("#a"); clip-path: url(#clip0); opacity: 0.5;',
                ),
            ).toBe(
                "stroke: url(#egon-artwork-r1-actor_5f_1-a); " +
                    "clip-path: url(#egon-artwork-r1-actor_5f_1-clip0); opacity: 0.5;",
            );
        });

        it.each(["url(data:image/png;base64,AAAA)", "url()", "#a", "red"])(
            "without a fragment, %j, stays",
            (value) => {
                expect(scope.attributeValue("fill", value)).toBe(value);
            },
        );
    });

    describe("an ARIA id list", () => {
        it.each([
            "aria-labelledby",
            "aria-describedby",
            "aria-controls",
            "aria-owns",
            "aria-flowto",
            "aria-activedescendant",
            "aria-details",
            "aria-errormessage",
        ])("in %s follows each id and keeps its whitespace", (name) => {
            expect(scope.attributeValue(name, "title  d1\ne")).toBe(
                "egon-artwork-r1-actor_5f_1-title  egon-artwork-r1-actor_5f_1-d1\n" +
                    "egon-artwork-r1-actor_5f_1-e",
            );
        });

        // HTML splits an id list at ASCII whitespace alone.
        it("keeps an id with a no-break space whole", () => {
            expect(scope.attributeValue("aria-labelledby", "a\u00a0b")).toBe(
                "egon-artwork-r1-actor_5f_1-a_a0_b",
            );
        });

        it("in any other ARIA attribute stays", () => {
            expect(scope.attributeValue("aria-label", "t")).toBe("t");
        });
    });

    it.each([
        ["d", "M2 2h20"],
        ["class", "a"],
        ["data-part", "b"],
    ])("any other attribute, %s, stays", (name, value) => {
        expect(scope.attributeValue(name, value)).toBe(value);
    });
});
