import { afterEach, describe, expect, it } from "vitest";

import {
    createTestDiagram,
    type TestDiagram,
} from "../../../../__tests__/helpers/createTestDiagram";
import {
    TEST_ICON_NAMES,
    TEST_ICON_SET,
} from "../../../../__tests__/helpers/testIconSet";
import { decodeStoryLikeWps } from "../../../../__tests__/helpers/wpsSvgDecoder";
import type { DomainStoryDocument } from "../../../../story/domain/DomainStoryDocument";
import { ElementTypes } from "../../../../story/domain/elementTypes";

/**
 * Labels that the `.egn.svg` export used to corrupt: `$` sequences that a
 * replacement string interprets, characters outside XML 1.0 `Char`, and text
 * that a raw-text decoder reads as the story delimiter.
 *
 * Browser tier (ADR TST-2): importing the story makes `canvas.addShape` run,
 * and the export measures text with real `getBBox` and rasterizes through a
 * real image decoder.
 */
const HOSTILE_LABELS = [
    "Price in $$",
    "a$'b",
    "a$`b",
    "a$&b",
    "a\u000Bb",
    "a\u0001b",
    "a\uFFFEb",
    "a\uFFFFb",
    "a\uD800b",
    "%3CDST%3E",
    "%3C/DST%3E",
    "100% %3C/DST%3E then %3CDST%3E",
] as const;

const XML_ILLEGAL_LABELS = [
    ["U+000B", "a\u000Bb"],
    ["U+0001", "a\u0001b"],
    ["U+FFFE", "a\uFFFEb"],
    ["U+FFFF", "a\uFFFFb"],
    ["a lone surrogate", "a\uD800b"],
] as const;

function storyLabelled(label: string): DomainStoryDocument {
    return {
        iconSet: {
            name: "hostile-labels",
            actors: TEST_ICON_SET.actors ?? {},
            workObjects: TEST_ICON_SET.workObjects ?? {},
        },
        domainStory: {
            title: label,
            description: `first line ${label}\nsecond line ${label}`,
            version: "4.0.0",
            businessObjects: [
                {
                    id: "group",
                    type: ElementTypes.GROUP,
                    name: label,
                    x: -40,
                    y: -40,
                    width: 400,
                    height: 200,
                },
                {
                    id: "actor",
                    type: ElementTypes.ACTOR + TEST_ICON_NAMES.person,
                    name: label,
                    x: 0,
                    y: 0,
                    width: 75,
                    height: 75,
                    parent: "group",
                },
                {
                    id: "work_object",
                    type: ElementTypes.WORKOBJECT + TEST_ICON_NAMES.document,
                    name: label,
                    x: 250,
                    y: 0,
                    width: 75,
                    height: 75,
                    parent: "group",
                },
                {
                    id: "activity",
                    type: ElementTypes.ACTIVITY,
                    name: label,
                    source: "actor",
                    target: "work_object",
                    number: 1,
                    multipleNumberAllowed: false,
                    waypoints: [
                        { x: 75, y: 37 },
                        { x: 250, y: 37 },
                    ],
                },
            ],
        },
    };
}

type ElementRecord = { id: string; name: string };

function labelsOf(document: DomainStoryDocument): Record<string, string> {
    const labels: Record<string, string> = {
        title: document.domainStory.title,
        description: document.domainStory.description,
    };
    for (const record of document.domainStory
        .businessObjects as ElementRecord[]) {
        labels[record.id] = record.name;
    }
    return labels;
}

function parseSvg(svg: string): Document {
    return new DOMParser().parseFromString(svg, "image/svg+xml");
}

describe("lossless .egn.svg export (browser)", () => {
    let diagram: TestDiagram | undefined;

    afterEach(() => {
        diagram?.cleanup();
        diagram = undefined;
    });

    it.each(HOSTILE_LABELS)(
        "re-imports the label %j byte for byte from the exported SVG",
        async (label) => {
            diagram = await createTestDiagram();
            diagram.client.import(storyLabelled(label));
            const expected = {
                title: label,
                description: `first line ${label}\nsecond line ${label}`,
                group: label,
                actor: label,
                work_object: label,
                activity: label,
            };
            expect(labelsOf(diagram.client.export())).toEqual(expected);

            const { svg } = await diagram.client.exportSVG({
                includeTitle: true,
                includeDescription: true,
            });
            expect(parseSvg(svg).querySelector("parsererror")).toBeNull();

            diagram.client.import(decodeStoryLikeWps(svg));

            expect(labelsOf(diagram.client.export())).toEqual(expected);
        },
    );

    it.each(HOSTILE_LABELS)(
        "rasterizes a story labelled %j to PNG",
        async (label) => {
            diagram = await createTestDiagram();
            diagram.client.import(storyLabelled(label));

            const png = await diagram.client.exportPNG({
                includeTitle: true,
                includeDescription: true,
            });

            expect([...png.bytes.slice(0, 8)]).toEqual([
                137, 80, 78, 71, 13, 10, 26, 10,
            ]);
        },
    );

    it.each(XML_ILLEGAL_LABELS)(
        "renders %s as U+FFFD in the heading but keeps it in the story",
        async (_name, label) => {
            diagram = await createTestDiagram();
            diagram.client.import(storyLabelled(label));

            const { svg } = await diagram.client.exportSVG({
                includeTitle: true,
            });

            const heading = parseSvg(svg).querySelector(
                "[data-egon-export-heading] tspan",
            );
            expect(heading?.textContent).toBe("a\uFFFDb");
            expect(decodeStoryLikeWps(svg).domainStory.title).toBe(label);
        },
    );
});
