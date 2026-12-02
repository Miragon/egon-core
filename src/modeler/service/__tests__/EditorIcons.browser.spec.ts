// Browser tier: importing a story draws its actors and work objects on the
// real canvas, and only Chromium parses the stored SVG the way hosts do.
import { afterEach, describe, expect, it } from "vitest";

import {
    createTestDiagram,
    type TestDiagram,
} from "../../../__tests__/helpers/createTestDiagram";
import {
    EDITOR_ICONS,
    type EditorIcon,
} from "../../../__tests__/fixtures/editorIcons";
import {
    decodeUtf8Base64,
    encodeUtf8Base64,
} from "../../../__tests__/fixtures/unicodeIcons";
import type { DomainStoryDocument } from "../../../story/domain/DomainStoryDocument";
import { ElementTypes } from "../../../story/domain/elementTypes";

const XLINK_NS = "http://www.w3.org/1999/xlink";

function storyWithEditorIcons(
    actorIcon: string,
    workObjectIcon: string,
): DomainStoryDocument {
    return {
        iconSet: {
            name: "editor-icons",
            actors: { Person: actorIcon },
            workObjects: { Letter: workObjectIcon },
        },
        domainStory: {
            title: "icons saved by SVG editors",
            description: "",
            version: "4.0.0",
            businessObjects: [
                {
                    id: "shape_actor",
                    type: ElementTypes.ACTOR + "Person",
                    name: "person",
                    x: 100,
                    y: 100,
                    width: 75,
                    height: 75,
                },
                {
                    id: "shape_object",
                    type: ElementTypes.WORKOBJECT + "Letter",
                    name: "letter",
                    x: 300,
                    y: 100,
                    width: 75,
                    height: 75,
                },
            ],
        },
    };
}

function asStoredByEgonIo(svg: string): string {
    return `data:image/svg+xml;base64,${encodeUtf8Base64(svg)}`;
}

function artworkOf(svg: string, icon: EditorIcon): string | null {
    return (
        new DOMParser()
            .parseFromString(svg, "image/svg+xml")
            .querySelector(icon.artwork.selector)
            ?.getAttribute(icon.artwork.attribute) ?? null
    );
}

function embeddedImageOf(svg: string): string | null {
    return (
        new DOMParser()
            .parseFromString(svg, "image/svg+xml")
            .querySelector("image")
            ?.getAttributeNS(XLINK_NS, "href") ?? null
    );
}

function renderedArtwork(
    diagram: TestDiagram,
    elementId: string,
    icon: EditorIcon,
): string | null {
    const visual = diagram.container.querySelector(
        `[data-element-id="${elementId}"] .djs-visual > svg`,
    );
    if (!visual) {
        return null;
    }
    const nested = visual.querySelector("image")?.getAttribute("href");
    const artwork = nested?.startsWith("data:image/svg+xml;base64,")
        ? decodeUtf8Base64(nested.split(",")[1])
        : new XMLSerializer().serializeToString(visual);
    return artworkOf(artwork, icon);
}

describe("icons saved by SVG editors, imported and exported through EgonClient (browser)", () => {
    const diagrams: TestDiagram[] = [];

    afterEach(() => {
        diagrams.splice(0).forEach((diagram) => diagram.cleanup());
    });

    async function create(): Promise<TestDiagram> {
        const diagram = await createTestDiagram();
        diagrams.push(diagram);
        return diagram;
    }

    it.each(EDITOR_ICONS)(
        "draws and exports the artwork of a $editor icon",
        async (icon) => {
            const diagram = await create();

            diagram.client.import(
                storyWithEditorIcons(icon.svg, asStoredByEgonIo(icon.svg)),
            );

            expect(renderedArtwork(diagram, "shape_actor", icon)).toBe(
                icon.artwork.value,
            );
            expect(renderedArtwork(diagram, "shape_object", icon)).toBe(
                icon.artwork.value,
            );

            const exportedIconSet = diagram.client.export().iconSet;
            const exportedActor = exportedIconSet.actors["Person"];
            const exportedWorkObject = decodeUtf8Base64(
                exportedIconSet.workObjects["Letter"].split(",")[1],
            );
            for (const exportedSvg of [exportedActor, exportedWorkObject]) {
                expect(artworkOf(exportedSvg, icon)).toBe(icon.artwork.value);
                if (icon.embeddedImage) {
                    expect(embeddedImageOf(exportedSvg)).toBe(
                        icon.embeddedImage,
                    );
                }
            }
        },
    );

    it.each(EDITOR_ICONS)(
        "keeps the artwork of a $editor icon over a second import and export",
        async (icon) => {
            const first = await create();
            first.client.import(
                storyWithEditorIcons(icon.svg, asStoredByEgonIo(icon.svg)),
            );
            const exportedOnce = first.client.export();

            const second = await create();
            second.client.import(exportedOnce);

            expect(second.client.export()).toEqual(exportedOnce);
            expect(renderedArtwork(second, "shape_actor", icon)).toBe(
                icon.artwork.value,
            );
        },
    );
});
