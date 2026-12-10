import { describe, expect, it } from "vitest";

import {
    hexToRGBA,
    isSupportedColor,
    isValidHex,
    rgbaToHex,
    toRgbaHex,
} from "../colorConverter";

describe("rgbaToHex", () => {
    it.each([
        ["rgb(255, 0, 16)", "#ff0010ff"],
        ["rgba(255, 0, 16, 0)", "#ff001000"],
        ["rgba(12.4, 127.5, 254.6, .5)", "#0c80ff80"],
        ["  RGB( 1 , 2 , 3 )  ", "#010203ff"],
        ["RgBa( 1, 2, 3, 1 )", "#010203ff"],
        ["rgba(.25, .25, .25 , .25)", "#00000040"],
        ["rgba(1.25, 2.25, 3.25, 00.25)", "#01020340"],
    ])("converts %s to an eight-digit hex color", (input, expected) => {
        expect(rgbaToHex(input)).toBe(expected);
    });

    it.each(["#abc", "#abcd", "#aabbcc", "#AABBCCDD"])(
        "preserves valid hex input %s",
        (input) => {
            expect(rgbaToHex(input)).toBe(input);
        },
    );

    it.each([
        "black",
        "",
        "rgb(1, 2)",
        "rgba(1, 2, 3)",
        "rgb(1, 2, 3, .5)",
        "rgba(1, 2, 3, .5) trailing",
        "hsl(0, 100%, 50%)",
        "rgb(100% 0% 0%)",
        "rgb(256, 0, 0)",
        "rgb(0, 0, 255.1)",
        "rgba(0, 0, 0, 1.1)",
        "rgba(0, 0, 0, -0.1)",
        "#1234567",
        "x rgb(1, 2, 3)",
    ])("preserves unsupported or invalid input %s", (input) => {
        expect(rgbaToHex(input)).toBe(input);
    });
});

describe("isValidHex", () => {
    it.each(["#abc", "#abcd", "#aabbcc", "#AABBCCDD"])(
        "accepts the hex color %s",
        (input) => {
            expect(isValidHex(input)).toBe(true);
        },
    );

    it.each(["abc", "#ab", "#abcde", "#aabbccd", "#abg", "x#abc", "#abc "])(
        "rejects %j",
        (input) => {
            expect(isValidHex(input)).toBe(false);
        },
    );
});

describe("hexToRGBA", () => {
    it.each([
        ["#abc", "rgba(170,187,204,1)"],
        ["#abcd", "rgba(170,187,204,0.867)"],
        ["#aabbcc", "rgba(170,187,204,1)"],
        ["#aabbcc80", "rgba(170,187,204,0.502)"],
        ["#ff000081", "rgba(255,0,0,0.506)"],
    ])("converts valid hex color %s", (input, expected) => {
        expect(hexToRGBA(input)).toBe(expected);
    });

    it("rejects seven-digit hex colors", () => {
        expect(() => hexToRGBA("#1234567")).toThrow("Invalid HEX");
    });

    // A picker confirmed untouched must hand back the color it was offered.
    it("converts back to the same hex color for every alpha", () => {
        const alphaBytes = Array.from({ length: 256 }, (_, byte) =>
            byte.toString(16).padStart(2, "0"),
        );
        const changed = alphaBytes
            .map((alpha) => `#ff0000${alpha}`)
            .filter((hex) => rgbaToHex(hexToRGBA(hex)) !== hex);

        expect(changed).toEqual([]);
    });
});

describe("toRgbaHex", () => {
    it.each([
        ["#E92323FF", "#e92323ff"],
        ["#e92323", "#e92323ff"],
        ["#f00", "#ff0000ff"],
        ["#F008", "#ff000088"],
        ["#ff000081", "#ff000081"],
        ["rgb(255, 0, 16)", "#ff0010ff"],
        ["rgba(255, 0, 0, 0.506)", "#ff000081"],
    ])("writes %s as lowercase eight-digit hex", (input, expected) => {
        expect(toRgbaHex(input)).toBe(expected);
    });

    it.each(["black", "", "#1234567", "rgb(256, 0, 0)"])(
        "has no hex form for the unsupported color %j",
        (input) => {
            expect(toRgbaHex(input)).toBeUndefined();
        },
    );
});

describe("isSupportedColor", () => {
    it.each(["#abc", "#AABBCCDD", "rgb(255, 0, 16)", "rgba(1, 2, 3, .5)"])(
        "accepts %j",
        (input) => {
            expect(isSupportedColor(input)).toBe(true);
        },
    );

    it.each([
        "black",
        "",
        "#1234567",
        "rgb(256, 0, 0)",
        " #abc",
        " rgb(1, 2, 3)",
        "rgb(1, 2, 3) ",
    ])("rejects %j", (input) => {
        expect(isSupportedColor(input)).toBe(false);
    });

    it.each([undefined, null, 0xabc, { color: "#abc" }])(
        "rejects the non-string %j",
        (input) => {
            expect(isSupportedColor(input)).toBe(false);
        },
    );
});
