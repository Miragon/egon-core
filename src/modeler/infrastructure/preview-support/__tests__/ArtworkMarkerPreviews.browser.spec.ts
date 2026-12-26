import "diagram-js/assets/diagram-js.css";
import "../../../../styles.scss";

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type Canvas from "diagram-js/lib/core/Canvas";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type CopyPaste from "diagram-js/lib/features/copy-paste/CopyPaste";
import type Selection from "diagram-js/lib/features/selection/Selection";
import type { Shape } from "diagram-js/lib/model/Types";
import type { Point } from "diagram-js/lib/util/Types";

import {
    aStory,
    type StoryBuilder,
} from "../../../../__tests__/builders/aStory";
import {
    createTestDiagram,
    type TestDiagram,
} from "../../../../__tests__/helpers/createTestDiagram";
import {
    clickOn,
    clientPointOf,
    pressOn,
} from "../../../../__tests__/helpers/pointer";
import { windowErrors } from "../../../../__tests__/helpers/windowErrors";

/**
 * Artwork whose style sets an SVG marker, in every gesture that previews it.
 *
 * Browser tier (ADR TST-2): a preview is a copy of what real diagram-js drew,
 * and only a browser's CSS engine says which markers either of them shows.
 */

const MARKERS = ["marker-start", "marker-mid", "marker-end"] as const;

/** Artwork with two definitions to refer to, `tip` and `tail`. */
function artwork(drawn: string): string {
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><defs>' +
        ["tip", "tail"]
            .map(
                (part) =>
                    `<marker id="${part}" data-part="${part}">` +
                    '<path d="M0 0h2v2z" style="marker:none"/></marker>',
            )
            .join("") +
        `</defs>${drawn}</svg>`
    );
}

const PATH = 'data-probe="" d="M2 2h20v20H2z" fill="#000"';

/** The artwork, and what it shows at the start, the middle and the end. */
const DRAWN: ReadonlyArray<[string, string, readonly string[]]> = [
    [
        "marker:none",
        `<path ${PATH} style="marker:none"/>`,
        ["none", "none", "none"],
    ],
    [
        "marker:none on a circle",
        '<circle data-probe="" r="9" fill="#000" style="marker:none"/>',
        ["none", "none", "none"],
    ],
    [
        "one marker as none beside two references",
        `<path ${PATH} style="marker-start:none;marker-mid:url(#tail);marker-end:url(#tip)"/>`,
        ["none", "tail", "tip"],
    ],
    [
        "none over an inherited marker",
        `<g style="marker:url(#tip)"><path ${PATH} style="marker-end:none"/></g>`,
        ["tip", "tip", "none"],
    ],
    [
        "none over a marker attribute",
        `<path ${PATH} marker-start="url(#tip)" marker-end="url(#tip)" style="marker-end:none"/>`,
        ["tip", "none", "none"],
    ],
    [
        "an important none",
        `<path ${PATH} marker-end="url(#tip)" style="marker-end:none !important"/>`,
        ["none", "none", "none"],
    ],
    [
        "inherit, initial and unset",
        `<g style="marker:url(#tip)"><path ${PATH} style="marker-start:inherit;marker-mid:initial;marker-end:unset"/></g>`,
        ["tip", "none", "tip"],
    ],
    [
        "revert over a marker attribute",
        `<g style="marker:url(#tip)"><path ${PATH} marker-end="url(#tail)" style="marker-end:revert"/></g>`,
        ["tip", "tip", "tip"],
    ],
    [
        "revert-layer over a marker attribute",
        `<g style="marker:url(#tip)"><path ${PATH} marker-end="url(#tail)" style="marker-end:revert-layer"/></g>`,
        ["tip", "tip", "tail"],
    ],
];

const MARKED = artwork(DRAWN[0][1]);
const PLAIN = artwork(`<path ${PATH}/>`);

let diagram: TestDiagram;
let escaped: ReturnType<typeof windowErrors>;

beforeEach(() => {
    escaped = windowErrors();
});

afterEach(() => {
    diagram.cleanup();
    escaped.stop();
});

async function show(story: StoryBuilder, marked = MARKED): Promise<void> {
    const icons = {
        name: "markers",
        actors: { Marked: marked, Plain: PLAIN },
        workObjects: {},
    };
    diagram = await createTestDiagram({ initialIconSet: icons });
    diagram.client.import(story.toDocument(icons));
}

const service = <T>(name: string): T => diagram.services.get<T>(name);
const canvas = (): Canvas => service<Canvas>("canvas");
const registry = (): ElementRegistry =>
    service<ElementRegistry>("elementRegistry");
const shape = (id: string): Shape => registry().get(id) as Shape;
const graphics = (id: string): SVGElement => registry().getGraphics(shape(id));
const at = (point: Point) => clientPointOf(canvas(), point);
const emptyCanvas = (): Element =>
    registry().getGraphics(canvas().getRootElement());
const draggers = (): SVGElement[] =>
    Array.from(diagram.container.querySelectorAll(".djs-drag-group > *"));
const positionOf = (id: string): Point => ({ x: shape(id).x, y: shape(id).y });
const markedActors = (): Shape[] =>
    registry().filter(
        (element) => element["type"] === "domainStory:actorMarked",
    ) as Shape[];

/** The markers the probed element of a drawing shows, by definition. */
function shownMarkers(drawing: Element): string[] {
    const probe = drawing.querySelector("[data-probe]")!;
    const style = getComputedStyle(probe);
    return MARKERS.map((marker) => {
        const value = style.getPropertyValue(marker);
        const id = /#([^"')]+)/.exec(value)?.[1];
        return id
            ? probe.ownerDocument.getElementById(id)!.getAttribute("data-part")!
            : value;
    });
}

/** Which markers the probed element's style sets as `!important`. */
function importantMarkers(drawing: Element): string[] {
    const { style } = drawing.querySelector<SVGElement>("[data-probe]")!;
    return MARKERS.filter(
        (marker) => style.getPropertyPriority(marker) === "important",
    );
}

/** Presses on the element's centre and moves it by (40, 40). */
function dragBy40(id: string) {
    const { x, y, width, height } = shape(id);
    const centre = { x: x + width / 2, y: y + height / 2 };
    const pointer = pressOn(
        graphics(id).querySelector(".djs-hit")!,
        at(centre),
    );
    pointer.moveTo(at({ x: centre.x + 40, y: centre.y + 40 }));
    return pointer;
}

describe("dragging an actor whose artwork sets a marker in its style", () => {
    it.each(DRAWN)(
        "%s: the actor moves, and its preview shows the markers it has",
        async (_case, drawn, markers) => {
            await show(
                aStory().actor("marked", {
                    icon: "Marked",
                    at: { x: 200, y: 200 },
                }),
                artwork(drawn),
            );
            expect(shownMarkers(graphics("marked"))).toEqual(markers);
            const before = graphics("marked").querySelector("svg")!.outerHTML;

            const pointer = dragBy40("marked");

            expect(escaped.errors).toEqual([]);
            expect(draggers().map(shownMarkers)).toEqual([markers]);
            expect(draggers().map(importantMarkers)).toEqual([
                drawn.includes("!important") ? ["marker-end"] : [],
            ]);
            expect(graphics("marked").querySelector("svg")!.outerHTML).toBe(
                before,
            );

            pointer.release();
            expect(positionOf("marked")).toEqual({ x: 240, y: 240 });
        },
    );

    it("moves the group it is a member of", async () => {
        await show(
            aStory()
                .actor("marked", { icon: "Marked", at: { x: 200, y: 200 } })
                .group(["marked"], { id: "group" }),
        );
        const { x, y } = shape("group");
        const pointer = pressOn(
            graphics("group").querySelector(".djs-hit")!,
            at({ x, y: y + 20 }),
        );
        pointer.moveTo(at({ x: x + 40, y: y + 60 }));
        pointer.release();

        expect(escaped.errors).toEqual([]);
        expect(positionOf("marked")).toEqual({ x: 240, y: 240 });
    });

    it("moves a selection that contains it, dragged by another actor", async () => {
        await show(
            aStory()
                .actor("plain", { icon: "Plain", at: { x: 100, y: 200 } })
                .actor("marked", { icon: "Marked", at: { x: 300, y: 200 } }),
        );
        service<Selection>("selection").select([
            shape("plain"),
            shape("marked"),
        ]);

        dragBy40("plain").release();

        expect(escaped.errors).toEqual([]);
        expect(positionOf("plain")).toEqual({ x: 140, y: 240 });
        expect(positionOf("marked")).toEqual({ x: 340, y: 240 });
    });
});

describe("placing an actor whose artwork sets a marker in its style", () => {
    it("places it from the palette", async () => {
        await show(aStory());

        const pointer = clickOn(
            diagram.container.querySelector(
                '.djs-palette [data-action="domainStory-actorMarked"]',
            )!,
        );
        pointer.moveTo(at({ x: 300, y: 300 }), emptyCanvas());

        expect(escaped.errors).toEqual([]);
        expect(draggers().map(shownMarkers)).toEqual([
            ["none", "none", "none"],
        ]);
        pointer.release();
        expect(markedActors()).toHaveLength(1);
    });

    it("pastes a copy of it", async () => {
        await show(
            aStory().actor("marked", {
                icon: "Marked",
                at: { x: 100, y: 100 },
            }),
        );
        const copyPaste = service<CopyPaste>("copyPaste");
        copyPaste.copy([shape("marked")] as never);
        const pointer = clickOn(emptyCanvas(), at({ x: 380, y: 300 }));

        copyPaste.paste();
        pointer.moveTo(at({ x: 400, y: 300 }), emptyCanvas());

        expect(escaped.errors).toEqual([]);
        expect(draggers().map(shownMarkers)).toEqual([
            ["none", "none", "none"],
        ]);
        pointer.release();
        expect(markedActors()).toHaveLength(2);
    });
});

describe("the space tool with an actor whose artwork sets a marker in its style", () => {
    it("moves it with the others and leaves no preview behind", async () => {
        await show(
            aStory()
                .actor("plain", { icon: "Plain", at: { x: 200, y: 200 } })
                .actor("marked", { icon: "Marked", at: { x: 400, y: 200 } }),
        );
        const line = { x: 150, y: 100 };
        clickOn(
            diagram.container.querySelector(
                '.djs-palette [data-action="space-tool"]',
            )!,
        ).moveTo(at(line), emptyCanvas());

        const pointer = pressOn(emptyCanvas(), at(line));
        pointer.moveTo(at({ x: 170, y: 100 }), emptyCanvas());
        pointer.moveTo(at({ x: 250, y: 100 }), emptyCanvas());

        expect(escaped.errors).toEqual([]);
        expect(draggers()).toHaveLength(2);
        pointer.release();
        expect(positionOf("plain")).toEqual({ x: 300, y: 200 });
        expect(positionOf("marked")).toEqual({ x: 500, y: 200 });
        expect(draggers()).toEqual([]);
    });
});

describe("the visual export of an actor whose artwork sets a marker in its style", () => {
    it.each(DRAWN)(
        "%s: shows the markers the canvas shows, before and after a drag",
        async (_case, drawn, markers) => {
            await show(
                aStory().actor("marked", { icon: "Marked" }),
                artwork(drawn),
            );

            expect(await exportedMarkers()).toEqual(markers);
            dragBy40("marked").release();
            expect(await exportedMarkers()).toEqual(markers);
        },
    );
});

/** What the exported image shows in a document of its own, as a host opens it. */
async function exportedMarkers(): Promise<string[]> {
    const { svg } = await diagram.client.exportSVG();
    const frame = document.createElement("iframe");
    document.body.appendChild(frame);
    try {
        const page = frame.contentDocument!;
        page.body.innerHTML = svg.slice(svg.indexOf("<svg"));
        return shownMarkers(page.body);
    } finally {
        frame.remove();
    }
}
