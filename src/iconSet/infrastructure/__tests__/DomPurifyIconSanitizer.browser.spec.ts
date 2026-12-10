// Browser tier: editor output declares redundant prefixes such as `xmlns:svg`.
// jsdom then reserializes the root as `<svg:svg>`, while Chromium keeps the
// parsed prefix, so only Chromium shows what hosts get from these icons.
import { beforeEach, describe, expect, it } from "vitest";

import {
    EDITOR_ICONS,
    HOSTILE_DOCTYPE_ICONS,
    INKSCAPE_CLONE_ICON,
    type EditorIcon,
} from "../../../__tests__/fixtures/editorIcons";
import {
    decodeUtf8Base64,
    encodeUtf8Base64,
} from "../../../__tests__/fixtures/unicodeIcons";
import {
    DomPurifyIconSanitizer,
    INERT_ICON_SVG,
} from "../DomPurifyIconSanitizer";

const XLINK_NS = "http://www.w3.org/1999/xlink";

function expectEditorArtwork(svg: string, icon: EditorIcon): void {
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).not.toMatch(/<\?xml|<!DOCTYPE|<!--/);

    const root = new DOMParser().parseFromString(svg, "image/svg+xml")
        .documentElement as Element;
    expect(
        root
            .querySelector(icon.artwork.selector)
            ?.getAttribute(icon.artwork.attribute),
    ).toBe(icon.artwork.value);
    if (icon.embeddedImage) {
        expect(
            root.querySelector("image")?.getAttributeNS(XLINK_NS, "href"),
        ).toBe(icon.embeddedImage);
    }
}

describe("DomPurifyIconSanitizer with icons saved by SVG editors (browser)", () => {
    let sanitizer: DomPurifyIconSanitizer;

    beforeEach(() => {
        sanitizer = new DomPurifyIconSanitizer();
    });

    it.each(EDITOR_ICONS)(
        "keeps the artwork of a raw $editor icon and drops its prolog",
        (icon) => {
            const safe = sanitizer.sanitize(icon.svg);

            expectEditorArtwork(safe, icon);
            expect(sanitizer.sanitize(safe)).toBe(safe);
        },
    );

    it.each(EDITOR_ICONS)(
        "keeps the artwork of a $editor icon stored as an SVG data URL",
        (icon) => {
            const safe = sanitizer.sanitize(
                `data:image/svg+xml;base64,${encodeUtf8Base64(icon.svg)}`,
            );

            expect(safe).toMatch(/^data:image\/svg\+xml;base64,/);
            expectEditorArtwork(decodeUtf8Base64(safe.split(",")[1]), icon);
            expect(sanitizer.sanitize(safe)).toBe(safe);
        },
    );

    it.each(EDITOR_ICONS)(
        "removes what is not static artwork from a $editor icon",
        (icon) => {
            const safe = sanitizer.sanitize(icon.svg);

            expect(safe).not.toMatch(
                /sodipodi|inkscape:|rdf:|cc:|dc:|foreignObject|<div/,
            );
        },
    );

    it("keeps an Inkscape clone, arc and text without Inkscape's namespaces", () => {
        const safe = sanitizer.sanitize(INKSCAPE_CLONE_ICON.svg);
        const root = new DOMParser().parseFromString(safe, "image/svg+xml")
            .documentElement as Element;
        const namespaces = Array.from(root.querySelectorAll("*")).flatMap(
            (element) => [
                element.namespaceURI,
                ...Array.from(element.attributes, (a) => a.namespaceURI),
            ],
        );

        expect(root.querySelector("path#arc1")?.getAttribute("d")).toBe(
            "M 10,6 A 4,4 0 0 1 6,10 4,4 0 0 1 2,6 4,4 0 0 1 6,2 4,4 0 0 1 10,6 Z",
        );
        expect(
            root.querySelector("use#clone1")?.getAttributeNS(XLINK_NS, "href"),
        ).toBe("#arc1");
        expect(root.querySelector("text tspan")?.textContent).toBe("Egon");
        expect(root.querySelector("defs")?.children).toHaveLength(0);
        expect(namespaces).not.toContain(
            "http://www.inkscape.org/namespaces/inkscape",
        );
        expect(namespaces).not.toContain(
            "http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd",
        );
    });

    // Chromium's XML parser, not jsdom's, is the one an attacker faces.
    it.each(HOSTILE_DOCTYPE_ICONS)(
        "rejects a DOCTYPE with $attack",
        ({ svg }) => {
            expect(sanitizer.sanitize(svg)).toBe(INERT_ICON_SVG);
            expect(
                sanitizer.sanitize(
                    `data:image/svg+xml;base64,${encodeUtf8Base64(svg)}`,
                ),
            ).toBe(`data:image/svg+xml;base64,${btoa(INERT_ICON_SVG)}`);
        },
    );
});
