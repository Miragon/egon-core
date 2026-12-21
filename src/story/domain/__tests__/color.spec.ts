import { describe, expect, it } from "vitest";

import {
    DEFAULT_COLOR,
    colorIncludesIncomingConnection,
    colorToStore,
    decideRecoloring,
    isDefaultColor,
    isSameColor,
} from "../color";
import { ElementType } from "../elementTypes";
import { toRgbaHex } from "../../../shared/domain/colorConverter";

describe("DEFAULT_COLOR", () => {
    it("is opaque black, the color of the notation", () => {
        expect(toRgbaHex(DEFAULT_COLOR)).toBe("#000000ff");
    });
});

describe("isDefaultColor", () => {
    it("treats every literal historical versions wrote for the default as default", () => {
        // Older renderers persisted `"black"`: default in intent, but not equal
        // to DEFAULT_COLOR as a string.
        expect(isDefaultColor("black")).toBe(true);
        expect(isDefaultColor("#000")).toBe(true);
        expect(isDefaultColor("#000000")).toBe(true);
        expect(isDefaultColor(DEFAULT_COLOR)).toBe(true);
    });

    it("ignores case and surrounding whitespace", () => {
        expect(isDefaultColor("BLACK")).toBe(true);
        expect(isDefaultColor("#000000".toUpperCase())).toBe(true);
        expect(isDefaultColor("  #000  ")).toBe(true);
    });

    it("treats a missing colour as default", () => {
        // Absent means "the renderer decides"; "" is no choice either.
        expect(isDefaultColor(undefined)).toBe(true);
        expect(isDefaultColor(null)).toBe(true);
        expect(isDefaultColor("")).toBe(true);
    });

    it("reports a colour the user actually picked", () => {
        expect(isDefaultColor("#ff0000")).toBe(false);
        expect(isDefaultColor("white")).toBe(false);
        // Near-misses stay custom: only the exact literals count, so a dark grey
        // is not silently laundered into "no choice made".
        expect(isDefaultColor("#000001")).toBe(false);
        expect(isDefaultColor("#0000")).toBe(false);
        expect(isDefaultColor("rgb(0, 0, 0)")).toBe(false);
    });
});

describe("isSameColor", () => {
    it("matches a color with itself", () => {
        expect(isSameColor("#8844cc", "#8844cc")).toBe(true);
    });

    it("tells two different colors apart", () => {
        expect(isSameColor("#8844cc", "#112233")).toBe(false);
        expect(isSameColor(undefined, "#8844cc")).toBe(false);
        expect(isSameColor("#8844cc", undefined)).toBe(false);
    });

    it("matches every way of writing the default with any other", () => {
        expect(isSameColor(undefined, "#000000")).toBe(true);
        expect(isSameColor("black", "#000")).toBe(true);
        expect(isSameColor(null, undefined)).toBe(true);
    });

    it.each([
        ["#E92323FF", "#e92323ff"],
        ["#e92323", "#e92323ff"],
        ["#f00", "#ff0000"],
        ["#ff000081", "rgba(255, 0, 0, 0.506)"],
        ["rgb(1, 2, 3)", "#010203"],
    ])("matches %s with %s, which write the same color", (current, next) => {
        expect(isSameColor(current, next)).toBe(true);
    });

    it("tells colors apart that differ in one alpha step", () => {
        expect(isSameColor("#ff000081", "#ff000082")).toBe(false);
        expect(isSameColor("#ff000081", "#ff0000")).toBe(false);
    });

    it("tells an unsupported color apart from any other", () => {
        expect(isSameColor("white", "#ffffff")).toBe(false);
        expect(isSameColor("white", "red")).toBe(false);
    });
});

describe("colorToStore", () => {
    it("stores a picked color as given for an element without an alpha hex color", () => {
        expect(colorToStore(undefined, "rgba(1, 2, 3, .5)")).toBe(
            "rgba(1, 2, 3, .5)",
        );
        expect(colorToStore("#123456", "rgba(1, 2, 3, .5)")).toBe(
            "rgba(1, 2, 3, .5)",
        );
    });

    it("keeps an element with an alpha hex color in alpha hex", () => {
        expect(colorToStore("#1234", "rgba(1, 2, 3, .5)")).toBe("#01020380");
        expect(colorToStore("#12345680", "rgba(1, 2, 3, .5)")).toBe(
            "#01020380",
        );
    });
});

describe("colorIncludesIncomingConnection", () => {
    it("recolors an annotation with its annotation links", () => {
        expect(colorIncludesIncomingConnection(ElementType.ANNOTATION)).toBe(
            true,
        );
    });

    it("an annotation whose element type carries a suffix is recolored with its annotation links", () => {
        expect(
            colorIncludesIncomingConnection("domainStory:textAnnotationNote"),
        ).toBe(true);
    });

    it.each([
        "domainStory:actorPerson",
        "domainStory:workObjectDocument",
        "domainStory:group",
        "domainStory:activity",
        "domainStory:connection",
        "textAnnotation",
    ])("recolors %s without the connections that reach it", (type) => {
        expect(colorIncludesIncomingConnection(type)).toBe(false);
    });
});

describe("decideRecoloring", () => {
    const ACTOR = `${ElementType.ACTOR}Person`;

    it("recolors every target whose color changes, in target order", () => {
        expect(
            decideRecoloring(
                [
                    { id: "alice", type: ACTOR },
                    { id: "bob", type: ACTOR, color: "#112233" },
                ],
                "#8844cc",
            ),
        ).toEqual([
            { id: "alice", color: "#8844cc" },
            { id: "bob", color: "#8844cc" },
        ]);
    });

    it("leaves out a target that already shows the picked color", () => {
        expect(
            decideRecoloring(
                [
                    { id: "alice", type: ACTOR, color: "#8844cc" },
                    { id: "bob", type: ACTOR, color: "#112233" },
                ],
                "#8844cc",
            ),
        ).toEqual([{ id: "bob", color: "#8844cc" }]);
    });

    it("decides nothing when every target already shows the picked color", () => {
        expect(
            decideRecoloring(
                [
                    { id: "alice", type: ACTOR },
                    { id: "bob", type: ACTOR, color: "black" },
                ],
                "#000000",
            ),
        ).toEqual([]);
    });

    it("compares a target with an alpha hex color in alpha hex", () => {
        expect(
            decideRecoloring(
                [{ id: "alice", type: ACTOR, color: "#01020380" }],
                "rgba(1, 2, 3, .5)",
            ),
        ).toEqual([]);
        expect(
            decideRecoloring(
                [{ id: "alice", type: ACTOR, color: "#1234" }],
                "rgba(1, 2, 3, .5)",
            ),
        ).toEqual([{ id: "alice", color: "#01020380" }]);
    });

    it("leaves out a target confirmed with another spelling of its color", () => {
        expect(
            decideRecoloring(
                [
                    { id: "alice", type: ACTOR, color: "#FF000081" },
                    { id: "bob", type: ACTOR, color: "#e92323ff" },
                ],
                "rgba(255,0,0,0.506)",
            ),
        ).toEqual([{ id: "bob", color: "#ff000081" }]);
    });

    it("recolors an annotation whose link still shows another color", () => {
        expect(
            decideRecoloring(
                [
                    {
                        id: "note",
                        type: ElementType.ANNOTATION,
                        color: "#8844cc",
                        incomingConnections: [{ color: "#112233" }],
                    },
                ],
                "#8844cc",
            ),
        ).toEqual([{ id: "note", color: "#8844cc" }]);
    });

    it("recolors an annotation whose second link alone shows another color", () => {
        expect(
            decideRecoloring(
                [
                    {
                        id: "note",
                        type: ElementType.ANNOTATION,
                        color: "#8844cc",
                        incomingConnections: [
                            { color: "#8844cc" },
                            { color: "#112233" },
                        ],
                    },
                ],
                "#8844cc",
            ),
        ).toEqual([{ id: "note", color: "#8844cc" }]);
    });

    it("leaves out an annotation that shows the picked color with all its links", () => {
        expect(
            decideRecoloring(
                [
                    {
                        id: "note",
                        type: ElementType.ANNOTATION,
                        color: "#8844cc",
                        incomingConnections: [
                            { color: "#8844cc" },
                            { color: "#8844CC" },
                        ],
                    },
                ],
                "#8844cc",
            ),
        ).toEqual([]);
    });

    it("leaves out an annotation that shows the picked color with its link", () => {
        expect(
            decideRecoloring(
                [
                    {
                        id: "note",
                        type: ElementType.ANNOTATION,
                        color: "#8844cc",
                        incomingConnections: [{ color: "#8844cc" }],
                    },
                    {
                        id: "loose note",
                        type: ElementType.ANNOTATION,
                        color: "#8844cc",
                    },
                ],
                "#8844cc",
            ),
        ).toEqual([]);
    });

    it("ignores the incoming connection of an element that is no annotation", () => {
        expect(
            decideRecoloring(
                [
                    {
                        id: "invoice",
                        type: `${ElementType.WORK_OBJECT}Document`,
                        color: "#8844cc",
                        incomingConnections: [{ color: "#112233" }],
                    },
                ],
                "#8844cc",
            ),
        ).toEqual([]);
    });
});
