import { afterEach, describe, expect, it } from "vitest";
import {
    UNICODE_ICON_CONTENT,
    UNICODE_ICON_SVG,
} from "../../../__tests__/fixtures/unicodeIcons";
import { IconCssInjector } from "../IconCssInjector";

const SCOPE_ID = "scope-a";

function scopedSelector(cssClassName: string, scopeId = SCOPE_ID): string {
    return `[data-egon-icon-scope="${scopeId}"] .${cssClassName}::before`;
}

function injectorFor(
    styleElement: HTMLStyleElement,
    scopeId = SCOPE_ID,
): IconCssInjector {
    return new IconCssInjector({ styleElement, scopeId });
}

describe("IconCssInjector", () => {
    const containers: HTMLElement[] = [];

    afterEach(() => {
        containers.splice(0).forEach((container) => container.remove());
    });

    /**
     * Attached because `HTMLStyleElement.sheet` stays `null` outside a
     * document. Detached-state cases inspect `textContent` before attaching.
     */
    function createStyleElement(): HTMLStyleElement {
        const container = document.createElement("div");
        document.body.appendChild(container);
        containers.push(container);

        const style = document.createElement("style");
        style.setAttribute("data-egon-icons-css", "");
        container.appendChild(style);
        return style;
    }

    function rulesOf(style: HTMLStyleElement): CSSStyleRule[] {
        return Array.from(style.sheet!.cssRules) as CSSStyleRule[];
    }

    function encodedSvg(rule: CSSStyleRule): string {
        const encoded = rule.cssText.match(/base64,([A-Za-z0-9+/=]+)/)![1]!;
        return new TextDecoder().decode(
            Uint8Array.from(atob(encoded), (character) =>
                character.charCodeAt(0),
            ),
        );
    }

    it("inserts a rule scoped to the configured session and exact class", () => {
        const styleElement = createStyleElement();

        injectorFor(styleElement).addIconStyles([
            { cssClassName: "icon-domain-story-my_icon_v2", artwork: "<svg/>" },
        ]);

        const rule = rulesOf(styleElement)[0]!;
        expect(rule.selectorText).toBe(
            scopedSelector("icon-domain-story-my_icon_v2"),
        );
        expect(rule.cssText).toContain("mask-image");
    });

    it("strips width/height from the SVG before encoding it", () => {
        const styleElement = createStyleElement();

        injectorFor(styleElement).addIconStyles([
            {
                cssClassName: "icon-domain-story-sized",
                artwork: '<svg width="24" height="24"><path/></svg>',
            },
        ]);

        expect(encodedSvg(rulesOf(styleElement)[0]!)).toBe(
            "<svg><path/></svg>",
        );
    });

    it("UTF-8 encodes Unicode metadata, text, and safe attributes exactly", () => {
        const styleElement = createStyleElement();

        injectorFor(styleElement).addIconStyles([
            {
                cssClassName: "icon-domain-story-text",
                artwork: UNICODE_ICON_SVG,
            },
        ]);

        const decoded = encodedSvg(rulesOf(styleElement)[0]!);
        expect(decoded).toBe(
            UNICODE_ICON_SVG.replace(' width="64"', "").replace(
                ' height="64"',
                "",
            ),
        );
        expect(decoded).toContain(
            `<title>${UNICODE_ICON_CONTENT.title}</title>`,
        );
        expect(decoded).toContain(
            `<desc>${UNICODE_ICON_CONTENT.description}</desc>`,
        );
        expect(decoded).toContain(UNICODE_ICON_CONTENT.text);
        expect(decoded).toContain(UNICODE_ICON_CONTENT.tspan);
        expect(decoded).toContain(UNICODE_ICON_CONTENT.textPath);
        expect(decoded).toContain(
            `aria-label="${UNICODE_ICON_CONTENT.ariaLabel}"`,
        );
        expect(decoded).toContain(
            `data-label="${UNICODE_ICON_CONTENT.dataLabel}"`,
        );
    });

    it("is a silent no-op when the stylesheet or scope is missing", () => {
        // A host booting the icon module without the modeler adapter gets no
        // `config.domainStoryIconStyleSheet` at all.
        expect(() =>
            new IconCssInjector().addIconStyles([
                { cssClassName: "icon-domain-story-x", artwork: "<svg/>" },
            ]),
        ).not.toThrow();
        expect(() =>
            new IconCssInjector({}).addIconStyles([
                { cssClassName: "icon-domain-story-x", artwork: "<svg/>" },
            ]),
        ).not.toThrow();

        const styleElement = createStyleElement();
        expect(() =>
            new IconCssInjector({ styleElement }).addIconStyles([
                { cssClassName: "icon-domain-story-x", artwork: "<svg/>" },
            ]),
        ).not.toThrow();
        expect(styleElement.textContent).toBe("");
    });

    it("retains a rule added while detached and activates it on attachment", () => {
        const container = document.createElement("div");
        containers.push(container);
        const styleElement = document.createElement("style");
        const injector = injectorFor(styleElement);

        injector.addIconStyles([
            {
                cssClassName: "icon-domain-story-late",
                artwork: "<svg>late</svg>",
            },
        ]);

        expect(styleElement.sheet).toBeNull();
        expect(styleElement.textContent).toContain(
            scopedSelector("icon-domain-story-late"),
        );

        container.appendChild(styleElement);
        document.body.appendChild(container);

        expect(rulesOf(styleElement)).toHaveLength(1);
        expect(encodedSvg(rulesOf(styleElement)[0]!)).toBe("<svg>late</svg>");
    });

    it("replaces a detached rule before attachment", () => {
        const container = document.createElement("div");
        containers.push(container);
        const styleElement = document.createElement("style");
        const injector = injectorFor(styleElement);

        injector.addIconStyles([
            { cssClassName: "icon-domain-story-late", artwork: "<svg>A</svg>" },
        ]);
        injector.addIconStyles([
            { cssClassName: "icon-domain-story-late", artwork: "<svg>B</svg>" },
        ]);
        container.appendChild(styleElement);
        document.body.appendChild(container);

        expect(rulesOf(styleElement)).toHaveLength(1);
        expect(encodedSvg(rulesOf(styleElement)[0]!)).toBe("<svg>B</svg>");
    });

    it("keeps and replaces rules across detach and reattach", () => {
        const styleElement = createStyleElement();
        const container = styleElement.parentElement!;
        const injector = injectorFor(styleElement);
        injector.addIconStyles([
            { cssClassName: "icon-domain-story-kept", artwork: "<svg>A</svg>" },
        ]);
        styleElement.remove();

        injector.addIconStyles([
            { cssClassName: "icon-domain-story-kept", artwork: "<svg>B</svg>" },
        ]);
        expect(styleElement.sheet).toBeNull();

        container.appendChild(styleElement);

        expect(rulesOf(styleElement)).toHaveLength(1);
        expect(encodedSvg(rulesOf(styleElement)[0]!)).toBe("<svg>B</svg>");
    });

    it("replaces a class rule instead of appending a duplicate", () => {
        const styleElement = createStyleElement();
        const injector = injectorFor(styleElement);

        injector.addIconStyles([
            { cssClassName: "icon-domain-story-same", artwork: "<svg>A</svg>" },
        ]);
        injector.addIconStyles([
            { cssClassName: "icon-domain-story-same", artwork: "<svg>B</svg>" },
        ]);

        // Reread `.sheet`: replacing style text may replace the CSSStyleSheet
        // object itself in a real browser.
        expect(rulesOf(styleElement)).toHaveLength(1);
        expect(encodedSvg(rulesOf(styleElement)[0]!)).toBe("<svg>B</svg>");
    });

    it("does not rewrite an unchanged class rule", () => {
        const styleElement = createStyleElement();
        const injector = injectorFor(styleElement);
        injector.addIconStyles([
            { cssClassName: "icon-domain-story-same", artwork: "<svg>A</svg>" },
        ]);
        const sheetAfterFirstWrite = styleElement.sheet;

        injector.addIconStyles([
            { cssClassName: "icon-domain-story-same", artwork: "<svg>A</svg>" },
        ]);

        expect(styleElement.sheet).toBe(sheetAfterFirstWrite);
        expect(rulesOf(styleElement)).toHaveLength(1);
    });

    describe("a batch of icons", () => {
        /** Each assignment of `textContent` is one mutation record. */
        function writesDuring(
            styleElement: HTMLStyleElement,
            action: () => void,
        ): number {
            const observer = new MutationObserver(() => {});
            observer.observe(styleElement, {
                childList: true,
                characterData: true,
                subtree: true,
            });
            action();
            const writes = observer.takeRecords().length;
            observer.disconnect();
            return writes;
        }

        it("writes the stylesheet once for a batch of icons", () => {
            const styleElement = createStyleElement();
            const injector = injectorFor(styleElement);

            const writes = writesDuring(styleElement, () =>
                injector.addIconStyles([
                    {
                        cssClassName: "icon-domain-story-a",
                        artwork: "<svg>A</svg>",
                    },
                    {
                        cssClassName: "icon-domain-story-b",
                        artwork: "<svg>B</svg>",
                    },
                    {
                        cssClassName: "icon-domain-story-c",
                        artwork: "<svg>C</svg>",
                    },
                ]),
            );

            expect(writes).toBe(1);
            expect(
                rulesOf(styleElement).map((rule) => [
                    rule.selectorText,
                    encodedSvg(rule),
                ]),
            ).toEqual([
                [scopedSelector("icon-domain-story-a"), "<svg>A</svg>"],
                [scopedSelector("icon-domain-story-b"), "<svg>B</svg>"],
                [scopedSelector("icon-domain-story-c"), "<svg>C</svg>"],
            ]);
        });

        it("does not write when no rule changes", () => {
            const styleElement = createStyleElement();
            const injector = injectorFor(styleElement);
            const styles = [
                {
                    cssClassName: "icon-domain-story-a",
                    artwork: "<svg>A</svg>",
                },
                {
                    cssClassName: "icon-domain-story-b",
                    artwork: "<svg>B</svg>",
                },
            ];
            injector.addIconStyles(styles);

            expect(
                writesDuring(styleElement, () => {
                    injector.addIconStyles(styles);
                    injector.addIconStyles([]);
                }),
            ).toBe(0);
        });

        it("writes once when one rule of a batch changes, keeping its place", () => {
            const styleElement = createStyleElement();
            const injector = injectorFor(styleElement);
            injector.addIconStyles([
                {
                    cssClassName: "icon-domain-story-a",
                    artwork: "<svg>A1</svg>",
                },
                {
                    cssClassName: "icon-domain-story-b",
                    artwork: "<svg>B</svg>",
                },
            ]);

            const writes = writesDuring(styleElement, () =>
                injector.addIconStyles([
                    {
                        cssClassName: "icon-domain-story-b",
                        artwork: "<svg>B</svg>",
                    },
                    {
                        cssClassName: "icon-domain-story-a",
                        artwork: "<svg>A2</svg>",
                    },
                ]),
            );

            expect(writes).toBe(1);
            expect(rulesOf(styleElement).map(encodedSvg)).toEqual([
                "<svg>A2</svg>",
                "<svg>B</svg>",
            ]);
        });
    });

    describe("clearing", () => {
        it("removes every rule from the stylesheet", () => {
            const styleElement = createStyleElement();
            const injector = injectorFor(styleElement);
            injector.addIconStyles([
                {
                    cssClassName: "icon-domain-story-a",
                    artwork: "<svg>A</svg>",
                },
            ]);
            injector.addIconStyles([
                {
                    cssClassName: "icon-domain-story-b",
                    artwork: "<svg>B</svg>",
                },
            ]);

            injector.clearIconStyles();

            expect(styleElement.textContent).toBe("");
            expect(rulesOf(styleElement)).toEqual([]);
        });

        it("shows only the rules added after it, a rule it removed included", () => {
            const styleElement = createStyleElement();
            const injector = injectorFor(styleElement);
            injector.addIconStyles([
                {
                    cssClassName: "icon-domain-story-a",
                    artwork: "<svg>A</svg>",
                },
            ]);
            injector.addIconStyles([
                {
                    cssClassName: "icon-domain-story-b",
                    artwork: "<svg>B</svg>",
                },
            ]);

            injector.clearIconStyles();
            injector.addIconStyles([
                {
                    cssClassName: "icon-domain-story-a",
                    artwork: "<svg>A</svg>",
                },
            ]);

            expect(
                rulesOf(styleElement).map((rule) => [
                    rule.selectorText,
                    encodedSvg(rule),
                ]),
            ).toEqual([
                [scopedSelector("icon-domain-story-a"), "<svg>A</svg>"],
            ]);
        });

        it("does nothing without a stylesheet", () => {
            expect(() => new IconCssInjector().clearIconStyles()).not.toThrow();
        });
    });

    it("retains distinct class rules when one class is replaced", () => {
        const styleElement = createStyleElement();
        const injector = injectorFor(styleElement);

        injector.addIconStyles([
            { cssClassName: "icon-domain-story-a", artwork: "<svg>A1</svg>" },
        ]);
        injector.addIconStyles([
            { cssClassName: "icon-domain-story-b", artwork: "<svg>B</svg>" },
        ]);
        injector.addIconStyles([
            { cssClassName: "icon-domain-story-a", artwork: "<svg>A2</svg>" },
        ]);

        expect(
            rulesOf(styleElement).map((rule) => [
                rule.selectorText,
                encodedSvg(rule),
            ]),
        ).toEqual([
            [scopedSelector("icon-domain-story-a"), "<svg>A2</svg>"],
            [scopedSelector("icon-domain-story-b"), "<svg>B</svg>"],
        ]);
    });

    it("uses last-publication precedence for sanitized-name collisions", () => {
        const styleElement = createStyleElement();
        const injector = injectorFor(styleElement);

        // The service sanitizes both source names to this same class before
        // reaching the port; the port therefore replaces by class identity.
        injector.addIconStyles([
            {
                cssClassName: "icon-domain-story-a_b",
                artwork: "<svg>dot</svg>",
            },
        ]);
        injector.addIconStyles([
            {
                cssClassName: "icon-domain-story-a_b",
                artwork: "<svg>space</svg>",
            },
        ]);

        expect(rulesOf(styleElement)).toHaveLength(1);
        expect(encodedSvg(rulesOf(styleElement)[0]!)).toBe("<svg>space</svg>");
    });

    it("writes only into its own sheet when two injectors coexist", () => {
        // A shared node would put B's rules in A's sheet, and destroying either
        // would remove the other's rules.
        const styleA = createStyleElement();
        const styleB = createStyleElement();

        injectorFor(styleA, "scope-a").addIconStyles([
            { cssClassName: "icon-domain-story-a", artwork: "<svg/>" },
        ]);
        injectorFor(styleB, "scope-b").addIconStyles([
            { cssClassName: "icon-domain-story-b", artwork: "<svg/>" },
        ]);

        expect(rulesOf(styleA).map((rule) => rule.selectorText)).toEqual([
            scopedSelector("icon-domain-story-a", "scope-a"),
        ]);
        expect(rulesOf(styleB).map((rule) => rule.selectorText)).toEqual([
            scopedSelector("icon-domain-story-b", "scope-b"),
        ]);
    });

    it("keeps replacement state owned by each injector", () => {
        const styleA = createStyleElement();
        const styleB = createStyleElement();
        const injectorA = injectorFor(styleA, "scope-a");
        const injectorB = injectorFor(styleB, "scope-b");

        injectorA.addIconStyles([
            {
                cssClassName: "icon-domain-story-shared",
                artwork: "<svg>A1</svg>",
            },
        ]);
        injectorB.addIconStyles([
            {
                cssClassName: "icon-domain-story-shared",
                artwork: "<svg>B</svg>",
            },
        ]);
        injectorA.addIconStyles([
            {
                cssClassName: "icon-domain-story-shared",
                artwork: "<svg>A2</svg>",
            },
        ]);

        expect(encodedSvg(rulesOf(styleA)[0]!)).toBe("<svg>A2</svg>");
        expect(encodedSvg(rulesOf(styleB)[0]!)).toBe("<svg>B</svg>");
    });
});
