import { beforeEach, describe, expect, it } from "vitest";

import {
    decodeUtf8Base64,
    encodeUtf8Base64,
    UNICODE_ICON_CONTENT,
    UNICODE_ICON_GEOMETRY,
    unicodeIconSource,
    type SvgRepresentation,
} from "../../../__tests__/fixtures/unicodeIcons";
import {
    EMBEDDED_PNG_BASE64,
    ILLUSTRATOR_INTERNAL_CSS_ICON,
    SPRITE_ICON,
    HOSTILE_DOCTYPE_ICONS,
} from "../../../__tests__/fixtures/editorIcons";
import {
    DomPurifyIconSanitizer,
    INERT_ICON_SVG,
} from "../DomPurifyIconSanitizer";

const SVG_NS = "http://www.w3.org/2000/svg";
const XLINK_NS = "http://www.w3.org/1999/xlink";
const PNG_1PX =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

function parse(svg: string): SVGSVGElement {
    const document = new DOMParser().parseFromString(svg, "image/svg+xml");
    return document.documentElement as unknown as SVGSVGElement;
}

function decodeSvgDataUrl(dataUrl: string): string {
    return decodeUtf8Base64(dataUrl.split(",")[1]);
}

function expectUnicodeIcon(svg: string): SVGSVGElement {
    const root = parse(svg);
    expect(root.querySelector("title")?.textContent).toBe(
        UNICODE_ICON_CONTENT.title,
    );
    expect(root.querySelector("desc")?.textContent).toBe(
        UNICODE_ICON_CONTENT.description,
    );
    expect(root.querySelector("text")?.childNodes[0]?.textContent).toBe(
        UNICODE_ICON_CONTENT.text,
    );
    expect(root.querySelector("tspan")?.textContent).toBe(
        UNICODE_ICON_CONTENT.tspan,
    );
    expect(root.querySelector("textPath")?.textContent).toBe(
        UNICODE_ICON_CONTENT.textPath,
    );
    expect(root.getAttribute("aria-label")).toBe(
        UNICODE_ICON_CONTENT.ariaLabel,
    );
    expect(root.getAttribute("data-label")).toBe(
        UNICODE_ICON_CONTENT.dataLabel,
    );
    expect(root.getAttribute("viewBox")).toBe(UNICODE_ICON_GEOMETRY.viewBox);
    expect(
        root.querySelector('[data-geometry="solid"]')?.getAttribute("d"),
    ).toBe(UNICODE_ICON_GEOMETRY.rect);
    return root;
}

describe("DomPurifyIconSanitizer", () => {
    let sanitizer: DomPurifyIconSanitizer;

    beforeEach(() => {
        sanitizer = new DomPurifyIconSanitizer();
    });

    it("preserves static SVG artwork, local references, and allowed presentation styles", () => {
        const safe = sanitizer.sanitize(`
            <svg xmlns="${SVG_NS}" viewBox="0 0 24 24">
              <defs>
                <linearGradient id="paint"><stop offset="0" style="stop-color:#fff;stop-opacity:.5;position:fixed"/></linearGradient>
                <clipPath id="clip"><rect width="12" height="12"/></clipPath>
                <mask id="fade"><rect width="24" height="24" fill="white"/></mask>
                <path id="reused" d="M1 1h2v2z"/>
              </defs>
              <g transform="translate(1 2)" style="fill:url(#paint);stroke:#123;background-image:url(https://example.test/x)">
                <path d="M0 0h20v20z" clip-path="url(#clip)" mask="url(#fade)"/>
                <use href="#reused"/>
                <text x="2" y="10">hello</text>
              </g>
            </svg>
        `);
        const root = parse(safe);

        expect(root.getAttribute("viewBox")).toBe("0 0 24 24");
        expect(root.querySelector("linearGradient")).not.toBeNull();
        expect(root.querySelector("clipPath")).not.toBeNull();
        expect(root.querySelector("mask")).not.toBeNull();
        expect(root.querySelector("g")?.getAttribute("transform")).toBe(
            "translate(1 2)",
        );
        expect(root.querySelector("g")?.style.fill).toContain("#paint");
        expect(root.querySelector("g")?.style.stroke).toBe("rgb(17, 34, 51)");
        expect(root.querySelector("g")?.style.position).toBe("");
        expect(root.querySelector("g")?.style.backgroundImage).toBe("");
        expect(
            root.querySelector("path[clip-path]")?.getAttribute("clip-path"),
        ).toBe("url(#clip)");
        expect(root.querySelector("use")?.getAttribute("href")).toBe("#reused");
        expect(root.querySelector("text")?.textContent).toBe("hello");
        expect(sanitizer.sanitize(safe)).toBe(safe);
    });

    it("removes active content, external URLs, animation, and embedded stylesheets", () => {
        const safe = sanitizer.sanitize(`
            <svg xmlns="${SVG_NS}" onload="window.__egonExecuted = true">
              <script>window.__egonExecuted = true</script>
              <style>@import url(https://example.test/x); path { fill: red }</style>
              <foreignObject><div xmlns="http://www.w3.org/1999/xhtml">active html</div></foreignObject>
              <animate attributeName="x" values="0;1"/>
              <a href="https://example.test"><path d="M0 0h1v1z"/></a>
              <image href="javascript:window.__egonExecuted=true"/>
              <path d="M0 0h20v20z" fill="url(https://example.test/paint)" style="filter:url(https://example.test/filter);fill:red" onclick="window.__egonExecuted=true"/>
            </svg>
        `);
        const root = parse(safe);

        expect(
            root.querySelector("script,style,foreignObject,animate"),
        ).toBeNull();
        expect(root.querySelector("div")).toBeNull();
        expect(root.querySelector("a")?.hasAttribute("href")).toBe(false);
        expect(root.querySelector("image")?.hasAttribute("href")).toBe(false);
        expect(root.querySelector("path")?.hasAttribute("onclick")).toBe(false);
        expect(root.querySelector("path")?.hasAttribute("fill")).toBe(false);
        const styledPath = root.querySelector<SVGPathElement>("path[style]");
        expect(styledPath?.style.filter).toBe("");
        expect(styledPath?.style.fill).toBe("red");
    });

    it("decodes and sanitizes SVG data URLs before re-encoding them", () => {
        const unsafeSvg = `<svg xmlns="${SVG_NS}" onload="window.__egonExecuted=true"><script>window.__egonExecuted=true</script><circle cx="5" cy="5" r="5"/></svg>`;
        const dataUrl = `data:image/svg+xml;base64,${btoa(unsafeSvg)}`;

        const safe = sanitizer.sanitize(dataUrl);
        const decoded = decodeSvgDataUrl(safe);

        expect(safe).toMatch(/^data:image\/svg\+xml;base64,/);
        expect(decoded).toContain("<circle");
        expect(decoded).not.toMatch(/onload|script|__egonExecuted/);
        expect(sanitizer.sanitize(safe)).toBe(safe);

        const percentEncoded = sanitizer.sanitize(
            `data:image/svg+xml;utf8,${encodeURIComponent(unsafeSvg)}`,
        );
        expect(percentEncoded).toMatch(/^data:image\/svg\+xml;base64,/);
        expect(decodeSvgDataUrl(percentEncoded)).not.toMatch(/onload|script/);
    });

    it.each<SvgRepresentation>(["raw", "base64", "percent"])(
        "preserves Unicode while normalizing %s SVG repeatedly",
        (representation) => {
            const safe = sanitizer.sanitize(unicodeIconSource(representation));
            const svg = safe.startsWith("data:")
                ? decodeSvgDataUrl(safe)
                : safe;

            expectUnicodeIcon(svg);
            expect(sanitizer.sanitize(safe)).toBe(safe);
        },
    );

    it.each<SvgRepresentation>(["raw", "base64", "percent"])(
        "recolors %s SVG without changing its Unicode or geometry",
        (representation) => {
            const rendered = sanitizer.prepareForRendering(
                unicodeIconSource(representation),
                "#7a21c4",
            );
            const renderedRoot = parse(rendered);
            let artworkRoot = renderedRoot;

            if (representation !== "raw") {
                const href = renderedRoot
                    .querySelector("image")
                    ?.getAttribute("href");
                expect(href).toMatch(/^data:image\/svg\+xml;base64,/);
                artworkRoot = expectUnicodeIcon(decodeSvgDataUrl(href!));
            } else {
                expectUnicodeIcon(rendered);
            }

            expect(
                artworkRoot
                    .querySelector('[data-geometry="solid"]')
                    ?.getAttribute("fill"),
            ).toBe("#7a21c4");
        },
    );

    it("rejects Base64 whose decoded SVG bytes are malformed UTF-8", () => {
        const invalidUtf8 = Uint8Array.of(
            ...new TextEncoder().encode(`<svg xmlns="${SVG_NS}"><text>`),
            0xc3,
            0x28,
            ...new TextEncoder().encode("</text></svg>"),
        );
        let binary = "";
        for (const byte of invalidUtf8) binary += String.fromCharCode(byte);

        expect(
            sanitizer.sanitize(`data:image/svg+xml;base64,${btoa(binary)}`),
        ).toBe(INERT_ICON_SVG);
    });

    it("retains supported raster data and rejects malformed or disguised payloads", () => {
        const png = `data:image/png;base64,${PNG_1PX}`;

        expect(sanitizer.sanitize(png)).toBe(png);
        expect(sanitizer.sanitize("data:image/png;base64,not-base64")).toBe(
            INERT_ICON_SVG,
        );
        expect(
            sanitizer.sanitize(`data:image/png;base64,${btoa("<svg/>")}`),
        ).toBe(INERT_ICON_SVG);
        expect(sanitizer.sanitize("data:text/html;base64,PHNjcmlwdD4=")).toBe(
            INERT_ICON_SVG,
        );
    });

    it("uses an inert, idempotent fallback for malformed or removed artwork", () => {
        expect(sanitizer.sanitize("<svg><path></svg>")).toBe(INERT_ICON_SVG);
        expect(
            sanitizer.sanitize(
                `<svg xmlns="${SVG_NS}"><script>alert(1)</script></svg>`,
            ),
        ).toBe(INERT_ICON_SVG);
        expect(
            sanitizer.sanitize(
                `<svg xmlns="${SVG_NS}"><defs><path id="unused" d="M0 0h1v1z"/></defs></svg>`,
            ),
        ).toBe(INERT_ICON_SVG);
        expect(
            sanitizer.sanitize(
                `<svg xmlns="${SVG_NS}"><image href="https://example.test/x.png"/></svg>`,
            ),
        ).toBe(INERT_ICON_SVG);
        expect(sanitizer.sanitize(INERT_ICON_SVG)).toBe(INERT_ICON_SVG);
    });

    it("normalizes safe standalone SVG snippets that omit xmlns", () => {
        const safe = sanitizer.sanitize('<svg><path d="M0 0h1v1z"/></svg>');

        expect(parse(safe).namespaceURI).toBe(SVG_NS);
        expect(parse(safe).querySelector("path")?.namespaceURI).toBe(SVG_NS);
    });

    it("sanitizes again after DOM-based recoloring and data-URL wrapping", () => {
        const unsafe = `<svg xmlns="${SVG_NS}" onload="window.__egonExecuted=true"><path d="M0 0h20v20z" fill="red"/></svg>`;
        const rendered = sanitizer.prepareForRendering(
            unsafe,
            `red" onload="window.__egonExecuted=true`,
        );
        const root = parse(rendered);

        expect(root.hasAttribute("onload")).toBe(false);
        expect(root.querySelector("script")).toBeNull();
        expect(root.querySelector("path")?.hasAttribute("onload")).toBe(false);
        expect(root.querySelector("path")?.hasAttribute("fill")).toBe(false);

        const raster = sanitizer.prepareForRendering(
            `data:image/png;base64,${PNG_1PX}`,
            "#000",
        );
        expect(parse(raster).querySelector("image")?.getAttribute("href")).toBe(
            `data:image/png;base64,${PNG_1PX}`,
        );
    });

    describe("icons saved by SVG editors", () => {
        const ARTWORK = '<path d="M2 2h20v20H2z"/>';

        it("keeps nested image data URLs whose base64 is wrapped over several lines", () => {
            const nestedSvg = `<svg xmlns="${SVG_NS}"><circle cx="5" cy="5" r="5"/></svg>`;
            const nestedBase64 = btoa(nestedSvg);
            const wrappedSvgBase64 = `${nestedBase64.slice(0, 20)}&#13;&#10;${nestedBase64.slice(20, 40)}&#9;${nestedBase64.slice(40)} `;
            const wrappedPngBase64 = `${EMBEDDED_PNG_BASE64.slice(0, 50)}&#10;${EMBEDDED_PNG_BASE64.slice(50)}`;

            const root = parse(
                sanitizer.sanitize(
                    `<svg xmlns="${SVG_NS}">` +
                        `<image href="data:image/svg+xml;base64,${wrappedSvgBase64}"/>` +
                        `<image href="data:image/png;base64,${wrappedPngBase64}"/>` +
                        `</svg>`,
                ),
            );
            const [svgImage, pngImage] = Array.from(
                root.querySelectorAll("image"),
            );

            expect(
                parse(
                    decodeSvgDataUrl(svgImage.getAttribute("href")!),
                ).querySelector("circle"),
            ).not.toBeNull();
            expect(pngImage.getAttribute("href")).toBe(
                `data:image/png;base64,${EMBEDDED_PNG_BASE64}`,
            );
        });

        it("keeps an icon data URL whose base64 is wrapped with any ASCII whitespace", () => {
            const wrapped = `${EMBEDDED_PNG_BASE64.slice(0, 20)}\r\n${EMBEDDED_PNG_BASE64.slice(20, 40)}\t${EMBEDDED_PNG_BASE64.slice(40, 60)}\f${EMBEDDED_PNG_BASE64.slice(60)} `;

            expect(sanitizer.sanitize(`data:image/png;base64,${wrapped}`)).toBe(
                `data:image/png;base64,${EMBEDDED_PNG_BASE64}`,
            );
        });

        it("still rejects wrapped base64 that is not valid once the whitespace is gone", () => {
            expect(
                sanitizer.sanitize(
                    `data:image/png;base64,${EMBEDDED_PNG_BASE64.slice(0, 50)}\n${EMBEDDED_PNG_BASE64.slice(51)}`,
                ),
            ).toBe(INERT_ICON_SVG);
            expect(
                sanitizer.sanitize(
                    `data:image/png;base64,${EMBEDDED_PNG_BASE64.slice(0, 50)}\v${EMBEDDED_PNG_BASE64.slice(50)}`,
                ),
            ).toBe(INERT_ICON_SVG);
        });

        it("drops an external DTD reference instead of storing it", () => {
            const safe = sanitizer.sanitize(
                `<?xml version="1.0"?><!DOCTYPE svg SYSTEM "https://attacker.test/evil.dtd"><svg xmlns="${SVG_NS}">${ARTWORK}</svg>`,
            );

            expect(safe).toBe(`<svg xmlns="${SVG_NS}">${ARTWORK}</svg>`);
        });

        it.each(HOSTILE_DOCTYPE_ICONS)(
            "rejects a DOCTYPE with $attack",
            ({ svg }) => {
                expect(sanitizer.sanitize(svg)).toBe(INERT_ICON_SVG);
                expect(
                    sanitizer.sanitize(
                        `data:image/svg+xml;base64,${encodeUtf8Base64(svg)}`,
                    ),
                ).toBe(`data:image/svg+xml;base64,${btoa(INERT_ICON_SVG)}`);
                const nested = parse(
                    sanitizer.sanitize(
                        `<svg xmlns="${SVG_NS}">${ARTWORK}<image href="data:image/svg+xml;base64,${encodeUtf8Base64(svg)}"/></svg>`,
                    ),
                );
                expect(
                    decodeSvgDataUrl(
                        nested.querySelector("image")?.getAttribute("href") ??
                            "",
                    ),
                ).toBe(INERT_ICON_SVG);
            },
        );
    });

    describe("editor output with sprites, internal CSS and wrapped base64", () => {
        it("draws a sprite icon whose use elements refer to symbols by href and by xlink:href", () => {
            const root = parse(sanitizer.sanitize(SPRITE_ICON.svg));
            const [byHref, byXlink] = Array.from(root.querySelectorAll("use"));

            expect(
                root
                    .querySelector("symbol#icon-person path")
                    ?.getAttribute("d"),
            ).toBe("M4 22c0-6 4-9 8-9s8 3 8 9z");
            expect(
                root
                    .querySelector("symbol#icon-badge circle")
                    ?.getAttribute("r"),
            ).toBe("4");
            expect(byHref.getAttribute("href")).toBe("#icon-person");
            expect(byHref.hasAttributeNS(XLINK_NS, "href")).toBe(false);
            expect(byXlink.getAttributeNS(XLINK_NS, "href")).toBe(
                "#icon-badge",
            );
            expect(byXlink.hasAttributeNS(null, "href")).toBe(false);
        });

        it("stores a sprite sheet that draws none of its symbols as the inert SVG", () => {
            expect(
                sanitizer.sanitize(
                    `<svg xmlns="${SVG_NS}"><symbol id="icon-person"><path d="M0 0h1v1z"/></symbol></svg>`,
                ),
            ).toBe(INERT_ICON_SVG);
        });

        // DOMPurify guards against DOM clobbering: an id such as `head` or
        // `title` would shadow a document property once the icon is drawn.
        it("removes an id that names a document property, so a use of it refers to nothing", () => {
            const root = parse(
                sanitizer.sanitize(
                    `<svg xmlns="${SVG_NS}"><path id="head" d="M0 0h1v1z"/><use href="#head"/></svg>`,
                ),
            );

            expect(root.querySelector("path")?.hasAttribute("id")).toBe(false);
            expect(root.querySelector("use")?.getAttribute("href")).toBe(
                "#head",
            );
        });

        it("keeps an embedded image referred to by xlink:href in the XLink namespace", () => {
            const image = parse(
                sanitizer.sanitize(
                    `<svg xmlns="${SVG_NS}" xmlns:xlink="${XLINK_NS}"><image xlink:href="data:image/png;base64,${EMBEDDED_PNG_BASE64.slice(0, 40)}&#10;${EMBEDDED_PNG_BASE64.slice(40)}"/></svg>`,
                ),
            ).querySelector("image");

            expect(image?.getAttributeNS(XLINK_NS, "href")).toBe(
                `data:image/png;base64,${EMBEDDED_PNG_BASE64}`,
            );
            expect(image?.hasAttributeNS(null, "href")).toBe(false);
        });

        it("drops Illustrator's internal CSS, so its shapes keep their geometry but not its colours", () => {
            const safe = sanitizer.sanitize(ILLUSTRATOR_INTERNAL_CSS_ICON.svg);
            const root = parse(safe);

            expect(root.querySelector("style")).toBeNull();
            expect(safe).not.toContain(".st0");
            expect(root.hasAttribute("style")).toBe(false);
            expect(root.querySelector("rect")?.getAttribute("width")).toBe(
                "18",
            );
            expect(root.querySelector("rect")?.hasAttribute("fill")).toBe(
                false,
            );
            expect(root.querySelector("polygon")?.getAttribute("points")).toBe(
                "5,7 12,12 19,7",
            );
        });

        it("keeps an SVG data URL whose base64 is wrapped at 76 columns", () => {
            const base64 = encodeUtf8Base64(SPRITE_ICON.svg);
            const wrapped = base64.match(/.{1,76}/g)!.join("\r\n");

            const safe = sanitizer.sanitize(
                `data:image/svg+xml;base64,${wrapped}`,
            );

            expect(safe).toMatch(/^data:image\/svg\+xml;base64,[^\s]+$/);
            expect(
                parse(decodeSvgDataUrl(safe))
                    .querySelector("symbol#icon-person path")
                    ?.getAttribute("d"),
            ).toBe("M4 22c0-6 4-9 8-9s8 3 8 9z");
        });
    });

    describe("raster data URLs", () => {
        function bytes(...parts: (string | number)[]): number[] {
            return parts.flatMap((part) =>
                typeof part === "string"
                    ? Array.from(part, (character) => character.charCodeAt(0))
                    : [part],
            );
        }

        // The sanitizer reads only the signature; the zeros stand in for the
        // image data behind it.
        function rasterDataUrl(mime: string, signature: number[]): string {
            const padded = [...signature, ...new Array<number>(12).fill(0)];
            return `data:${mime};base64,${btoa(String.fromCharCode(...padded))}`;
        }

        const RIFF_SIZE = [0x24, 0x00, 0x00, 0x00];

        it.each([
            {
                image: "a JPEG",
                mime: "image/jpeg",
                signature: bytes(0xff, 0xd8, 0xff, 0xe0),
            },
            {
                image: "a GIF87a",
                mime: "image/gif",
                signature: bytes("GIF87a"),
            },
            {
                image: "a GIF89a",
                mime: "image/gif",
                signature: bytes("GIF89a"),
            },
            {
                image: "a WebP",
                mime: "image/webp",
                signature: bytes("RIFF", ...RIFF_SIZE, "WEBP"),
            },
        ])(
            "keeps $image whose signature matches its type",
            ({ mime, signature }) => {
                const dataUrl = rasterDataUrl(mime, signature);

                expect(sanitizer.sanitize(dataUrl)).toBe(dataUrl);
            },
        );

        it.each([
            {
                image: "a JPEG without its third marker byte",
                mime: "image/jpeg",
                signature: bytes(0xff, 0xd8, 0x00),
            },
            {
                image: "a GIF of an unknown version",
                mime: "image/gif",
                signature: bytes("GIF88a"),
            },
            {
                image: "a GIF87 without its final letter",
                mime: "image/gif",
                signature: bytes("GIF87b"),
            },
            {
                image: "a GIF89 without its final letter",
                mime: "image/gif",
                signature: bytes("GIF89b"),
            },
            ...["XEBP", "WXBP", "WEXP", "WEBX"].map((formType) => ({
                image: `a RIFF file of form type ${formType}`,
                mime: "image/webp",
                signature: bytes("RIFF", ...RIFF_SIZE, formType),
            })),
            {
                image: "a WebP without its RIFF header",
                mime: "image/webp",
                signature: bytes("RIFX", ...RIFF_SIZE, "WEBP"),
            },
            {
                image: "a PNG declared as JPEG",
                mime: "image/jpeg",
                signature: bytes(0x89, "PNG", 0x0d, 0x0a, 0x1a, 0x0a),
            },
            {
                image: "a JPEG declared as WebP",
                mime: "image/webp",
                signature: bytes(0xff, 0xd8, 0xff, 0xe0),
            },
        ])("rejects $image", ({ mime, signature }) => {
            expect(sanitizer.sanitize(rasterDataUrl(mime, signature))).toBe(
                INERT_ICON_SVG,
            );
        });
    });

    describe("SVG images nested in SVG images", () => {
        const CIRCLE_ICON = `<svg xmlns="${SVG_NS}"><circle cx="5" cy="5" r="5"/></svg>`;

        function inImage(svg: string): string {
            return `<svg xmlns="${SVG_NS}"><path d="M0 0h1v1z"/><image href="data:image/svg+xml;base64,${btoa(svg)}"/></svg>`;
        }

        /** The icon and every SVG its images carry, outermost first. */
        function imageChain(svg: string): string[] {
            const chain = [svg];
            let href = parse(svg).querySelector("image")?.getAttribute("href");
            while (href) {
                const nested = decodeSvgDataUrl(href);
                chain.push(nested);
                href = parse(nested)
                    .querySelector("image")
                    ?.getAttribute("href");
            }
            return chain;
        }

        it("keeps images nested three deep", () => {
            const chain = imageChain(
                sanitizer.sanitize(inImage(inImage(inImage(CIRCLE_ICON)))),
            );

            expect(chain).toHaveLength(4);
            expect(
                parse(chain[3]).querySelector("circle")?.getAttribute("r"),
            ).toBe("5");
        });

        it("drops the reference of an image nested four deep", () => {
            const chain = imageChain(
                sanitizer.sanitize(
                    inImage(inImage(inImage(inImage(CIRCLE_ICON)))),
                ),
            );

            expect(chain).toHaveLength(4);
            const deepest = parse(chain[3]);
            expect(deepest.querySelector("path")?.getAttribute("d")).toBe(
                "M0 0h1v1z",
            );
            expect(deepest.querySelector("image")?.hasAttribute("href")).toBe(
                false,
            );
        });
    });
});
