import { afterEach, describe, expect, it } from "vitest";
import type Canvas from "diagram-js/lib/core/Canvas";
import type { Shape } from "diagram-js/lib/model/Types";

import {
    createTestDiagram,
    type TestDiagram,
} from "../../../__tests__/helpers/createTestDiagram";
import type { DomainStoryElementFactory } from "../../infrastructure/element-factory/DomainStoryElementFactory";
import type { DomainStoryModeling } from "../../infrastructure/modeling/DomainStoryModeling";
import type { IconDictionaryService } from "../../../iconSet/service";
import type { DomainStoryDocument } from "../../../story/domain/DomainStoryDocument";
import { ElementType } from "../../../story/domain/elementTypes";

const SVG_NS = "http://www.w3.org/2000/svg";
const MISSING_IMAGE = "missing.png";
const EXECUTION_MARKER = "__egonIconExecuted";
const UNSAFE_SVG = `
    <svg xmlns="${SVG_NS}" viewBox="0 0 24 24" onload="window.${EXECUTION_MARKER}++">
      <script>window.${EXECUTION_MARKER}++</script>
      <foreignObject><div xmlns="http://www.w3.org/1999/xhtml">active html</div></foreignObject>
      <image href="${MISSING_IMAGE}" onerror="window.${EXECUTION_MARKER}++"/>
      <path d="M2 2h20v20H2z" fill="#123456" onclick="window.${EXECUTION_MARKER}++"/>
    </svg>
`;

const UNSAFE_NODES = "script, foreignObject, animate, style";

function createIconShape(
    diagram: TestDiagram,
    category: "actor" | "workObject",
    icon: string,
    color?: string,
): Shape {
    const factory =
        diagram.services.get<DomainStoryElementFactory>("elementFactory");
    const prefix =
        category === "actor" ? ElementType.ACTOR : ElementType.WORK_OBJECT;
    const shape = factory.create("shape", { type: prefix + icon });
    if (color !== undefined) {
        shape.businessObject.pickedColor = color;
    }
    return diagram.services
        .get<DomainStoryModeling>("modeling")
        .createShape(
            shape,
            category === "actor" ? { x: 150, y: 150 } : { x: 350, y: 150 },
            diagram.services
                .get<Canvas>("canvas")
                .getRootElement() as unknown as Shape,
        );
}

/**
 * Records every element and attribute that reaches the client's container.
 * A handler counts even if it was stripped later: it only has to be live once
 * to run.
 */
function watchContainer(container: HTMLElement): MutationObserver {
    const observer = new MutationObserver(() => {});
    observer.observe(container, {
        subtree: true,
        childList: true,
        attributes: true,
    });
    return observer;
}

function isUnsafe(element: Element): boolean {
    // Each editor session brings its own icon stylesheet; only a `<style>`
    // inside icon artwork is unsafe.
    if (element.matches("[data-egon-icons-css]")) return false;
    return (
        element.matches(UNSAFE_NODES) ||
        element.getAttributeNames().some((name) => /^on/i.test(name))
    );
}

/**
 * Subtrees are read when the records are taken, so a node stripped from an
 * added subtree is gone from it by then. It still shows up as a removed node,
 * and a removed node was live in the container.
 */
function unsafeArrivals(records: MutationRecord[]): string[] {
    return records.flatMap((record) => {
        if (record.type === "attributes") {
            return /^on/i.test(record.attributeName ?? "")
                ? [
                      `${record.attributeName} on <${(record.target as Element).localName}>`,
                  ]
                : [];
        }
        return [...record.addedNodes, ...record.removedNodes]
            .filter((node): node is Element => node instanceof Element)
            .flatMap((element) => [
                element,
                ...Array.from(element.querySelectorAll("*")),
            ])
            .filter(isUnsafe)
            .map((element) => `<${element.localName}>`);
    });
}

/**
 * Resolves once a request for the fixture's missing image has failed. The
 * fixture's image was requested first, so by then any of its error handlers
 * that stayed live anywhere in the document, inside the container or not, has
 * run and bumped the marker.
 */
function afterMissingImageFailed(): Promise<void> {
    return new Promise((resolve) => {
        const sentinel = document.createElement("img");
        sentinel.addEventListener("error", () => resolve(), { once: true });
        sentinel.src = MISSING_IMAGE;
    });
}

function storyWithIcons(
    actorIcon: string,
    workObjectIcon: string,
): DomainStoryDocument {
    return {
        iconSet: {
            name: "untrusted-icons",
            actors: { UnsafeActor: actorIcon },
            workObjects: { UnsafeObject: workObjectIcon },
        },
        domainStory: {
            title: "icon sanitization",
            description: "",
            version: "4.0.0",
            businessObjects: [
                {
                    id: "shape_actor",
                    type: ElementType.ACTOR + "UnsafeActor",
                    name: "actor",
                    x: 100,
                    y: 100,
                    width: 75,
                    height: 75,
                },
                {
                    id: "shape_object",
                    type: ElementType.WORK_OBJECT + "UnsafeObject",
                    name: "object",
                    x: 300,
                    y: 100,
                    width: 75,
                    height: 75,
                },
            ],
        },
    };
}

function renderedIcons(diagram: TestDiagram): SVGSVGElement[] {
    return Array.from(
        diagram.container.querySelectorAll<SVGSVGElement>(
            "[data-element-id] .djs-visual > svg",
        ),
    );
}

async function expectSafeCanvas(
    diagram: TestDiagram,
    watcher: MutationObserver,
    expectedIcons: number,
): Promise<void> {
    expect(unsafeArrivals(watcher.takeRecords())).toEqual([]);
    await afterMissingImageFailed();
    expect((window as any)[EXECUTION_MARKER]).toBe(0);
    const icons = renderedIcons(diagram);
    expect(icons).toHaveLength(expectedIcons);
    for (const icon of icons) {
        expect(
            [icon, ...Array.from(icon.querySelectorAll("*"))].filter(isUnsafe),
        ).toEqual([]);
        expect(
            Array.from(icon.querySelectorAll("*")).every(
                (element) => element.namespaceURI === SVG_NS,
            ),
        ).toBe(true);
    }
}

function publishedSvgs(diagram: TestDiagram): string[] {
    const css =
        diagram.container.querySelector<HTMLStyleElement>(
            "[data-egon-icons-css]",
        )?.textContent ?? "";
    return Array.from(css.matchAll(/base64,([^')]+)/g), (match) =>
        new TextDecoder().decode(
            Uint8Array.from(atob(match[1]), (character) =>
                character.charCodeAt(0),
            ),
        ),
    );
}

describe("icon sanitization through real EgonClient instances (browser)", () => {
    const diagrams: TestDiagram[] = [];
    const watchers: MutationObserver[] = [];

    afterEach(() => {
        watchers.splice(0).forEach((watcher) => watcher.disconnect());
        diagrams.splice(0).forEach((diagram) => diagram.cleanup());
        delete (window as any)[EXECUTION_MARKER];
    });

    async function create(): Promise<[TestDiagram, MutationObserver]> {
        const diagram = await createTestDiagram();
        diagrams.push(diagram);
        const watcher = watchContainer(diagram.container);
        watchers.push(watcher);
        (window as any)[EXECUTION_MARKER] = 0;
        return [diagram, watcher];
    }

    it("sanitizes story-imported actor and work object icons and exports only the safe form", async () => {
        const [diagram, watcher] = await create();
        const unsafeDataUrl = `data:image/svg+xml;base64,${btoa(UNSAFE_SVG)}`;

        diagram.client.import(storyWithIcons(UNSAFE_SVG, unsafeDataUrl));
        await expectSafeCanvas(diagram, watcher, 2);

        const exported = diagram.client.export();
        expect(exported.iconSet.actors["UnsafeActor"]).not.toMatch(
            /script|foreignObject|onload|onerror|onclick|__egonIconExecuted/,
        );
        const exportedData = atob(
            exported.iconSet.workObjects["UnsafeObject"].split(",")[1],
        );
        expect(exportedData).not.toMatch(
            /script|foreignObject|onload|onerror|onclick|__egonIconExecuted/,
        );
        expect(
            publishedSvgs(diagram).every(
                (svg) =>
                    !/script|foreignObject|onload|onerror|onclick|__egonIconExecuted/.test(
                        svg,
                    ),
            ),
        ).toBe(true);

        // A fresh client consumes only the normalized export and stays safe.
        const [reimported, reimportWatcher] = await create();
        reimported.client.import(exported);
        await expectSafeCanvas(reimported, reimportWatcher, 2);
        expect(
            renderedIcons(reimported).map((icon) =>
                icon.querySelector("path")?.getAttribute("d"),
            ),
        ).toEqual(
            renderedIcons(diagram).map((icon) =>
                icon.querySelector("path")?.getAttribute("d"),
            ),
        );
    });

    it("sanitizes loadIcons() for actors and work objects before rendering and CSS publication", async () => {
        const [diagram, watcher] = await create();

        diagram.client.loadIcons({
            actors: { LoadedActor: UNSAFE_SVG },
            workObjects: { LoadedObject: UNSAFE_SVG },
        });
        createIconShape(diagram, "actor", "LoadedActor");
        createIconShape(diagram, "workObject", "LoadedObject");

        await expectSafeCanvas(diagram, watcher, 2);
        expect(diagram.client.getIcons().actors["LoadedActor"]).not.toContain(
            EXECUTION_MARKER,
        );
        expect(publishedSvgs(diagram).join("\n")).not.toContain(
            EXECUTION_MARKER,
        );
    });

    it("sanitizes addIcon() for actors and work objects, including malformed input", async () => {
        const [diagram, watcher] = await create();

        diagram.client.addIcon("actor", "AddedActor", UNSAFE_SVG);
        diagram.client.addIcon(
            "workObject",
            "AddedObject",
            "<svg><path></svg>",
        );
        createIconShape(diagram, "actor", "AddedActor");
        createIconShape(diagram, "workObject", "AddedObject");

        await expectSafeCanvas(diagram, watcher, 2);
        expect(diagram.client.hasIcon("actor", "AddedActor")).toBe(true);
        expect(diagram.client.hasIcon("workObject", "AddedObject")).toBe(true);
        expect(diagram.client.getIcons().workObjects["AddedObject"]).toContain(
            'viewBox="0 0 24 24"',
        );
    });

    it("applies the final boundary after a registry bypass and a color breakout attempt", async () => {
        const [diagram, watcher] = await create();

        // Deliberately bypass every registration method by mutating the selected
        // dictionary exposed to legacy collaborators. The renderer must still
        // sanitize immediately before tiny-svg parses and appends the markup.
        diagram.services
            .get<IconDictionaryService>("domainStoryIconDictionaryService")
            .getActorsDictionary()
            .set("Bypassed", UNSAFE_SVG);
        createIconShape(
            diagram,
            "actor",
            "Bypassed",
            `red" onload="window.${EXECUTION_MARKER}++`,
        );

        await expectSafeCanvas(diagram, watcher, 1);
        const icon = renderedIcons(diagram)[0];
        expect(
            icon.querySelector("[fill]")?.getAttribute("fill") ?? "",
        ).not.toContain(EXECUTION_MARKER);
    });
});
