import "diagram-js/assets/diagram-js.css";
import "../../../../styles.scss";

import { afterEach, describe, expect, it } from "vitest";
import type ContextPad from "diagram-js/lib/features/context-pad/ContextPad";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type PopupMenu from "diagram-js/lib/features/popup-menu/PopupMenu";
import type { Shape } from "diagram-js/lib/model/Types";

import { aStory } from "../../../../__tests__/builders/aStory";
import {
    createTestDiagram,
    type TestDiagram,
} from "../../../../__tests__/helpers/createTestDiagram";
import type { DomainStoryDocument } from "../../../../story/domain/DomainStoryDocument";

const SVG_NS = "http://www.w3.org/2000/svg";
const XLINK_NS = "http://www.w3.org/1999/xlink";

/**
 * Artwork that uses the same internal ids as every other artwork made here,
 * in every form a reference can take after sanitizing: `url(#…)` in an
 * attribute and in `style`, `href`, `xlink:href`, a gradient that inherits
 * from another, and ARIA id lists. `part` tells the definitions apart.
 */
function artwork(part: string): string {
    return (
        `<svg xmlns="${SVG_NS}" xmlns:xlink="${XLINK_NS}" viewBox="0 0 24 24" ` +
        `data-artwork="${part}" aria-labelledby="t">` +
        `<title id="t">${part}</title>` +
        "<defs>" +
        `<linearGradient id="a" data-part="${part}"><stop offset="0" stop-color="#123456"/></linearGradient>` +
        `<linearGradient id="g" href="#a" data-part="${part}"/>` +
        `<clipPath id="clip0" data-part="${part}"><rect width="24" height="12"/></clipPath>` +
        `<path id="b" d="M2 2h20v20H2z" fill="#000" data-part="${part}"/>` +
        "</defs>" +
        '<rect width="24" height="24" stroke="url(#g)" clip-path="url(#clip0)"/>' +
        '<circle cx="12" cy="12" r="6" style="stroke: url(#a)"/>' +
        '<use href="#b"/><use xlink:href="#b"/>' +
        "</svg>"
    );
}

const ICONS = {
    name: "shared ids",
    actors: { Alpha: artwork("alpha"), Beta: artwork("beta") },
    workObjects: { Gamma: artwork("gamma") },
};

/** How often {@link artwork} refers to an id. */
const REFERENCES_PER_ARTWORK = 7;

function storyWith(
    elements: readonly { id: string; icon: string; color?: string }[],
): DomainStoryDocument {
    return elements
        .reduce(
            (builder, { id, icon, color }) =>
                builder.actor(id, {
                    icon,
                    ...(color !== undefined ? { color } : {}),
                }),
            aStory(),
        )
        .toDocument(ICONS);
}

interface Reference {
    readonly from: string;
    readonly id: string;
}

/** Every id the artwork below `root` refers to, in every reference form. */
function referencesIn(root: Element): Reference[] {
    const references: Reference[] = [];
    for (const element of [root, ...Array.from(root.querySelectorAll("*"))]) {
        for (const attribute of Array.from(element.attributes)) {
            const from = `${element.localName}[${attribute.name}]`;
            if (attribute.localName === "href") {
                if (attribute.value.startsWith("#")) {
                    references.push({ from, id: attribute.value.slice(1) });
                }
                continue;
            }
            if (attribute.localName.startsWith("aria-")) {
                for (const id of attribute.value.split(/\s+/)) {
                    references.push({ from, id });
                }
                continue;
            }
            for (const match of attribute.value.matchAll(
                /url\(\s*["']?#([^"')\s]+)["']?\s*\)/g,
            )) {
                references.push({ from, id: match[1] });
            }
        }
    }
    return references;
}

/**
 * The references of the artwork below `root` that its document resolves to a
 * definition outside that artwork: the first element with the id, in tree
 * order, wins, as it does when the browser paints the reference.
 */
function foreignReferences(root: Element): Reference[] {
    return referencesIn(root).filter(({ id }) => {
        const definition = root.ownerDocument.getElementById(id);
        return definition === null || !root.contains(definition);
    });
}

/** The artwork drawn for `elementId`: the nested `<svg>` in its visual. */
function drawnArtwork(diagram: TestDiagram, elementId: string): Element {
    const root = diagram.container.querySelector(
        `[data-element-id="${elementId}"] .djs-visual svg`,
    );
    if (!root) throw new Error(`no artwork drawn for ${elementId}`);
    return root;
}

/**
 * Artwork is drawn inline, so its ids share one HTML document with every
 * other drawing, every other client on the page and diagram-js's own defs.
 *
 * Browser tier (ADR TST-2): the story is imported onto the real canvas, and
 * only a browser resolves the ids the drawn artwork refers to.
 */
describe("ids inside icon artwork (browser)", () => {
    const diagrams: TestDiagram[] = [];

    async function aClient(): Promise<TestDiagram> {
        const diagram = await createTestDiagram({ initialIconSet: ICONS });
        diagrams.push(diagram);
        return diagram;
    }

    afterEach(() => {
        diagrams.splice(0).forEach((diagram) => diagram.cleanup());
    });

    it("lets every drawn artwork refer to its own definitions, though two icons use the same ids", async () => {
        const diagram = await aClient();
        diagram.client.import(
            storyWith([
                { id: "actor_alpha", icon: "Alpha" },
                { id: "actor_beta", icon: "Beta" },
            ]),
        );

        for (const elementId of ["actor_alpha", "actor_beta"]) {
            const root = drawnArtwork(diagram, elementId);
            expect(referencesIn(root)).toHaveLength(REFERENCES_PER_ARTWORK);
            expect(foreignReferences(root)).toEqual([]);
        }
    });

    it("lets two elements of one icon in two colors each refer to their own recolored definitions", async () => {
        const diagram = await aClient();
        diagram.client.import(
            storyWith([
                { id: "actor_red", icon: "Alpha", color: "#ff0000" },
                { id: "actor_blue", icon: "Alpha", color: "#0000ff" },
            ]),
        );

        for (const [elementId, color] of [
            ["actor_red", "#ff0000"],
            ["actor_blue", "#0000ff"],
        ]) {
            const root = drawnArtwork(diagram, elementId);
            expect(foreignReferences(root)).toEqual([]);
            const used = root.querySelector("use")!;
            const symbolId = referencesIn(used)[0].id;
            expect(
                root.ownerDocument
                    .getElementById(symbolId)
                    ?.getAttribute("fill"),
            ).toBe(color);
        }
    });

    it("keeps the artwork of two clients on one page apart", async () => {
        const first = await aClient();
        const second = await aClient();
        first.client.import(storyWith([{ id: "actor_1", icon: "Alpha" }]));
        second.client.import(storyWith([{ id: "actor_1", icon: "Beta" }]));

        for (const diagram of [first, second]) {
            expect(foreignReferences(drawnArtwork(diagram, "actor_1"))).toEqual(
                [],
            );
        }
    });

    it("lets every artwork in the visual export refer to its own definitions", async () => {
        const diagram = await aClient();
        diagram.client.import(
            storyWith([
                { id: "actor_alpha", icon: "Alpha" },
                { id: "actor_beta", icon: "Beta" },
            ]),
        );

        const { svg } = await diagram.client.exportSVG();

        const exported = new DOMParser().parseFromString(svg, "image/svg+xml");
        const roots = Array.from(
            exported.querySelectorAll("svg svg[data-artwork]"),
        );
        expect(roots.map((root) => root.getAttribute("data-artwork"))).toEqual([
            "alpha",
            "beta",
        ]);
        for (const root of roots) {
            expect(referencesIn(root)).toHaveLength(REFERENCES_PER_ARTWORK);
            expect(foreignReferences(root)).toEqual([]);
        }
    });

    it("saves the artwork with the ids it was given", async () => {
        const drawn = await aClient();
        drawn.client.import(
            storyWith([
                { id: "actor_alpha", icon: "Alpha" },
                { id: "actor_beta", icon: "Beta" },
            ]),
        );
        const undrawn = await aClient();
        undrawn.client.import(storyWith([]));

        const saved = drawn.client.export().iconSet;

        expect(saved).toEqual(undrawn.client.export().iconSet);
        expect(saved.actors["Alpha"]).toContain('id="clip0"');
        expect(saved.actors["Alpha"]).toContain('href="#b"');
        expect(saved.actors["Alpha"]).toContain('stroke="url(#g)"');
    });

    it("shows artwork in the palette, the context pad and the replace menu only as an image of its own", async () => {
        const diagram = await aClient();
        diagram.client.import(
            storyWith([{ id: "actor_alpha", icon: "Alpha" }]),
        );
        const actor = diagram.services
            .get<ElementRegistry>("elementRegistry")
            .get("actor_alpha") as Shape;
        diagram.services.get<ContextPad>("contextPad").open(actor);
        diagram.services
            .get<PopupMenu>("popupMenu")
            .open(actor, "ds-replace", { x: 0, y: 0 });

        const menus = ".djs-palette, .djs-context-pad, .djs-popup";
        const inlined = Array.from(
            document.querySelectorAll("[data-artwork]"),
        ).filter((node) => node.closest(menus));
        expect(inlined).toEqual([]);

        const glyphs = Array.from(
            diagram.container.querySelectorAll(
                [
                    '.djs-palette [data-action="domainStory-actorBeta"]',
                    '.djs-context-pad.open [data-action="append.workObjectGamma"]',
                    '.djs-popup [class*="egon-icon-"]',
                ].join(", "),
            ),
        );
        expect(glyphs).toHaveLength(3);
        for (const glyph of glyphs) {
            expect(getComputedStyle(glyph, "::before").maskImage).toMatch(
                /^url\("data:image\/svg\+xml;base64,/,
            );
        }
    });
});
