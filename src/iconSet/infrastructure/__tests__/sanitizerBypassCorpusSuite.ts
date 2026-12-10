import { beforeEach, describe, expect, it } from "vitest";

import {
    activeConstructsInHtml,
    activeConstructsInXml,
} from "../../../__tests__/helpers/activeIconConstructs";
import { SANITIZER_BYPASS_CORPUS } from "../../../__tests__/fixtures/sanitizerBypassCorpus";
import {
    decodeUtf8Base64,
    encodeUtf8Base64,
} from "../../../__tests__/fixtures/unicodeIcons";
import { DomPurifyIconSanitizer } from "../DomPurifyIconSanitizer";

const SVG_DATA_URL = "data:image/svg+xml;base64,";
const ARTWORK = '<path d="M2 2h20v20H2z"/>';

/** Every way a payload reaches the sanitizer, and the markup that comes out. */
const ROUTES: readonly {
    route: string;
    run: (sanitizer: DomPurifyIconSanitizer, svg: string) => string;
}[] = [
    { route: "stored", run: (sanitizer, svg) => sanitizer.sanitize(svg) },
    {
        route: "stored as an SVG data URL",
        run: (sanitizer, svg) =>
            sanitizer.sanitize(`${SVG_DATA_URL}${encodeUtf8Base64(svg)}`),
    },
    {
        route: "stored inside an image of another icon",
        run: (sanitizer, svg) =>
            sanitizer.sanitize(
                `<svg xmlns="http://www.w3.org/2000/svg">${ARTWORK}<image width="4" height="4" href="${SVG_DATA_URL}${encodeUtf8Base64(svg)}"/></svg>`,
            ),
    },
    {
        route: "rendered",
        run: (sanitizer, svg) => sanitizer.prepareForRendering(svg, "#7a21c4"),
    },
    {
        route: "rendered from an SVG data URL",
        run: (sanitizer, svg) =>
            sanitizer.prepareForRendering(
                `${SVG_DATA_URL}${encodeUtf8Base64(svg)}`,
                "#7a21c4",
            ),
    },
];

function markupOf(output: string): string {
    return output.startsWith(SVG_DATA_URL)
        ? decodeUtf8Base64(output.slice(SVG_DATA_URL.length))
        : output;
}

/**
 * The bypass corpus of the icon sanitizer (ADR ICO-2), run in the tier the
 * caller's file belongs to. Each route's output must leave both oracles with
 * nothing to report.
 */
export function describeSanitizerBypassCorpus(): void {
    describe("DomPurifyIconSanitizer against the bypass corpus", () => {
        let sanitizer: DomPurifyIconSanitizer;

        beforeEach(() => {
            sanitizer = new DomPurifyIconSanitizer();
        });

        it("holds at least seventy payloads", () => {
            expect(SANITIZER_BYPASS_CORPUS.length).toBeGreaterThanOrEqual(70);
        });

        it.each(SANITIZER_BYPASS_CORPUS)(
            "leaves nothing active of $attack",
            ({ svg }) => {
                const findings: Record<string, string[]> = {};

                for (const { route, run } of ROUTES) {
                    const markup = markupOf(run(sanitizer, svg));
                    const xml = activeConstructsInXml(markup);
                    const html = activeConstructsInHtml(markup);
                    if (xml.length > 0) findings[`${route}, XML`] = xml;
                    if (html.length > 0) findings[`${route}, HTML`] = html;
                }

                expect(findings).toEqual({});
            },
        );
    });
}
