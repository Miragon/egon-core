import { describe, it, expect } from "vitest";
import { Viewport } from "../Viewport";

describe("Viewport (Value Object)", () => {
    it("should be immutable", () => {
        const viewport = new Viewport(0, 0, 100, 100);
        expect(Object.isFrozen(viewport)).toBe(true);
    });

    it("should compare equality by value", () => {
        const v1 = new Viewport(0, 0, 100, 100);
        const v2 = new Viewport(0, 0, 100, 100);
        const v3 = new Viewport(10, 10, 100, 100);

        expect(v1.equals(v2)).toBe(true);
        expect(v1.equals(v3)).toBe(false);
    });

    it("should convert to and from plain object", () => {
        const viewport = new Viewport(10, 20, 800, 600);
        const data = viewport.toPlainObject();
        const restored = Viewport.fromPlainObject(data);

        expect(restored.equals(viewport)).toBe(true);
    });
});

describe("Viewport from a host's view state", () => {
    it("reads the four fields of a view state", () => {
        const viewport = Viewport.fromViewState({
            x: -20,
            y: 30.5,
            width: 640,
            height: 480,
        });

        expect(viewport.toPlainObject()).toEqual({
            x: -20,
            y: 30.5,
            width: 640,
            height: 480,
        });
    });

    it("ignores the extra fields of a diagram-js viewbox", () => {
        const viewport = Viewport.fromViewState({
            x: 1,
            y: 2,
            width: 3,
            height: 4,
            scale: 1.25,
            inner: { x: 0, y: 0, width: 10, height: 10 },
        });

        expect(viewport.toPlainObject()).toEqual({
            x: 1,
            y: 2,
            width: 3,
            height: 4,
        });
    });

    it.each([
        ["undefined", undefined],
        ["null", null],
        ["a number", 3],
        ["a missing field", { x: 0, y: 0, width: 10 }],
        ["a field that is text", { x: "0", y: 0, width: 10, height: 10 }],
        ["an infinite field", { x: Infinity, y: 0, width: 10, height: 10 }],
        [
            "a field that is not a number",
            { x: 0, y: NaN, width: 10, height: 10 },
        ],
        ["a width of zero", { x: 0, y: 0, width: 0, height: 10 }],
        ["a height of zero", { x: 0, y: 0, width: 10, height: 0 }],
        ["a negative height", { x: 0, y: 0, width: 10, height: -1 }],
    ])("rejects %s", (_label, state) => {
        expect(() => Viewport.fromViewState(state)).toThrow(
            new TypeError(
                "A view state is { x, y, width, height } with finite numbers and a positive width and height",
            ),
        );
    });

    it("accepts the smallest positive size", () => {
        expect(
            Viewport.fromViewState({
                x: 0,
                y: 0,
                width: Number.MIN_VALUE,
                height: Number.MIN_VALUE,
            }).width,
        ).toBe(Number.MIN_VALUE);
    });
});
